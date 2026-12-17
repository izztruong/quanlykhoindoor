import type { z } from "zod";
import { prisma } from "../../config/db";
import type { Prisma, ProductType } from "../../generated/prisma/client";
import type { AuthUser } from "../../middleware/auth";
import { generateCode } from "../../utils/codeGenerator";
import { findCostChecksUsingPeriodRecords, type AffectedCostCheck } from "../../utils/costCheckImpact";
import { HttpError } from "../../utils/httpError";
import { assertItemsInShopMenu, grantProductsToShop } from "../../utils/shopMenu";
import { resolveTargetUserId } from "../../utils/targetUser";
import { withCatalogExportPrice } from "../../utils/importPrice";
import { withCatalogVat } from "../../utils/vat";
import { parseDateOnly } from "../../utils/vnTime";
import type {
  internalOrderConfirmSchema,
  internalOrderCreateSchema,
  internalOrderPairCreateSchema,
  internalOrderReceiveSchema,
  internalOrderReceivedEditSchema,
} from "./internalOrders.schemas";

const NOT_FOUND = "Không tìm thấy order nội bộ";
const STALE = "Đơn vừa được người khác cập nhật — tải lại trang để xem trạng thái mới";
/** Cùng biên như Order bánh: đồng hồ máy người dùng lệch vài phút là chuyện thường. */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
/** Cùng lý do như salesOrders: mặc định 5 giây không đủ cho vài chục dòng trên Neon. */
const TX_OPTIONS = { timeout: 20000 };

/**
 * Loại hàng hoá bên mua được phép khai cặp. Ba loại còn lại (`NVL_TIEU_HAO`, `DUNG_CU`, `KHAC`) không
 * vào Check Cost — nhận về bằng order nội bộ thì bên mua không thấy chi phí đâu, còn bên bán vẫn ghi
 * doanh thu. Nhóm doanh thu của bên bán suy từ đúng loại này, xem `internalRevenueGroup`.
 */
const PAIRABLE_PRODUCT_TYPES: ProductType[] = ["NVL", "COC_TAKE", "DO_AN_VAT", "BANH"];

const person = { select: { id: true, name: true } } as const;
const productSelect = { select: { id: true, code: true, name: true, type: true, unit: { select: { name: true } } } } as const;
const finishedGoodSelect = { select: { id: true, code: true, name: true } } as const;

export const internalOrderListInclude = {
  buyerUser: person,
  sellerUser: person,
  createdBy: person,
  _count: { select: { items: true } },
} satisfies Prisma.InternalOrderInclude;

export const internalOrderDetailInclude = {
  buyerUser: person,
  sellerUser: person,
  createdBy: person,
  confirmedBy: person,
  receivedBy: person,
  cancelledBy: person,
  items: {
    include: { product: productSelect, finishedGoodItem: finishedGoodSelect },
    orderBy: { product: { name: "asc" } },
  },
  stockImport: { select: { id: true, code: true } },
} satisfies Prisma.InternalOrderInclude;

/**
 * Phạm vi: một đơn thuộc HAI phía — quán mua và quán bán — nên khớp một bên là thấy, giống phiếu điều
 * chuyển và Order bánh. Không neo theo `createdById`: admin đặt hộ quán là chuyện thường.
 */
export function internalOrderScopeWhere(user: AuthUser | undefined): Prisma.InternalOrderWhereInput {
  if (user?.scope === "ALL") return {};
  const id = user?.id ?? "__none__";
  return { OR: [{ buyerUserId: id }, { sellerUserId: id }] };
}

export async function findScopedInternalOrder(id: string, user: AuthUser | undefined) {
  const order = await prisma.internalOrder.findFirst({
    where: { id, ...internalOrderScopeWhere(user) },
    include: internalOrderDetailInclude,
  });
  if (!order) throw new HttpError(404, NOT_FOUND);
  return order;
}

type ScopedOrder = Awaited<ReturnType<typeof findScopedInternalOrder>>;

/**
 * Quyền theo action chưa đủ: một quán vừa đặt của người khác vừa bán cho người khác nên có thể nắm cả
 * ADD lẫn CONFIRM — vẫn không được tự xác nhận đơn CHÍNH NÓ đặt. Mỗi bước chốt đúng phía: bên bán xác
 * nhận/từ chối, bên mua huỷ và nhận. Phạm vi ALL (admin) làm thay được mọi phía.
 */
