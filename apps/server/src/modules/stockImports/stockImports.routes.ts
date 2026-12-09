import { randomUUID } from "node:crypto";
import { Router } from "express";
import { prisma } from "../../config/db";
import type { Prisma } from "../../generated/prisma/client";
import { requirePermission, type AuthUser } from "../../middleware/auth";
import { generateCode } from "../../utils/codeGenerator";
import { findCostChecksUsingPeriodRecords, type AffectedCostCheck } from "../../utils/costCheckImpact";
import { deleteImages, isStorageConfigured, putImage, signedImageUrl } from "../../utils/objectStorage";
import { parseDateRange, parsePagination } from "../../utils/pagination";
import { HttpError } from "../../utils/httpError";
import { withCatalogVat } from "../../utils/vat";
import {
  canSeeImportPrices,
  dropCostPrices,
  hideImportPrices,
  keepPreviousCostPrices,
  resolveImportCostPrices,
} from "../../utils/importPrice";
import {
  MAX_IMAGES_PER_IMPORT,
  stockImportByCodesSchema,
  MAX_IMAGE_BYTES,
  stockImportBulkSchema,
  stockImportCreateSchema,
  stockImportImageUploadSchema,
} from "./stockImports.schemas";

export const stockImportsRouter = Router();

const detailInclude = {
  warehouse: { include: { shopUser: { select: { id: true, name: true } } } },
  supplier: true,
  createdBy: { select: { id: true, name: true } },
  items: { include: { product: { include: { unit: true, productGroup: true } } } },
  // Chỉ đếm ảnh, không ký URL — URL chỉ ký ở GET /:id/images khi người dùng mở ảnh.
  _count: { select: { images: true } },
  // Có giá trị = phiếu tự sinh từ đơn bánh / order nội bộ, bị khoá sửa/xoá ở đây (xem assertNotFromBakeryOrder).
  bakeryOrder: { select: { id: true, code: true } },
  internalOrder: { select: { id: true, code: true } },
};

/** Phẳng hoá `_count.images` thành `imageCount` để payload không lộ hình dạng truy vấn Prisma. */
function toApiRow<T extends { _count: { images: number } }>(row: T) {
  const { _count, ...rest } = row;
  return { ...rest, imageCount: _count.images };
}

/** Mọi phiếu trả ra ngoài đi qua đây: phẳng hoá ảnh + xoá giá nhập nếu người gọi không có quyền xem. */
function toApiRowFor<T extends { _count: { images: number }; items: { costPrice: unknown; costAmount: unknown }[] }>(
  row: T,
  user: AuthUser | undefined,
) {
  const out = toApiRow(row);
  return canSeeImportPrices(user) ? out : hideImportPrices(out);
}

/**
 * NGOẠI LỆ CÓ CHỦ Ý so với `ownerWhere`/`assertOwner` (middleware/auth.ts): phiếu nhập lọc theo
 * CHỦ KHO (`warehouse.shopUserId`), KHÔNG theo `createdById`.
 *
 * Lý do: admin và kế toán gõ hộ quán là chuyện thường, mà lọc theo người tạo thì quán không thấy
 * phiếu của chính kho mình — đúng cái vết đang có ở `otherExpenses` (kế toán ghi hộ thì quán mất
 * dòng đó). Chủ kho mới là thứ trả lời đúng câu "phiếu này của quán nào".
 */
function warehouseScope(user: AuthUser | undefined, requestedWarehouseId?: string) {
  if (user?.scope === "ALL") return requestedWarehouseId ? { id: requestedWarehouseId } : undefined;
  return { shopUserId: user?.id ?? "__none__" };
}

/** Chi tiết/sửa/xoá: ngoài phạm vi trả 404 như không tồn tại, cùng luật `assertOwner`. */
async function findScopedImport(id: string, user: AuthUser | undefined) {
  const item = await prisma.stockImport.findFirst({
    where: { id, warehouse: warehouseScope(user) },
    include: detailInclude,
  });
  if (!item) throw new HttpError(404, "Không tìm thấy phiếu nhập kho");
  return item;
}

