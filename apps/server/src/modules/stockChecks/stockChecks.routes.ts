import { Router } from "express";
import { prisma } from "../../config/db";
import { assertOwner, ownerWhere, requirePermission } from "../../middleware/auth";
import { generateCode } from "../../utils/codeGenerator";
import { findAllCostChecksReferencingStockCheck, findCostChecksUsingStockCheck } from "../../utils/costCheckImpact";
import { assertCheckedAtNotInFuture, stampStockCheckLateness } from "../../utils/deadlines";
import { HttpError } from "../../utils/httpError";
import { parseDateRange, parsePagination } from "../../utils/pagination";
import {
  assertAddedItemsInShopMenu,
  assertAddedProductsInShopList,
  assertItemsInShopMenu,
  assertProductsInShopList,
  resolveMenuShopId,
} from "../../utils/shopMenu";
import { subtractTareWeight, subtractTareWeightOnChanged } from "../../utils/tareWeight";
import { stockCheckCreateSchema } from "./stockChecks.schemas";

export const stockChecksRouter = Router();

const detailInclude = {
  createdBy: { select: { id: true, name: true } },
  items: { include: { product: { include: { unit: true } } } },
  finishedItems: { include: { finishedGoodItem: { include: { unit: true } } } },
};

stockChecksRouter.get("/", requirePermission("STOCK_CHECKS"), async (req, res) => {
  const { from, to } = parseDateRange(req);
  const { createdById } = req.query as Record<string, string>;
  const { skip, take, page, pageSize } = parsePagination(req, 20);
  const where = {
    checkedAt: from || to ? { gte: from, lte: to } : undefined,
    // Phạm vi SELF chỉ thấy phiếu của mình; ALL thấy hết, lọc theo quán qua ?createdById=
    // (dùng cho ô chọn phiếu ở Check Cost).
    createdById: ownerWhere(req.user, createdById),
  };

  const [items, total] = await Promise.all([
    prisma.stockCheck.findMany({
      where,
      orderBy: { checkedAt: "desc" },
      skip,
      take,
      include: { createdBy: { select: { id: true, name: true } } },
    }),
    prisma.stockCheck.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});

stockChecksRouter.get("/:id", requirePermission("STOCK_CHECKS"), async (req, res) => {
  const item = await prisma.stockCheck.findUnique({ where: { id: req.params.id }, include: detailInclude });
  if (!item) throw new HttpError(404, "Không tìm thấy phiếu kiểm");
  assertOwner(item, req.user, "Không tìm thấy phiếu kiểm");
  res.json(item);
});

stockChecksRouter.post("/", requirePermission("STOCK_CHECKS"), async (req, res) => {
  const data = stockCheckCreateSchema.parse(req.body);
  const items = await subtractTareWeight(data.items);

  // Chỉ kiểm khi người lập LÀ MỘT QUÁN: `resolveMenuShopId` trả rỗng cho admin và cho tài khoản
  // không phải quán, và đúng như vậy — họ không có menu nào để đối chiếu, chặn theo menu rỗng là
  // admin không lập nổi phiếu nào.
  const menuShopId = resolveMenuShopId(req.user);
  if (menuShopId) {
    await assertItemsInShopMenu(menuShopId, data.finishedItems.map((it) => it.finishedGoodItemId));
    await assertProductsInShopList(menuShopId, items.map((it) => it.productId));
  }

  // Xem chú thích ở createSalesOrder: createdAt ghi tường minh để dấu muộn và mốc hiển thị luôn
  // khớp nhau. Tính hạn trước khi mở transaction cho khỏi kéo dài thời gian giữ transaction.
  const createdAt = new Date();
  assertCheckedAtNotInFuture(data.checkedAt, createdAt);
  const lateness = await stampStockCheckLateness(data.type, data.checkedAt, createdAt);

  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.stockCheck.create({
      data: {
        code: generateCode("KT"),
        type: data.type,
        checkedAt: data.checkedAt,
        note: data.note,
        createdById: req.user?.id,
        createdAt,
        dueAt: lateness.dueAt,
        isLate: lateness.isLate,
      },
    });

    if (items.length > 0) {
      await tx.stockCheckItem.createMany({
        data: items.map((it) => ({
          stockCheckId: created.id,
          productId: it.productId,
          wholeQuantity: it.wholeQuantity,
          looseQuantity: it.looseQuantity,
          wholePrice: it.wholePrice,
          loosePrice: it.loosePrice,
          note: it.note,
        })),
      });
    }

    if (data.finishedItems.length > 0) {
      await tx.stockCheckFinishedItem.createMany({
        data: data.finishedItems.map((it) => ({
          stockCheckId: created.id,
          finishedGoodItemId: it.finishedGoodItemId,
          quantity: it.quantity,
          price: it.price,
          note: it.note,
        })),
      });
    }

    return tx.stockCheck.findUniqueOrThrow({ where: { id: created.id }, include: detailInclude });
  });

  res.status(201).json(item);
});