function assertActor(user: AuthUser | undefined, ownerId: string, message: string) {
  if (user?.scope === "ALL") return;
  if (!user || user.id !== ownerId) throw new HttpError(403, message);
}

function assertStatus(order: ScopedOrder, expected: ScopedOrder["status"], message: string) {
  if (order.status !== expected) throw new HttpError(409, message);
}

/** Số lượng một bước phải phủ ĐÚNG các dòng của đơn — thiếu là cột rỗng không ai biết, thừa là hàng lạ. */
function stepQuantities(order: ScopedOrder, items: { productId: string; quantity: number }[]): Map<string, number> {
  const byProduct = new Map(items.map((it) => [it.productId, it.quantity]));
  const orderIds = new Set(order.items.map((it) => it.productId));
  const missing = order.items.filter((it) => !byProduct.has(it.productId)).map((it) => it.product.name);
  const extra = items.filter((it) => !orderIds.has(it.productId));
  if (missing.length > 0) throw new HttpError(400, `Thiếu số lượng cho: ${missing.join(", ")}`);
  if (extra.length > 0) throw new HttpError(400, "Có dòng hàng không thuộc đơn này");
  return byProduct;
}

function assertNotInFuture(at: Date) {
  if (at.getTime() > Date.now() + FUTURE_TOLERANCE_MS) throw new HttpError(400, "Thời gian nhận không được ở tương lai");
}

/** Cập nhật trạng thái kèm điều kiện trạng thái cũ — hai người bấm cùng lúc thì người sau nhận 409. */
async function transition(
  tx: Prisma.TransactionClient,
  id: string,
  from: ScopedOrder["status"],
  data: Prisma.InternalOrderUncheckedUpdateManyInput,
) {
  const { count } = await tx.internalOrder.updateMany({ where: { id, status: from }, data });
  if (count === 0) throw new HttpError(409, STALE);
}

async function shopWarehouseId(shopUserId: string, shopName: string): Promise<string> {
  const warehouse = await prisma.warehouse.findUnique({ where: { shopUserId }, select: { id: true } });
  if (!warehouse) {
    throw new HttpError(409, `Quán "${shopName}" chưa có kho — vào Danh mục → Kho hàng để tạo kho cho quán trước`);
  }
  return warehouse.id;
}

/**
 * Bên bán phải là quán thường. Tiệm bánh KHÔNG được bán qua đây: Check Cost tiệm bánh đọc "Bánh bán
 * ra" thay cho POS, nên cho tiệm bánh bán thêm qua order nội bộ là mở đường tính doanh thu hai lần.
 */
async function assertSeller(sellerUserId: string, buyerUserId: string) {
  const seller = await prisma.user.findUnique({
    where: { id: sellerUserId },
    select: { name: true, role: { select: { isShop: true, isBakery: true } } },
  });
  if (!seller || !seller.role.isShop) throw new HttpError(400, "Quán bán phải là một tài khoản quán");
  if (seller.role.isBakery) {
    throw new HttpError(400, `"${seller.name}" là tiệm bánh — bánh đi đường Order bánh / Bánh bán ra, không qua order nội bộ`);
  }
  if (sellerUserId === buyerUserId) throw new HttpError(400, "Quán không đặt hàng của chính mình");
}

/** Dòng phiếu nhập tự sinh: chỉ hàng có SL nhận > 0, giá là giá nội bộ đã chốt lúc bên bán xác nhận. */
function importLines(order: ScopedOrder, received: Map<string, number>) {
  return order.items
    .map((it) => {
      const quantity = received.get(it.productId) ?? 0;
      const costPrice = it.unitPrice != null ? Number(it.unitPrice) : 0;
      return { productId: it.productId, quantity, costPrice, costAmount: quantity * costPrice };
    })
    .filter((line) => line.quantity > 0);
}