/**
 * Phiếu tự sinh khi quán nhận đơn bánh / order nội bộ chỉ sửa được qua chính đơn đó (admin sửa SL
 * nhận/ngày nhận). Cho sửa ở đây là số trên phiếu và số trên đơn lệch nhau mà không bên nào biết — với
 * order nội bộ còn lệch cả Check Cost bên bán, vốn đọc doanh thu từ đơn chứ không từ phiếu này. Đính
 * ảnh chứng từ thì vẫn cho — ảnh không đổi số liệu.
 */
function assertNotFromBakeryOrder(item: {
  bakeryOrder: { code: string } | null;
  internalOrder: { code: string } | null;
}) {
  if (item.bakeryOrder) {
    throw new HttpError(409, `Phiếu này tự sinh từ order bánh ${item.bakeryOrder.code} — sửa số lượng hoặc ngày nhận ở order bánh đó`);
  }
  if (item.internalOrder) {
    throw new HttpError(
      409,
      `Phiếu này tự sinh từ order nội bộ ${item.internalOrder.code} — sửa số lượng hoặc ngày nhận ở order nội bộ đó`,
    );
  }
}

/**
 * Phiếu nhập là nguồn cột "Nhận trong kỳ" của Check Cost, nên mọi lần ghi phải cảnh báo admin tạo
 * lại phiếu Check Cost bị ảnh hưởng. Khi SỬA phải xét cả mốc CŨ và mốc MỚI: đổi `transactionAt` từ
 * tháng 8 sang tháng 9 là động tới hai kỳ, chỉ xét mốc cũ sẽ bỏ sót phiếu của kỳ mới.
 */
async function affectedCostChecks(shopUserId: string | null, ...moments: (Date | null | undefined)[]) {
  if (!shopUserId) return [] as AffectedCostCheck[];
  return findCostChecksUsingPeriodRecords(moments.filter((at): at is Date => Boolean(at)).map((at) => ({ shopUserId, at })));
}

/**
 * Dòng "Tổng tiền xuất" dưới danh sách: Σ SL × giá vốn HIỆN TẠI của hàng hoá (`Product.costPrice`) trên
 * CẢ bộ lọc. Giá xuất cố ý đọc danh mục lúc xem, không chốt vào phiếu — đổi giá vốn thì số này đổi theo.
 * Cộng SL theo hàng trước rồi mới nhân giá, nên số nhóm chỉ bằng số hàng hoá, không phải số dòng phiếu.
 * Nhận đúng `where` của danh sách (kể cả phạm vi chủ kho) để không lệch bộ lọc và không lộ kho khác.
 */
async function sumExportAmount(where: Prisma.StockImportWhereInput): Promise<number> {
  const groups = await prisma.stockImportItem.groupBy({
    by: ["productId"],
    where: { stockImport: where },
    _sum: { quantity: true },
  });
  if (groups.length === 0) return 0;
  const products = await prisma.product.findMany({
    where: { id: { in: groups.map((g) => g.productId) } },
    select: { id: true, costPrice: true },
  });
  const price = new Map(products.map((p) => [p.id, Number(p.costPrice)]));
  const total = groups.reduce((sum, g) => sum + Number(g._sum.quantity ?? 0) * (price.get(g.productId) ?? 0), 0);
  return Math.round(total * 100) / 100;
}

/**
 * Dòng "Tổng tiền vốn VAT" dưới danh sách: Σ thành tiền có VAT của CẢ bộ lọc. VAT% đọc từ DÒNG phiếu (đã
 * chốt lúc lập), không đọc danh mục. Làm tròn TỪNG DÒNG tới đồng rồi mới cộng — y như `withVat` ở
 * `web/src/lib/vat.ts` mà cột từng phiếu và trang chi tiết dùng — để tổng theo bộ lọc khớp tuyệt đối với
 * cộng tay các phiếu (gộp theo mức VAT rồi làm tròn một lần sẽ lệch vài đồng). Cùng `where` của danh sách.
 */
