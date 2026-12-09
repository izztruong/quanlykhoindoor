import { Router } from "express";
import { prisma } from "../../config/db";
import { assertInScope, requirePermission, type AuthUser } from "../../middleware/auth";
import { generateCode } from "../../utils/codeGenerator";
import { findCostChecksUsingPeriodRecord } from "../../utils/costCheckImpact";
import { HttpError } from "../../utils/httpError";
import { parseDateRange, parsePagination } from "../../utils/pagination";
import {
  assertAddedItemsInShopMenu,
  assertAddedProductsInShopList,
  assertItemsInShopMenu,
  assertProductsInShopList,
  grantFinishedItemsToShop,
  grantProductsToShop,
} from "../../utils/shopMenu";
import { subtractTareWeight, subtractTareWeightOnChanged } from "../../utils/tareWeight";
import { materialTransferNotifications } from "../notifications/notifications.service";
import {
  materialTransferBulkSchema,
  materialTransferCreateSchema,
  materialTransferReceiveSchema,
} from "./materialTransfers.schemas";
import { NOT_FOUND_MESSAGE, detailInclude, listInclude, saveReceived } from "./materialTransfers.service";

/**
 * Luồng: quán GỬI lập phiếu (PENDING, "Chờ nhận") → quán NHẬN xác nhận SL thực nhận (`POST /:id/receive`)
 * → COMPLETED. **Check Cost chỉ tính phiếu COMPLETED, theo SL NHẬN ở cả hai quán** (utils/costCheckSources.ts),
 * nên phiếu chờ sửa/xoá thoải mái mà không đụng Check Cost nào.
 *
 * Quyền:
 * - Chờ nhận: quán gửi (hoặc phạm vi ALL) sửa/xoá; quán nhận chỉ xác nhận (`RECEIVE`).
 * - Hoàn thành: khoá với quán — chỉ phạm vi ALL sửa SL nhận (`PUT /:id/received`) hoặc xoá.
 *
 * Phạm vi XEM: phiếu thuộc về CẢ HAI quán — `fromUserId` hoặc `toUserId` khớp là trong phạm vi. Không neo
 * theo `createdById`: admin lập hộ là chuyện thường, neo theo người tạo thì cả hai quán đều không thấy
 * phiếu của chính mình.
 */
export const materialTransfersRouter = Router();

/** Điều kiện danh sách: phạm vi ALL thấy hết, SELF chỉ phiếu có mình ở một trong hai đầu. */
function transferScope(user: AuthUser | undefined) {
  if (user?.scope === "ALL") return undefined;
  const id = user?.id ?? "__none__";
  return [{ fromUserId: id }, { toUserId: id }];
}

/**
 * Lập/sửa phiếu: SELF chỉ được khi mình là QUÁN GỬI. Quán nhận mà lập được phiếu "gửi từ quán khác" thì
 * tự khai số mình nhận — bỏ mất đúng bước đối chiếu mà luồng xác nhận sinh ra để có.
 */
function assertSender(fromUserId: string, user: AuthUser | undefined) {
  if (user?.scope === "ALL") return;
  if (fromUserId !== user?.id) {
    throw new HttpError(403, "Bạn chỉ lập/sửa được phiếu điều chuyển do quán mình gửi đi");
  }
}

/**
 * Chỉ đồ pha sẵn (`THANH_PHAM`) được điều chuyển. Món TRA/ĐAV/Bánh không có trong phiếu kiểm của quán,
 * nên quán nhận được cộng nguyên liệu vào "Nhận" mà không bao giờ có tồn cuối kỳ để trừ lại — Check Cost
 * báo dùng thừa đúng bằng lượng đó, không ai giải thích được. Lỗi nêu TÊN món như `assertItemsInShopMenu`.
 */