/** Phiếu nhập kho tự sinh của một order nội bộ — một chỗ duy nhất cho bước nhận và bước admin sửa. */
async function createOrderImport(
  tx: Prisma.TransactionClient,
  order: ScopedOrder,
  warehouseId: string,
  transactionAt: Date,
  lines: ReturnType<typeof importLines>,
  createdById: string | undefined,
) {
  return tx.stockImport.create({
    data: {
      code: generateCode("PN"),
      type: "PURCHASE",
      transactionAt,
      // Hàng nội bộ chuỗi, không phải mua bằng tiền mặt hay chuyển khoản.
      form: "OTHER",
      status: "COMPLETED",
      note: `Tự sinh từ order nội bộ ${order.code} của ${order.sellerUser.name}`,
      warehouseId,
      // Bên bán là một quán, không phải NCC — để trống, ghi chú và liên kết `internalOrderId` đủ truy ngược.
      supplierId: null,
      createdById,
      internalOrderId: order.id,
      items: { create: await withCatalogVat(tx, await withCatalogExportPrice(tx, lines)) },
    },
  });
}

// ---------------------------------------------------------------------------
// Đơn

/**
 * Dữ liệu cho form đặt: các quán bán được (quán thường, không phải chính mình) và hàng đặt được từ mỗi
 * quán — cặp có đồ thành phẩm nằm trong menu bên bán, cả hai phía còn đang dùng. CỐ Ý không trả giá:
 * bên mua không cần biết giá để đặt, giá chốt ở bước bên bán xác nhận.
 */