async function sumCostAmountVat(where: Prisma.StockImportWhereInput): Promise<number> {
  const lines = await prisma.stockImportItem.findMany({
    where: { stockImport: where },
    select: { costAmount: true, vatPercent: true },
  });
  return lines.reduce((sum, line) => {
    const pct = line.vatPercent == null ? 0 : Number(line.vatPercent);
    const factor = Number.isFinite(pct) && pct > 0 ? 1 + pct / 100 : 1;
    return sum + Math.round(Number(line.costAmount) * factor);
  }, 0);
}

stockImportsRouter.get("/", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const { warehouseId, supplierId, type } = req.query as Record<string, string>;
  const { from, to } = parseDateRange(req);
  const { skip, take, page, pageSize } = parsePagination(req, 20);

  const where = {
    warehouse: warehouseScope(req.user, warehouseId || undefined),
    // NCC là danh mục chung nên lọc thẳng; phạm vi vẫn do `warehouseScope` khoá theo chủ kho.
    supplierId: supplierId || undefined,
    type: (type || undefined) as any,
    transactionAt: from || to ? { gte: from, lte: to } : undefined,
  };

  const [rows, total, sum, exportAmount, costAmountVat] = await Promise.all([
    prisma.stockImport.findMany({
      where,
      orderBy: { transactionAt: "desc" },
      skip,
      take,
      include: detailInclude,
    }),
    prisma.stockImport.count({ where }),
    // Dòng "Tổng tiền" dưới bảng cộng cột "Tổng tiền vốn" của CẢ bộ lọc, không phải của trang đang xem —
    // cùng `where` (kể cả phạm vi chủ kho) nên không lộ số của kho quán khác.
    prisma.stockImportItem.aggregate({ where: { stockImport: where }, _sum: { costAmount: true } }),
    sumExportAmount(where),
    sumCostAmountVat(where),
  ]);

  // Tổng tiền vốn là giá nhập — ẩn như từng dòng. Tổng tiền xuất đọc giá danh mục nên vẫn trả.
  const seePrices = canSeeImportPrices(req.user);
  res.json({
    items: rows.map((row) => toApiRowFor(row, req.user)),
    total,
    page,
    pageSize,
    sumCostAmount: seePrices ? Number(sum._sum.costAmount ?? 0) : null,
    sumCostAmountVat: seePrices ? costAmountVat : null,
    sumExportAmount: exportAmount,
  });
});

stockImportsRouter.get("/:id", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  res.json(toApiRowFor(await findScopedImport(req.params.id as string, req.user), req.user));
});

stockImportsRouter.post("/", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const data = stockImportCreateSchema.parse(req.body);

  // Quán chỉ ghi được vào kho của mình; admin (scope ALL) ghi được mọi kho.
  const warehouse = await prisma.warehouse.findFirst({
    where: { id: data.warehouseId, ...(req.user?.scope === "ALL" ? {} : { shopUserId: req.user?.id ?? "__none__" }) },
    select: { shopUserId: true },
  });
  if (!warehouse) throw new HttpError(404, "Không tìm thấy kho hàng");

  // Giá trống (hoặc người không có quyền xem giá) → giá nhập theo NCC của phiếu, không có thì 0.
  const priced = await resolveImportCostPrices(
    prisma,
    (canSeeImportPrices(req.user) ? data.items : dropCostPrices(data.items)).map((it) => ({ ...it, supplierId: data.supplierId })),
  );
  const lines = await withCatalogVat(prisma, priced);
  const item = await prisma.stockImport.create({
    data: {
      // Form tạo tay không có ô nhập mã nên luôn tự sinh; vẫn tôn trọng `code` nếu ai đó gửi lên, để
      // schema dùng chung với bulk-import không nói dối. Trùng mã ở đây thì P2002 -> 409.
      code: data.code ?? generateCode("PN"),
      type: data.type,
      transactionAt: data.transactionAt,
      form: data.form,
      // Luôn COMPLETED: phiếu nháp không được Check Cost tính mà không có dấu hiệu gì (xem schema).
      status: "COMPLETED",
      note: data.note,
      warehouseId: data.warehouseId,
      supplierId: data.supplierId,
      createdById: req.user?.id,
      items: {
        create: lines.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          costPrice: it.costPrice,
          costAmount: it.quantity * it.costPrice,
          vatPercent: it.vatPercent,
          note: it.note,
        })),
      },
    },
    include: detailInclude,
  });

  res.status(201).json({
    ...toApiRowFor(item, req.user),
    affectedCostChecks: await affectedCostChecks(warehouse.shopUserId, data.transactionAt),
  });
});