// Cần STOCK_CHECKS.EDIT — vai trò "Quán" mặc định không có. Phiếu này vốn là "log bất biến" (xem ghi chú trên model StockCheck),
// cho phép sửa để chữa lỗi nhập liệu, nhưng phiếu Check Cost nào đã dùng phiếu này làm mốc thì
// SỐ LIỆU CỦA PHIẾU ĐÓ KHÔNG TỰ CẬP NHẬT LẠI (Check Cost chốt cứng lúc tạo) — trả về danh sách
// các phiếu Check Cost bị ảnh hưởng để frontend báo cho admin tự tạo lại nếu cần.
stockChecksRouter.put("/:id", requirePermission("STOCK_CHECKS"), async (req, res) => {
  const id = req.params.id as string;
  const data = stockCheckCreateSchema.parse(req.body);

  const existing = await prisma.stockCheck.findUnique({
    where: { id },
    include: {
      items: { select: { productId: true, looseQuantity: true } },
      finishedItems: { select: { finishedGoodItemId: true } },
    },
  });
  if (!existing) throw new HttpError(404, "Không tìm thấy phiếu kiểm");
  assertOwner(existing, req.user, "Không tìm thấy phiếu kiểm");

  const items = await subtractTareWeightOnChanged(data.items, existing.items);

  // Chỉ dòng MỚI thêm phải nằm trong menu/danh sách — xem chú thích `assertAddedItemsInShopMenu`.
  const menuShopId = resolveMenuShopId(req.user);
  if (menuShopId) {
    await assertAddedItemsInShopMenu(
      menuShopId,
      data.finishedItems.map((it) => it.finishedGoodItemId),
      existing.finishedItems.map((it) => it.finishedGoodItemId),
    );
    await assertAddedProductsInShopList(
      menuShopId,
      items.map((it) => it.productId),
      existing.items.map((it) => it.productId),
    );
  }

  // Áp cả ở đường sửa: ngày kiểm ở tương lai là dữ liệu vô nghĩa dù người nhập là admin.
  assertCheckedAtNotInFuture(data.checkedAt);

  const affectedCostChecks = await findCostChecksUsingStockCheck(id);

  // Sửa loại phiếu hoặc ngày kiểm là đổi kỳ, nên hạn phải tính lại theo giá trị mới — để nguyên
  // dấu cũ thì admin chữa nhầm lẫn xong con số vẫn sai. Chỉ an toàn khi quyền sửa không giao cho
  // chính các quán — nếu giao, quán tự sửa phiếu để gỡ chấm đỏ của mình được. `createdAt` giữ nguyên, vì thời điểm
  // nộp thật thì không bao giờ thay đổi.
  const updatedLateness = await stampStockCheckLateness(data.type, data.checkedAt, existing.createdAt);

  const item = await prisma.$transaction(async (tx) => {
    await tx.stockCheckItem.deleteMany({ where: { stockCheckId: id } });
    await tx.stockCheckFinishedItem.deleteMany({ where: { stockCheckId: id } });

    await tx.stockCheck.update({
      where: { id },
      data: { type: data.type, checkedAt: data.checkedAt, note: data.note, dueAt: updatedLateness.dueAt, isLate: updatedLateness.isLate },
    });

    if (items.length > 0) {
      await tx.stockCheckItem.createMany({
        data: items.map((it) => ({
          stockCheckId: id,
          productId: it.productId,
          wholeQuantity: it.wholeQuantity,
          looseQuantity: it.looseQuantity,
          wholePrice: it.wholePrice,
          loosePrice: it.loosePrice,
          note: it.note,
        })),
      });
    }

    if (data.finishedItems.length > 0) {
      await tx.stockCheckFinishedItem.createMany({
        data: data.finishedItems.map((it) => ({
          stockCheckId: id,
          finishedGoodItemId: it.finishedGoodItemId,
          quantity: it.quantity,
          price: it.price,
          note: it.note,
        })),
      });
    }

    return tx.stockCheck.findUniqueOrThrow({ where: { id }, include: detailInclude });
  });

  res.json({ ...item, affectedCostChecks });
});

/**
 * Xoá hẳn phiếu kiểm. Phiếu kiểm chỉ đi vào Check Cost theo đường TRỰC TIẾP (mốc đầu/cuối kỳ), nên
 * thay vì cảnh báo "hãy tạo lại", phiếu còn được Check Cost nào trỏ tới thì CHẶN: xoá mốc đi thì phiếu
 * Check Cost đó không còn kỳ để tạo lại, và khoá ngoại cũng không cho xoá. Phiếu không làm mốc cho ai
 * thì không ảnh hưởng số liệu nào.
 */
stockChecksRouter.delete("/:id", requirePermission("STOCK_CHECKS"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await prisma.stockCheck.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, "Không tìm thấy phiếu kiểm");
  assertOwner(existing, req.user, "Không tìm thấy phiếu kiểm");

  const referencing = await findAllCostChecksReferencingStockCheck(id);
  if (referencing.length > 0) {
    const codes = referencing.map((cc) => (cc.status === "CANCELLED" ? `${cc.code} (đã huỷ)` : cc.code)).join(", ");
    throw new HttpError(
      409,
      `Phiếu kiểm đang là mốc đầu/cuối kỳ của phiếu Check Cost ${codes}. Xoá phiếu Check Cost đó trước rồi mới xoá được phiếu kiểm.`,
    );
  }

  await prisma.stockCheck.delete({ where: { id } });
  res.json({ affectedCostChecks: [] });
});