async function assertPreparedItemsOnly(finishedGoodItemIds: string[]): Promise<void> {
  const ids = [...new Set(finishedGoodItemIds)];
  if (ids.length === 0) return;

  const offenders = await prisma.finishedGoodItem.findMany({
    where: { id: { in: ids }, OR: [{ category: { not: "THANH_PHAM" } }, { category: null }] },
    select: { code: true, name: true },
    orderBy: { name: "asc" },
  });
  if (offenders.length === 0) return;

  const names = offenders.map((it) => `${it.name} (${it.code})`).join(", ");
  throw new HttpError(400, `Chỉ điều chuyển được đồ thành phẩm (nhóm Thành phẩm). Không nhận: ${names}`);
}

materialTransfersRouter.get("/", requirePermission("MATERIAL_TRANSFERS"), async (req, res) => {
  const { from, to } = parseDateRange(req);
  const { skip, take, page, pageSize } = parsePagination(req, 20);
  const { fromUserId, toUserId, status } = req.query as Record<string, string | undefined>;
  // Lọc quán gửi / quán nhận AND với phạm vi (`OR: transferScope`), nên quán không thể lọc ra phiếu giữa hai quán khác.
  const where = {
    transferAt: from || to ? { gte: from, lte: to } : undefined,
    fromUserId: fromUserId || undefined,
    toUserId: toUserId || undefined,
    status: status === "PENDING" || status === "COMPLETED" ? (status as "PENDING" | "COMPLETED") : undefined,
    OR: transferScope(req.user),
  };

  const [items, total] = await Promise.all([
    prisma.materialTransfer.findMany({ where, orderBy: { transferAt: "desc" }, skip, take, include: listInclude }),
    prisma.materialTransfer.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});

materialTransfersRouter.get("/:id", requirePermission("MATERIAL_TRANSFERS"), async (req, res) => {
  const item = await prisma.materialTransfer.findUnique({ where: { id: req.params.id }, include: detailInclude });
  if (!item) throw new HttpError(404, NOT_FOUND_MESSAGE);
  assertInScope([item.fromUserId, item.toUserId], req.user, NOT_FOUND_MESSAGE);
  res.json(item);
});

materialTransfersRouter.post("/", requirePermission("MATERIAL_TRANSFERS"), async (req, res) => {
  const data = materialTransferCreateSchema.parse(req.body);
  assertSender(data.fromUserId, req.user);
  const items = await subtractTareWeight(data.items);

  // Kiểm theo danh sách của QUÁN GỬI, không theo người đăng nhập: "không gửi được thứ mình không
  // có" là ràng buộc của DỮ LIỆU, không phụ thuộc ai gõ phiếu. Neo theo người lập thì cùng một phiếu
  // A → B lại được khi A gõ và bị chặn khi B gõ — không giải thích nổi cho người dùng.
  //
  // Quán NHẬN cố ý không kiểm: hàng về quán đó là chuyện hợp lệ dù trước đó quán chưa được gán, và
  // `grantProductsToShop` dưới đây gán luôn trong cùng transaction.
  await assertProductsInShopList(data.fromUserId, items.map((it) => it.productId));
  // Đồ thành phẩm: cùng luật neo theo QUÁN GỬI, cộng chốt nhóm món.
  const finishedIds = data.finishedItems.map((it) => it.finishedGoodItemId);
  await assertPreparedItemsOnly(finishedIds);
  await assertItemsInShopMenu(data.fromUserId, finishedIds);

  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.materialTransfer.create({
      data: {
        code: generateCode("DC"),
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        transferAt: data.transferAt,
        note: data.note,
        createdById: req.user?.id,
      },
    });

    if (items.length > 0) {
      await tx.materialTransferItem.createMany({
        data: items.map((it) => ({
          materialTransferId: created.id,
          productId: it.productId,
          wholeQuantity: it.wholeQuantity,
          looseQuantity: it.looseQuantity,
          supplierId: it.supplierId,
          costPrice: it.costPrice,
          note: it.note,
        })),
      });
    }

    if (data.finishedItems.length > 0) {
      await tx.materialTransferFinishedItem.createMany({
        data: data.finishedItems.map((it) => ({
          materialTransferId: created.id,
          finishedGoodItemId: it.finishedGoodItemId,
          quantity: it.quantity,
          note: it.note,
        })),
      });
    }

    // Hàng đã về quán nhận thì phải có trong danh sách của quán đó, nếu không quán giữ hàng mà
    // phiếu kiểm không hiện dòng — xem chú thích `grantProductsToShop`. Đồ thành phẩm cũng vậy.
    await grantProductsToShop(tx, data.toUserId, items.map((it) => it.productId));
    await grantFinishedItemsToShop(tx, data.toUserId, finishedIds);

    return tx.materialTransfer.findUniqueOrThrow({ where: { id: created.id }, include: detailInclude });
  });

  if (req.user) materialTransferNotifications.created(item, req.user);
  // Phiếu CHỜ chưa vào Check Cost nào — cảnh báo dời sang lúc quán nhận xác nhận. Giữ trường cho client cũ.
  res.status(201).json({ ...item, affectedCostChecks: [] });
});