/**
 * Nhập nhiều phiếu từ một file Excel.
 *
 * Quyền chỉ cần **ADD** (suy từ method): route này chỉ TẠO, không upsert. `crudFactory` xếp chồng
 * ADD+EDIT vì nó ghi đè theo `code`; tiền lệ cho "thêm mới thuần" là `otherExpenses`/`shiftExpenses`.
 *
 * Gộp mọi phép kiểm thành một query mỗi loại thay vì lặp `POST /` N lần (N phiếu × 4 query ≈ 800
 * round-trip Neon cho một file 200 phiếu). Vẫn giữ đủ 4 chốt của `POST /`: kho thuộc quán, giá trống → giá NCC → 0,
 * `status: "COMPLETED"`, `costAmount = SL × giá`.
 */
stockImportsRouter.post("/bulk-import", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const { items, confirmDuplicates } = stockImportBulkSchema.parse(req.body);

  // 1. Kiểm kho — một query cho cả file. Quán chỉ ghi được vào kho của mình.
  const warehouseIds = [...new Set(items.map((it) => it.warehouseId))];
  const warehouses = await prisma.warehouse.findMany({
    where: { id: { in: warehouseIds }, ...(req.user?.scope === "ALL" ? {} : { shopUserId: req.user?.id ?? "__none__" }) },
    select: { id: true, code: true, shopUserId: true },
  });
  const warehouseById = new Map(warehouses.map((w) => [w.id, w]));
  const badWarehouses = warehouseIds.filter((id) => !warehouseById.has(id));
  if (badWarehouses.length > 0) {
    throw new HttpError(400, `Có ${badWarehouses.length} kho không tồn tại hoặc không thuộc quán của bạn.`);
  }

  // 2. Kiểm phiếu trùng — một query. Nhập lại chính file vừa xuất ra sẽ sinh phiếu trùng, nên cảnh
  //    báo trước; người dùng xác nhận thì mới ghi. Trả 200 kèm danh sách thay vì 400: `HttpError`
  //    chỉ chở được một câu, và web không đọc `ZodError.issues` (khuôn `posSales` cũng trả 200).
  const existing = await prisma.stockImport.findMany({
    where: {
      OR: items.map((it) => ({
        warehouseId: it.warehouseId,
        supplierId: it.supplierId,
        transactionAt: it.transactionAt,
      })),
    },
    select: { code: true, warehouseId: true, supplierId: true, transactionAt: true, supplier: { select: { name: true } } },
  });
  if (existing.length > 0 && !confirmDuplicates) {
    const duplicates = existing.map((row) => ({
      code: row.code,
      warehouseCode: warehouseById.get(row.warehouseId)?.code ?? row.warehouseId,
      supplierName: row.supplier?.name ?? null,
      transactionAt: row.transactionAt,
    }));
    res.json({ created: 0, codes: [], affectedCostChecks: [], duplicates });
    return;
  }

  // 3. Mã phiếu: lấy từ file nếu người dùng khai, không thì tự sinh. Kiểm trùng MỘT query cho cả hai
  //    nguồn — mã trùng là lỗi của người dùng, không có gì để thử lại nên bỏ vòng retry cũ.
  const codes = items.map((it) => it.code ?? generateCode("PN"));

  // Trùng ngay trong lô. So KHÔNG phân biệt hoa/thường dù Postgres `@unique` thì có: "hd001" và
  // "HD001" về mặt DB là hai phiếu khác nhau, nhưng gần như luôn là lỗi gõ — chặn sớm hơn là để người
  // dùng tự hỏi vì sao có hai phiếu trông giống hệt.
  const seen = new Map<string, string>();
  const dupInFile: string[] = [];
  for (const code of codes) {
    const key = code.toLowerCase();
    const other = seen.get(key);
    if (other) dupInFile.push(other === code ? `"${code}"` : `"${other}" và "${code}"`);
    else seen.set(key, code);
  }
  if (dupInFile.length > 0) {
    throw new HttpError(400, `Mã phiếu bị lặp trong file: ${[...new Set(dupInFile)].slice(0, 10).join("; ")}.`);
  }

  // Trùng với phiếu đã có. Nêu đúng mã nào để người dùng sửa chứ không phải tự dò cả file.
  const taken = await prisma.stockImport.findMany({ where: { code: { in: codes } }, select: { code: true } });
  if (taken.length > 0) {
    const shown = taken.map((row) => `"${row.code}"`);
    throw new HttpError(
      400,
      `Mã phiếu đã tồn tại: ${shown.slice(0, 10).join("; ")}${shown.length > 10 ? ` và ${shown.length - 10} mã nữa` : ""}.`,
    );
  }

  // 4. Ghi: 3 statement bất kể N. `createMany` KHÔNG nhận nested create nên phải pre-generate mã rồi
  //    đọc lại id theo mã — khuôn của `finishedGoodPrices.routes.ts`.
  //    timeout 30s là chuẩn repo cho nhập từ file; quá hạn thì Postgres trả 57014 và middleware map 504.
  await prisma.$transaction(
    async (tx) => {
      await tx.stockImport.createMany({
        data: items.map((it, index) => ({
          code: codes[index]!,
          type: it.type,
          transactionAt: it.transactionAt,
          form: it.form,
          status: "COMPLETED" as const,
          note: it.note,
          warehouseId: it.warehouseId,
          supplierId: it.supplierId,
          createdById: req.user?.id,
        })),
      });

      const created = await tx.stockImport.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } });
      // Khối này dựa HOÀN TOÀN vào việc mã duy nhất: thiếu một dòng là `idByCode.get(...)!` gán dòng
      // hàng sang phiếu khác, im lặng. Mã giờ do người dùng đặt nên chốt lại cho chắc.
      if (created.length !== items.length) {
        throw new HttpError(409, "Mã phiếu bị trùng trong lúc ghi, vui lòng thử lại.");
      }
      const idByCode = new Map(created.map((row) => [row.code, row.id]));

      // Ô giá trống trong file (hoặc người không có quyền xem giá) → giá nhập theo NCC của phiếu, không có thì 0.
      const seePrices = canSeeImportPrices(req.user);
      const priced = await resolveImportCostPrices(
        tx,
        items.flatMap((it, index) =>
          (seePrices ? it.items : dropCostPrices(it.items)).map((line) => ({
            ...line,
            supplierId: it.supplierId,
            stockImportId: idByCode.get(codes[index]!)!,
          })),
        ),
      );
      const lines = await withCatalogVat(tx, priced);
      await tx.stockImportItem.createMany({
        data: lines.map((line) => ({
          stockImportId: line.stockImportId,
          productId: line.productId,
          quantity: line.quantity,
          costPrice: line.costPrice,
          costAmount: line.quantity * line.costPrice,
          vatPercent: line.vatPercent,
          note: line.note,
        })),
      });
    },
    { timeout: 30000 },
  );

  // 5. Cảnh báo Check Cost — một query cho cả lô (xem findCostChecksUsingPeriodRecords).
  const affected = await findCostChecksUsingPeriodRecords(
    items.map((it) => ({ shopUserId: warehouseById.get(it.warehouseId)?.shopUserId ?? null, at: it.transactionAt })),
  );

  res.status(201).json({ created: items.length, codes, affectedCostChecks: affected, duplicates: [] });
});