export async function internalOrderOptions(user: AuthUser | undefined, requestedBuyerUserId?: string) {
  const buyerUserId = resolveTargetUserId(user, requestedBuyerUserId);

  const [sellers, pairs] = await Promise.all([
    prisma.user.findMany({
      where: { id: { not: buyerUserId }, role: { isShop: true, isBakery: false } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.internalOrderPair.findMany({
      where: { product: { active: true }, finishedGoodItem: { active: true } },
      select: {
        product: { select: { id: true, code: true, name: true, unit: { select: { name: true } } } },
        finishedGoodItem: { select: { shops: { select: { shopUserId: true } } } },
      },
      orderBy: { product: { name: "asc" } },
    }),
  ]);

  // Cùng quy ước với `menuWhere`: món chưa gán quán nào = có trong menu MỌI quán.
  return sellers
    .map((seller) => ({
      sellerUserId: seller.id,
      name: seller.name,
      products: pairs
        .filter((p) => p.finishedGoodItem.shops.length === 0 || p.finishedGoodItem.shops.some((s) => s.shopUserId === seller.id))
        .map((p) => p.product),
    }))
    .filter((s) => s.products.length > 0);
}

export async function createInternalOrder(data: z.infer<typeof internalOrderCreateSchema>, user: AuthUser | undefined) {
  const buyerUserId = resolveTargetUserId(user, data.buyerUserId);

  const buyer = await prisma.user.findUnique({
    where: { id: buyerUserId },
    select: { name: true, role: { select: { isShop: true } } },
  });
  if (!buyer || !buyer.role.isShop) throw new HttpError(400, "Chỉ tài khoản quán mới đặt được order nội bộ");
  await assertSeller(data.sellerUserId, buyerUserId);

  // Kiểm kho ngay lúc đặt chứ không đợi tới bước nhận: tới lúc đó hàng đã ở trước cửa quán.
  await shopWarehouseId(buyerUserId, buyer.name);

  const productIds = data.items.map((it) => it.productId);
  const pairs = await prisma.internalOrderPair.findMany({
    where: { productId: { in: productIds } },
    select: { productId: true, finishedGoodItemId: true },
  });
  const fgByProduct = new Map(pairs.map((p) => [p.productId, p.finishedGoodItemId]));
  const unpaired = productIds.filter((id) => !fgByProduct.has(id));
  if (unpaired.length > 0) {
    const names = await prisma.product.findMany({ where: { id: { in: unpaired } }, select: { name: true } });
    throw new HttpError(
      400,
      `Chưa khai cặp order nội bộ cho: ${names.map((n) => n.name).join(", ")}. Khai ở Quản trị → Cặp hàng order nội bộ`,
    );
  }
  // Bên bán chỉ bán được thứ nằm trong menu của mình — y như phiếu kiểm/điều chuyển của quán đó.
  await assertItemsInShopMenu(data.sellerUserId, [...fgByProduct.values()]);

  return prisma.internalOrder.create({
    data: {
      code: generateCode("NB"),
      buyerUserId,
      sellerUserId: data.sellerUserId,
      deliveryOn: parseDateOnly(data.deliveryOn),
      note: data.note,
      createdById: user?.id,
      items: {
        create: data.items.map((it) => ({
          productId: it.productId,
          finishedGoodItemId: fgByProduct.get(it.productId) as string,
          orderedQty: it.orderedQty,
          note: it.note,
        })),
      },
    },
    include: internalOrderDetailInclude,
  });
}

/**
 * Bên bán xác nhận CẢ ĐƠN — không gửi `items` thì SL xác nhận = SL đặt. Giá nội bộ CHỐT ở bước này bằng
 * giá vốn hiện tại của hàng hoá: đó cũng là giá Check Cost bên mua dùng để định giá hàng này, nên doanh
 * thu bên bán và chi phí bên mua khớp nhau tới khi giá vốn đổi.
 */
export async function confirmInternalOrder(id: string, data: z.infer<typeof internalOrderConfirmSchema>, user: AuthUser | undefined) {
  const order = await findScopedInternalOrder(id, user);
  assertActor(user, order.sellerUserId, "Chỉ quán bán mới xác nhận được");
  assertStatus(order, "ORDERED", "Đơn không còn ở bước chờ quán bán xác nhận");

  let quantities: Map<string, number>;
  if (data.items) {
    quantities = stepQuantities(order, data.items);
    if ([...quantities.values()].every((q) => q === 0)) {
      throw new HttpError(400, "Mọi dòng đều bằng 0 — muốn không nhận đơn thì bấm Từ chối");
    }
  } else {
    quantities = new Map(order.items.map((it) => [it.productId, Number(it.orderedQty)]));
  }

  const products = await prisma.product.findMany({
    where: { id: { in: order.items.map((it) => it.productId) } },
    select: { id: true, costPrice: true },
  });
  const priceByProduct = new Map(products.map((p) => [p.id, Number(p.costPrice)]));
  const unpriced = order.items.filter((it) => (quantities.get(it.productId) ?? 0) > 0 && !(priceByProduct.get(it.productId)! > 0));
  if (unpriced.length > 0) {
    throw new HttpError(
      400,
      `Chưa có giá nội bộ (giá vốn hàng hoá) cho: ${unpriced.map((it) => it.product.name).join(", ")}. Khai ở Danh mục → Hàng hoá`,
    );
  }

  await prisma.$transaction(async (tx) => {
    await transition(tx, id, "ORDERED", { status: "CONFIRMED", confirmedById: user?.id, confirmedAt: new Date() });
    for (const it of order.items) {
      await tx.internalOrderItem.update({
        where: { id: it.id },
        data: { confirmedQty: quantities.get(it.productId), unitPrice: priceByProduct.get(it.productId) ?? null },
      });
    }
  }, TX_OPTIONS);

  return findScopedInternalOrder(id, user);
}

/** Bên bán từ chối cả đơn — cùng quyền CONFIRM, vì đó là một câu trả lời của cùng một bước. */
export async function rejectInternalOrder(id: string, user: AuthUser | undefined) {
  const order = await findScopedInternalOrder(id, user);
  assertActor(user, order.sellerUserId, "Chỉ quán bán mới từ chối được");
  assertStatus(order, "ORDERED", "Đơn không còn ở bước chờ quán bán xác nhận");
  await prisma.$transaction((tx) =>
    transition(tx, id, "ORDERED", { status: "CANCELLED", cancelledById: user?.id, cancelledAt: new Date() }),
  );
  return findScopedInternalOrder(id, user);
}

/** Bên mua huỷ đơn của mình khi bên bán chưa xác nhận. */
export async function cancelInternalOrder(id: string, user: AuthUser | undefined) {
  const order = await findScopedInternalOrder(id, user);
  assertActor(user, order.buyerUserId, "Chỉ quán đặt đơn mới huỷ được");
  assertStatus(order, "ORDERED", "Quán bán đã xác nhận nên không huỷ được nữa");
  await prisma.$transaction((tx) =>
    transition(tx, id, "ORDERED", { status: "CANCELLED", cancelledById: user?.id, cancelledAt: new Date() }),
  );
  return findScopedInternalOrder(id, user);
}

/** Phiếu Check Cost bị ảnh hưởng: của CẢ HAI bên — bên mua qua phiếu nhập, bên bán qua doanh thu + định mức. */
function affectedPairs(order: ScopedOrder, ...times: Date[]) {
  return times.flatMap((at) => [
    { shopUserId: order.buyerUserId, at },
    { shopUserId: order.sellerUserId, at },
  ]);
}

/**
 * Bên mua xác nhận SL nhận → đơn HOÀN THÀNH và TỰ SINH phiếu nhập kho cho kho bên mua, trong cùng một
 * transaction. Từ lúc này đơn cũng đi vào Check Cost bên bán (doanh thu + định mức NVL).
 */
export async function receiveInternalOrder(
  id: string,
  data: z.infer<typeof internalOrderReceiveSchema>,
  user: AuthUser | undefined,
): Promise<{ order: ScopedOrder; affectedCostChecks: AffectedCostCheck[] }> {
  const order = await findScopedInternalOrder(id, user);
  assertActor(user, order.buyerUserId, "Chỉ quán đặt đơn mới xác nhận nhận hàng được");
  assertStatus(order, "CONFIRMED", "Đơn chưa được quán bán xác nhận, hoặc đã nhận hàng rồi");

  const quantities = stepQuantities(order, data.items);
  const receivedAt = data.receivedAt ?? new Date();
  assertNotInFuture(receivedAt);
  const warehouseId = await shopWarehouseId(order.buyerUserId, order.buyerUser.name);
  const lines = importLines(order, quantities);

  await prisma.$transaction(async (tx) => {
    await transition(tx, id, "CONFIRMED", { status: "COMPLETED", receivedById: user?.id, receivedAt });
    for (const it of order.items) {
      await tx.internalOrderItem.update({ where: { id: it.id }, data: { receivedQty: quantities.get(it.productId) } });
    }
    // Không nhận được cái nào thì không có hàng vào kho — khỏi sinh một phiếu nhập rỗng.
    if (lines.length > 0) {
      await createOrderImport(tx, order, warehouseId, receivedAt, lines, user?.id);
      // Thiếu bước này thì bên mua giữ hàng mà phiếu kiểm không hiện dòng — y như điều chuyển.
      await grantProductsToShop(tx, order.buyerUserId, lines.map((l) => l.productId));
    }
  }, TX_OPTIONS);

  return {
    order: await findScopedInternalOrder(id, user),
    affectedCostChecks: await findCostChecksUsingPeriodRecords(affectedPairs(order, receivedAt)),
  };
}

/**
 * Admin sửa SL nhận và giờ nhận của đơn ĐÃ HOÀN THÀNH. Phiếu nhập tự sinh đổi theo trong cùng
 * transaction — màn phiếu nhập khoá phiếu đó lại, nên đây là đường DUY NHẤT sửa được nó. Cảnh báo
 * Check Cost xét cả mốc CŨ lẫn mốc MỚI, cho cả hai bên.
 */
export async function editReceivedInternalOrder(
  id: string,
  data: z.infer<typeof internalOrderReceivedEditSchema>,
  user: AuthUser | undefined,
): Promise<{ order: ScopedOrder; affectedCostChecks: AffectedCostCheck[] }> {
  const order = await findScopedInternalOrder(id, user);
  assertStatus(order, "COMPLETED", "Chỉ sửa được đơn đã hoàn thành");

  const quantities = stepQuantities(order, data.items);
  assertNotInFuture(data.receivedAt);
  const lines = importLines(order, quantities);
  const warehouseId = order.stockImport ? null : await shopWarehouseId(order.buyerUserId, order.buyerUser.name);

  await prisma.$transaction(async (tx) => {
    await tx.internalOrder.update({ where: { id }, data: { receivedAt: data.receivedAt } });
    for (const it of order.items) {
      await tx.internalOrderItem.update({ where: { id: it.id }, data: { receivedQty: quantities.get(it.productId) } });
    }

    if (order.stockImport) {
      // Giữ nguyên phiếu (mã đã có thể in ra, ảnh treo vào nó) — chỉ thay dòng và mốc.
      // Đọc giá xuất đã chốt TRƯỚC khi xoá dòng: sửa SL nhận không được kéo giá danh mục mới vào phiếu cũ.
      const previous = await tx.stockImportItem.findMany({
        where: { stockImportId: order.stockImport.id },
        select: { productId: true, exportPrice: true },
      });
      const items = await withCatalogVat(tx, await withCatalogExportPrice(tx, lines, previous));
      await tx.stockImportItem.deleteMany({ where: { stockImportId: order.stockImport.id } });
      await tx.stockImport.update({
        where: { id: order.stockImport.id },
        data: { transactionAt: data.receivedAt, items: { create: items } },
      });
    } else if (lines.length > 0 && warehouseId) {
      await createOrderImport(tx, order, warehouseId, data.receivedAt, lines, user?.id);
    }
    await grantProductsToShop(tx, order.buyerUserId, lines.map((l) => l.productId));
  }, TX_OPTIONS);

  return {
    order: await findScopedInternalOrder(id, user),
    affectedCostChecks: await findCostChecksUsingPeriodRecords(
      affectedPairs(order, order.receivedAt ?? data.receivedAt, data.receivedAt),
    ),
  };
}

// ---------------------------------------------------------------------------
// Cặp hàng

const pairInclude = {
  finishedGoodItem: { select: { id: true, code: true, name: true, unit: { select: { id: true, name: true } } } },
  product: {
    select: { id: true, code: true, name: true, type: true, costPrice: true, unit: { select: { id: true, name: true } } },
  },
} satisfies Prisma.InternalOrderPairInclude;

export function listInternalOrderPairs() {
  return prisma.internalOrderPair.findMany({ include: pairInclude, orderBy: { finishedGoodItem: { code: "asc" } } });
}

export async function createInternalOrderPair(data: z.infer<typeof internalOrderPairCreateSchema>) {
  const [fg, product, existing] = await Promise.all([
    prisma.finishedGoodItem.findUnique({
      where: { id: data.finishedGoodItemId },
      select: { name: true, category: true, unitId: true, unit: { select: { name: true } } },
    }),
    prisma.product.findUnique({
      where: { id: data.productId },
      select: { name: true, type: true, unitId: true, unit: { select: { name: true } } },
    }),
    prisma.internalOrderPair.findFirst({
      where: { OR: [{ finishedGoodItemId: data.finishedGoodItemId }, { productId: data.productId }] },
      include: pairInclude,
    }),
  ]);
  if (!fg) throw new HttpError(404, "Không tìm thấy đồ thành phẩm");
  if (!product) throw new HttpError(404, "Không tìm thấy hàng hoá");
  // Chỉ đồ pha sẵn: món TRA/ĐAV/Bánh không có trong phiếu kiểm của quán bán, nên đồ đã làm mà chưa giao
  // không có chỗ đếm tồn — Check Cost bên bán sẽ thấy NVL biến mất.
  if (fg.category !== "THANH_PHAM") {
    throw new HttpError(400, `"${fg.name}" không thuộc nhóm Thành phẩm — chỉ đồ thành phẩm mới bán nội bộ được`);
  }
  if (!PAIRABLE_PRODUCT_TYPES.includes(product.type)) {
    throw new HttpError(
      400,
      `"${product.name}" thuộc loại không tính vào Check Cost — chọn hàng loại Nguyên vật liệu, Cốc & ống hút, Đồ ăn vặt hoặc Bánh`,
    );
  }
  if (fg.unitId !== product.unitId) {
    throw new HttpError(
      400,
      `Hai bên khác đơn vị: "${fg.name}" tính theo ${fg.unit.name}, "${product.name}" tính theo ${product.unit.name} — số lượng trên đơn dùng chung cho cả hai nên phải cùng đơn vị`,
    );
  }
  if (existing) {
    throw new HttpError(
      409,
      `Đã có cặp "${existing.finishedGoodItem.name}" ↔ "${existing.product.name}" — mỗi đồ thành phẩm và mỗi hàng hoá chỉ thuộc một cặp`,
    );
  }

  return prisma.internalOrderPair.create({ data, include: pairInclude });
}

/** Xoá cặp không đụng đơn cũ: mỗi dòng đơn đã chụp sẵn cả hai id. Chỉ là không đặt mới được nữa. */
export async function deleteInternalOrderPair(id: string) {
  const { count } = await prisma.internalOrderPair.deleteMany({ where: { id } });
  if (count === 0) throw new HttpError(404, "Không tìm thấy cặp hàng");
}