/**
 * Nhập nhiều phiếu điều chuyển từ một file Excel.
 *
 * Quyền chỉ cần **ADD** (suy từ method): route này chỉ TẠO, không ghi đè.
 *
 * Gộp mọi phép kiểm thành một query mỗi loại thay vì lặp `POST /` N lần. Vẫn giữ đủ chốt của `POST /`,
 * đặc biệt là `subtractTareWeight` — bỏ sót là hai đường ghi cho hai kết quả khác nhau.
 */
materialTransfersRouter.post("/bulk-import", requirePermission("MATERIAL_TRANSFERS"), async (req, res) => {
  const { items: transfers, confirmDuplicates } = materialTransferBulkSchema.parse(req.body);

  // File Excel chưa có cột đồ thành phẩm. Schema dùng chung với POST nên vẫn nhận trường này — chặn
  // tường minh thay vì lặng lẽ bỏ dòng (đường ghi bên dưới chỉ ghi nguyên liệu).
  if (transfers.some((t) => t.finishedItems.length > 0)) {
    throw new HttpError(400, "Nhập Excel chưa hỗ trợ dòng đồ thành phẩm — lập phiếu đó bằng form");
  }
  if (transfers.some((t) => t.items.length === 0)) {
    throw new HttpError(400, "Có phiếu trong file không có dòng nguyên liệu nào");
  }

  // 1. Kiểm quán — một query cho cả file. `POST /` chỉ dựa vào khoá ngoại, nhưng với một lô thì FK nổ
  //    là rollback cả lô kèm câu lỗi vô dụng, nên ở đây kiểm trước và nêu rõ id nào sai.
  const shopIds = [...new Set(transfers.flatMap((t) => [t.fromUserId, t.toUserId]))];
  const shops = await prisma.user.findMany({
    where: { id: { in: shopIds }, role: { isShop: true } },
    select: { id: true, name: true },
  });
  const shopById = new Map(shops.map((s) => [s.id, s]));
  const badShops = shopIds.filter((id) => !shopById.has(id));
  if (badShops.length > 0) {
    // Nêu TÊN chứ không chỉ số lượng — id trong câu lỗi thì người dùng không tra được là tài khoản nào.
    // Thêm một query, nhưng chỉ chạy trên nhánh lỗi.
    const found = await prisma.user.findMany({ where: { id: { in: badShops } }, select: { id: true, name: true } });
    const nameById = new Map(found.map((u) => [u.id, u.name]));
    const shown = badShops.map((id) => {
      const name = nameById.get(id);
      return name ? `"${name}" (không thuộc vai trò "Là quán")` : `"${id}" (không tồn tại)`;
    });
    throw new HttpError(
      400,
      `Tài khoản quán không dùng được: ${shown.slice(0, 10).join("; ")}${shown.length > 10 ? ` và ${shown.length - 10} tài khoản nữa` : ""}.`,
    );
  }

  // 1b. Phạm vi quán: mỗi phiếu trong file phải do quán mình GỬI (luật `assertSender`). Gom hết dòng sai
  //     vào một câu lỗi như bước trên, thay vì để người dùng sửa từng dòng qua từng lần nhập.
  if (req.user?.scope !== "ALL") {
    const outOfScope = transfers
      .filter((t) => t.fromUserId !== req.user?.id)
      .map((t) => `${shopById.get(t.fromUserId)?.name ?? t.fromUserId} → ${shopById.get(t.toUserId)?.name ?? t.toUserId}`);
    if (outOfScope.length > 0) {
      const shown = [...new Set(outOfScope)];
      throw new HttpError(
        403,
        `Bạn chỉ nhập được phiếu điều chuyển do quán mình gửi đi. Không nhận: ${shown.slice(0, 10).join("; ")}` +
          `${shown.length > 10 ? ` và ${shown.length - 10} cặp quán nữa` : ""}.`,
      );
    }
  }

  // 2. Dòng có NCC mà để trống giá vốn thì lấy GIÁ XUẤT của NCC đó — giống form điều chuyển (khác
  //    phiếu nhập kho lấy giá nhập). NCC ở đây tuỳ chọn nên chỉ kiểm những dòng thật sự cần.
  const needPrice = transfers.flatMap((t) =>
    t.items.filter((it) => it.supplierId && it.costPrice == null).map((it) => ({ supplierId: it.supplierId!, productId: it.productId })),
  );
  const exportPriceByPair = new Map<string, number>();
  if (needPrice.length > 0) {
    const prices = await prisma.productSupplierPrice.findMany({
      where: {
        supplierId: { in: [...new Set(needPrice.map((p) => p.supplierId))] },
        productId: { in: [...new Set(needPrice.map((p) => p.productId))] },
      },
      select: { supplierId: true, productId: true, exportPrice: true },
    });
    for (const p of prices) exportPriceByPair.set(`${p.supplierId}|${p.productId}`, Number(p.exportPrice));

    const missing = needPrice.filter((p) => !exportPriceByPair.has(`${p.supplierId}|${p.productId}`));
    if (missing.length > 0) {
      const [products, suppliers] = await Promise.all([
        prisma.product.findMany({ where: { id: { in: [...new Set(missing.map((m) => m.productId))] } }, select: { id: true, name: true } }),
        prisma.supplier.findMany({ where: { id: { in: [...new Set(missing.map((m) => m.supplierId))] } }, select: { id: true, name: true } }),
      ]);
      const productName = new Map(products.map((p) => [p.id, p.name]));
      const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
      const shown = [
        ...new Set(missing.map((m) => `"${productName.get(m.productId) ?? m.productId}" với NCC "${supplierName.get(m.supplierId) ?? m.supplierId}"`)),
      ];
      throw new HttpError(
        400,
        `Chưa thiết lập giá xuất cho: ${shown.slice(0, 10).join("; ")}${shown.length > 10 ? ` và ${shown.length - 10} cặp nữa` : ""}.`,
      );
    }
  }

  // 3. Trừ vỏ MỘT LƯỢT cho cả file: hàm nhận mảng và chỉ chạy một query. Phải gọi dù file Excel chưa
  //    có cột SL lẻ — CLAUDE.md đặt nó thành luật cho mọi đường TẠO của cả ba module, và đường form gọi ở POST
  //    — bỏ sót ở đây là hai đường tạo cho hai kết quả khác nhau khi về sau có SL lẻ.
  const flatLines = transfers.flatMap((t, index) => t.items.map((it) => ({ ...it, _transfer: index })));
  const adjusted = await subtractTareWeight(flatLines);

  const linesByTransfer = new Map<number, typeof adjusted>();
  for (const line of adjusted) {
    const list = linesByTransfer.get(line._transfer) ?? [];
    list.push(line);
    linesByTransfer.set(line._transfer, list);
  }

  // Danh sách hàng hoá của quán cũng phải chốt ở CẢ đường Excel, cùng lý do như trừ vỏ ngay trên:
  // một đường chặn một đường không là hai đường ghi cho hai kết quả khác nhau.
  //
  // Theo TỪNG phiếu, vì mỗi dòng file có cặp quán gửi/nhận riêng — gộp cả lô rồi kiểm một lượt sẽ
  // đòi mọi hàng phải có ở mọi quán gửi trong file.
  for (const [index, transfer] of transfers.entries()) {
    await assertProductsInShopList(
      transfer.fromUserId,
      (linesByTransfer.get(index) ?? []).map((it) => it.productId),
    );
  }

  // 4. Kiểm phiếu trùng — một query. Trả 200 kèm danh sách thay vì 400: `HttpError` chỉ chở được một
  //    câu, và web không đọc `ZodError.issues` (khuôn `posSales` và phiếu nhập kho).
  const existing = await prisma.materialTransfer.findMany({
    where: { OR: transfers.map((t) => ({ fromUserId: t.fromUserId, toUserId: t.toUserId, transferAt: t.transferAt })) },
    select: { code: true, transferAt: true, fromUser: { select: { name: true } }, toUser: { select: { name: true } } },
  });
  if (existing.length > 0 && !confirmDuplicates) {
    res.json({
      created: 0,
      codes: [],
      affectedCostChecks: [],
      duplicates: existing.map((row) => ({
        code: row.code,
        fromName: row.fromUser.name,
        toName: row.toUser.name,
        transferAt: row.transferAt,
      })),
    });
    return;
  }

  // 5. Sinh mã trước rồi kiểm trùng một lượt — `generateCode` dựa `Date.now() % 100000` cộng một
  //    counter TRONG PROCESS, nên để P2002 nổ là rollback cả lô.
  const codes: string[] = [];
  for (let attempt = 0; attempt < 5; attempt++) {
    while (codes.length < transfers.length) codes.push(generateCode("DC"));
    const taken = await prisma.materialTransfer.findMany({ where: { code: { in: codes } }, select: { code: true } });
    if (taken.length === 0) break;
    const takenSet = new Set(taken.map((row) => row.code));
    for (let i = codes.length - 1; i >= 0; i--) if (takenSet.has(codes[i]!)) codes.splice(i, 1);
  }
  if (codes.length < transfers.length) throw new HttpError(409, "Không sinh được mã phiếu duy nhất, vui lòng thử lại.");

  // 6. Ghi: 3 statement bất kể N. `createMany` không nhận nested create nên pre-generate mã rồi đọc
  //    lại id theo mã. timeout 30s là chuẩn repo cho nhập từ file (POST / hiện không có timeout).
  await prisma.$transaction(
    async (tx) => {
      await tx.materialTransfer.createMany({
        data: transfers.map((t, index) => ({
          code: codes[index]!,
          fromUserId: t.fromUserId,
          toUserId: t.toUserId,
          transferAt: t.transferAt,
          note: t.note,
          createdById: req.user?.id,
        })),
      });

      const created = await tx.materialTransfer.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } });
      const idByCode = new Map(created.map((row) => [row.code, row.id]));

      await tx.materialTransferItem.createMany({
        data: transfers.flatMap((_t, index) =>
          (linesByTransfer.get(index) ?? []).map((it) => ({
            materialTransferId: idByCode.get(codes[index]!)!,
            productId: it.productId,
            wholeQuantity: it.wholeQuantity,
            looseQuantity: it.looseQuantity,
            supplierId: it.supplierId,
            costPrice: it.costPrice ?? (it.supplierId ? exportPriceByPair.get(`${it.supplierId}|${it.productId}`) : undefined),
            note: it.note,
          })),
        ),
      });

      // Gán hàng cho từng quán NHẬN — xem chú thích `grantProductsToShop`.
      for (const [index, transfer] of transfers.entries()) {
        await grantProductsToShop(
          tx,
          transfer.toUserId,
          (linesByTransfer.get(index) ?? []).map((it) => it.productId),
        );
      }
    },
    { timeout: 30000 },
  );

  // 7. Phiếu tạo ra đều CHỜ NHẬN nên chưa vào Check Cost nào (cảnh báo nằm ở bước xác nhận). Báo từng
  //    quán nhận — sau commit, không await.
  if (req.user) {
    const actor = req.user;
    const createdRows = await prisma.materialTransfer.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true, fromUserId: true, toUserId: true, fromUser: { select: { name: true } }, toUser: { select: { name: true } } },
    });
    for (const row of createdRows) materialTransferNotifications.created(row, actor);
  }

  res.status(201).json({ created: transfers.length, codes, affectedCostChecks: [], duplicates: [] });
});