/**
 * Tra phiếu theo danh sách mã — màn đính ảnh hàng loạt dùng, vì tên file ảnh chỉ mang MÃ phiếu còn
 * `POST /:id/images` thì cần id.
 *
 * Lọc qua `warehouseScope` như mọi đường đọc khác: mã không thuộc phạm vi thì **không trả về**, y
 * như nó không tồn tại — cùng luật với `findScopedImport`, không lộ chuyện phiếu đó có thật.
 *
 * Trả kèm `imageCount` để client biết phiếu còn chỗ cho mấy ảnh nữa.
 */
stockImportsRouter.post("/by-codes", requirePermission("STOCK_IMPORTS", "VIEW"), async (req, res) => {
  const { codes } = stockImportByCodesSchema.parse(req.body);
  const rows = await prisma.stockImport.findMany({
    where: { code: { in: [...new Set(codes)] }, warehouse: warehouseScope(req.user) },
    select: { id: true, code: true, _count: { select: { images: true } } },
  });
  res.json(rows.map((row) => ({ id: row.id, code: row.code, imageCount: row._count.images })));
});

stockImportsRouter.put("/:id", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await findScopedImport(id, req.user);
  assertNotFromBakeryOrder(existing);
  const data = stockImportCreateSchema.parse(req.body);

  // Không cho chuyển phiếu sang kho khác: làm vậy là chuyển hàng của quán này sang Check Cost của
  // quán kia, và phải cảnh báo cả hai bên. Muốn đổi kho thì xoá phiếu rồi gõ lại.
  if (data.warehouseId !== existing.warehouseId) {
    throw new HttpError(400, "Không đổi được kho của phiếu đã lưu — hãy xoá phiếu và tạo lại");
  }

  // Giá: người có quyền thấy giá cũ trên form nên ô trống = cố ý tra lại giá NCC. Người KHÔNG có quyền không thấy
  // giá cũ → giữ giá dòng cũ cùng hàng, dòng mới mới tra (xem `keepPreviousCostPrices`).
  const ownLines = canSeeImportPrices(req.user) ? data.items : keepPreviousCostPrices(dropCostPrices(data.items), existing.items);
  const priced = await resolveImportCostPrices(
    prisma,
    ownLines.map((it) => ({ ...it, supplierId: data.supplierId })),
  );
  // PUT xoá rồi tạo lại dòng, nên dòng không gửi `vatPercent` sẽ về VAT danh mục — form sửa phải gửi lại số cũ.
  const lines = await withCatalogVat(prisma, priced);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.stockImportItem.deleteMany({ where: { stockImportId: id } });
    return tx.stockImport.update({
      where: { id },
      // CỐ Ý không nhận `data.code`: mã phiếu đã phát ra ngoài (in trên chứng từ, dùng làm tên file
      // ảnh chứng từ) nên đổi mã là làm hỏng những thứ trỏ tới nó. Muốn đổi thì xoá phiếu và tạo lại.
      data: {
        type: data.type,
        transactionAt: data.transactionAt,
        form: data.form,
        note: data.note,
        supplierId: data.supplierId,
        items: {
          create: lines.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
            costPrice: it.costPrice,
            costAmount: it.quantity * it.costPrice,
            vatPercent: it.vatPercent,
            note: it.note,
          })),
        },
      },
      include: detailInclude,
    });
  });

  res.json({
    ...toApiRowFor(updated, req.user),
    // Cả mốc cũ lẫn mốc mới — xem chú thích affectedCostChecks.
    affectedCostChecks: await affectedCostChecks(
      existing.warehouse.shopUser?.id ?? null,
      existing.transactionAt,
      data.transactionAt,
    ),
  });
});

stockImportsRouter.delete("/:id", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await findScopedImport(id, req.user);
  assertNotFromBakeryOrder(existing);

  const affected = await affectedCostChecks(existing.warehouse.shopUser?.id ?? null, existing.transactionAt);

  // Đọc khoá ảnh TRƯỚC khi xoá: cascade dọn dòng DB nhưng không đụng file trên R2.
  const images = await prisma.stockImportImage.findMany({ where: { stockImportId: id }, select: { objectKey: true } });
  await prisma.stockImport.delete({ where: { id } });
  await deleteImages(images.map((image) => image.objectKey));

  // Trả 200 + body chứ không 204: route DELETE cần trả cảnh báo "tạo lại phiếu Check Cost" cho người
  // dùng (cùng khuôn với DELETE /material-waste/:id).
  res.json({ affectedCostChecks: affected });
});

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Chỗ DUY NHẤT ký URL xem ảnh — gọi khi người dùng bấm mở ảnh, không phải mỗi lần tải danh sách.
stockImportsRouter.get("/:id/images", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const id = req.params.id as string;
  await findScopedImport(id, req.user);

  const images = await prisma.stockImportImage.findMany({
    where: { stockImportId: id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  res.json(
    await Promise.all(
      images.map(async (image) => ({
        id: image.id,
        contentType: image.contentType,
        size: image.size,
        url: await signedImageUrl(image.objectKey),
      })),
    ),
  );
});

// Quyền suy theo method nên POST ảnh = STOCK_IMPORTS.ADD, cố ý: người chỉ có quyền Thêm phải đính
// được ảnh cho phiếu mình vừa tạo. Đòi EDIT ở đây là chặn đứng luồng tạo mới.
stockImportsRouter.post("/:id/images", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  if (!isStorageConfigured()) {
    throw new HttpError(503, "Chưa cấu hình kho ảnh (Cloudflare R2) nên không đính được ảnh");
  }

  const id = req.params.id as string;
  await findScopedImport(id, req.user);
  const { images } = stockImportImageUploadSchema.parse(req.body);

  const existingCount = await prisma.stockImportImage.count({ where: { stockImportId: id } });
  if (existingCount + images.length > MAX_IMAGES_PER_IMPORT) {
    throw new HttpError(
      400,
      `Mỗi phiếu tối đa ${MAX_IMAGES_PER_IMPORT} ảnh (đang có ${existingCount}, chọn thêm ${images.length})`,
    );
  }

  // Giải base64 và kiểm kích thước THẬT: chuỗi base64 dài hơn dữ liệu gốc khoảng 33% nên đo độ dài
  // chuỗi là đo nhầm. Kiểm hết mọi ảnh trước khi đẩy ảnh đầu tiên lên, để file lỗi không kịp sinh rác.
  const decoded = images.map((image, index) => {
    const buffer = Buffer.from(image.dataBase64, "base64");
    if (buffer.length === 0) throw new HttpError(400, `Ảnh ${index + 1} không đọc được`);
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new HttpError(400, `Ảnh ${index + 1} nặng quá ${Math.round(MAX_IMAGE_BYTES / 1000)} KB`);
    }
    return { buffer, contentType: image.contentType };
  });

  const uploaded: string[] = [];
  try {
    for (const image of decoded) {
      const key = `stock-imports/${id}/${randomUUID()}.${EXTENSION_BY_TYPE[image.contentType]}`;
      await putImage(key, image.buffer, image.contentType);
      uploaded.push(key);
    }
  } catch (error) {
    // Lỗi giữa chừng: dọn những file vừa đẩy lên rồi mới ném, không để lại file mồ côi không ai biết.
    await deleteImages(uploaded);
    throw error;
  }

  await prisma.stockImportImage.createMany({
    data: uploaded.map((objectKey, index) => ({
      stockImportId: id,
      objectKey,
      contentType: decoded[index]!.contentType,
      size: decoded[index]!.buffer.length,
      sortOrder: existingCount + index,
    })),
  });

  res.status(201).json({ created: uploaded.length });
});

stockImportsRouter.delete("/:id/images/:imageId", requirePermission("STOCK_IMPORTS"), async (req, res) => {
  const id = req.params.id as string;
  await findScopedImport(id, req.user);

  const image = await prisma.stockImportImage.findUnique({ where: { id: req.params.imageId as string } });
  // Kiểm cả stockImportId: id ảnh của phiếu khác thì coi như không tồn tại.
  if (!image || image.stockImportId !== id) throw new HttpError(404, "Không tìm thấy ảnh");

  await prisma.stockImportImage.delete({ where: { id: image.id } });
  await deleteImages([image.objectKey]);

  res.status(204).end();
});