/**
 * Sửa phiếu GỬI (cần MATERIAL_TRANSFERS.EDIT) — chỉ khi còn CHỜ NHẬN. Phiếu chờ chưa vào Check Cost nên
 * không có gì để cảnh báo. Phiếu xong thì SL gửi đã chốt; số còn sửa được là SL nhận (`PUT /:id/received`).
 */
materialTransfersRouter.put("/:id", requirePermission("MATERIAL_TRANSFERS"), async (req, res) => {
  const id = req.params.id as string;
  const data = materialTransferCreateSchema.parse(req.body);

  const existing = await prisma.materialTransfer.findUnique({
    where: { id },
    include: {
      items: { select: { productId: true, looseQuantity: true } },
      finishedItems: { select: { finishedGoodItemId: true } },
    },
  });
  if (!existing) throw new HttpError(404, NOT_FOUND_MESSAGE);
  assertInScope([existing.fromUserId, existing.toUserId], req.user, NOT_FOUND_MESSAGE);
  if (existing.status !== "PENDING") {
    throw new HttpError(409, "Phiếu đã hoàn thành — không sửa được số gửi, chỉ sửa được số nhận");
  }
  // Chốt cả phiếu CŨ lẫn dữ liệu MỚI: chỉ chốt phiếu cũ thì quán đổi phiếu của mình thành phiếu quán
  // khác gửi được, và sau đó chính nó cũng không còn sửa được nữa.
  assertSender(existing.fromUserId, req.user);
  assertSender(data.fromUserId, req.user);

  const items = await subtractTareWeightOnChanged(data.items, existing.items);

  // Theo QUÁN GỬI như ở POST, và chỉ hàng MỚI thêm — xem chú thích `assertAddedItemsInShopMenu`.
  await assertAddedProductsInShopList(
    data.fromUserId,
    items.map((it) => it.productId),
    existing.items.map((it) => it.productId),
  );
  // Đồ thành phẩm: cũng chỉ kiểm dòng MỚI — cả nhóm món lẫn menu, vì món đổi nhóm hay rời menu về sau
  // không được làm phiếu cũ hết sửa nổi.
  const finishedIds = data.finishedItems.map((it) => it.finishedGoodItemId);
  const existingFinishedIds = new Set(existing.finishedItems.map((it) => it.finishedGoodItemId));
  await assertPreparedItemsOnly(finishedIds.filter((fgId) => !existingFinishedIds.has(fgId)));
  await assertAddedItemsInShopMenu(data.fromUserId, finishedIds, [...existingFinishedIds]);

  const item = await prisma.$transaction(async (tx) => {
    await tx.materialTransferItem.deleteMany({ where: { materialTransferId: id } });
    await tx.materialTransferFinishedItem.deleteMany({ where: { materialTransferId: id } });

    await tx.materialTransfer.update({
      where: { id },
      data: { fromUserId: data.fromUserId, toUserId: data.toUserId, transferAt: data.transferAt, note: data.note },
    });

    if (items.length > 0) {
      await tx.materialTransferItem.createMany({
        data: items.map((it) => ({
          materialTransferId: id,
          productId: it.productId,
          wholeQuantity: it.wholeQuantity,
          looseQuantity: it.looseQuantity,
          supplierId: it.supplierId,
          costPrice: it.costPrice,
          note: it.note,
        })),
      });
    }

    if (data.finishedItems.length > 0) {
      await tx.materialTransferFinishedItem.createMany({
        data: data.finishedItems.map((it) => ({
          materialTransferId: id,
          finishedGoodItemId: it.finishedGoodItemId,
          quantity: it.quantity,
          note: it.note,
        })),
      });
    }

    // Gán cho quán nhận MỚI (phiếu sửa được cả hai đầu) — xem chú thích `grantProductsToShop`.
    await grantProductsToShop(tx, data.toUserId, items.map((it) => it.productId));
    await grantFinishedItemsToShop(tx, data.toUserId, finishedIds);

    return tx.materialTransfer.findUniqueOrThrow({ where: { id }, include: detailInclude });
  });

  res.json({ ...item, affectedCostChecks: [] });
});

/** Quán NHẬN (hoặc phạm vi ALL, nhận hộ) xác nhận SL thực nhận → phiếu hoàn thành. Xem `saveReceived`. */
materialTransfersRouter.post("/:id/receive", requirePermission("MATERIAL_TRANSFERS", "RECEIVE"), async (req, res) => {
  const data = materialTransferReceiveSchema.parse(req.body);
  const { item, mismatchCount, affectedCostChecks } = await saveReceived(req.params.id as string, data, req.user, "receive");
  if (req.user) materialTransferNotifications.received(item, mismatchCount, req.user);
  res.json({ ...item, affectedCostChecks });
});

/** Phạm vi ALL sửa SL nhận của phiếu ĐÃ XONG. Không báo lại quán — y như admin sửa SL nhận ở order nội bộ. */
materialTransfersRouter.put("/:id/received", requirePermission("MATERIAL_TRANSFERS", "RECEIVE"), async (req, res) => {
  const data = materialTransferReceiveSchema.parse(req.body);
  const { item, affectedCostChecks } = await saveReceived(req.params.id as string, data, req.user, "edit");
  res.json({ ...item, affectedCostChecks });
});

/**
 * Xoá hẳn phiếu điều chuyển. Phiếu chờ: quán gửi hoặc phạm vi ALL. Phiếu xong: chỉ phạm vi ALL, và Check
 * Cost của cả hai quán có kỳ chứa `transferAt` đều bị ảnh hưởng (mất "Xuất" bên gửi, mất "Nhận" bên nhận).
 *
 * Cố ý KHÔNG gỡ hàng/món đã gán cho quán nhận: quán đó có thể đã kiểm kê hàng ấy, gỡ ra là phiếu kiểm
 * thôi hiện dòng và Check Cost tính tồn bằng 0 — xem "Ẩn một hàng hoá khỏi quán KHÔNG phải bỏ qua".
 */
materialTransfersRouter.delete("/:id", requirePermission("MATERIAL_TRANSFERS"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await prisma.materialTransfer.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, NOT_FOUND_MESSAGE);
  assertInScope([existing.fromUserId, existing.toUserId], req.user, NOT_FOUND_MESSAGE);
  if (existing.status === "COMPLETED" && req.user?.scope !== "ALL") {
    throw new HttpError(403, "Phiếu đã hoàn thành — chỉ admin/kế toán xoá được");
  }
  // Phiếu chờ: chỉ quán GỬI (người lập) xoá — quán nhận không được xoá phiếu thay cho bước xác nhận.
  assertSender(existing.fromUserId, req.user);

  // Chỉ phiếu đã xong mới nằm trong Check Cost.
  const affectedCostChecks =
    existing.status === "COMPLETED"
      ? await findCostChecksUsingPeriodRecord([existing.fromUserId, existing.toUserId], existing.transferAt)
      : [];
  await prisma.materialTransfer.delete({ where: { id } });

  res.json({ affectedCostChecks });
});
