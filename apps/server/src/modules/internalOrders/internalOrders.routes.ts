import { Router } from "express";
import { prisma } from "../../config/db";
import { requirePermission } from "../../middleware/auth";
import { parsePagination } from "../../utils/pagination";
import { internalOrderNotifications } from "../notifications/notifications.service";
import { parseDateOnly, vnDayStartMs } from "../../utils/vnTime";
import {
  internalOrderConfirmSchema,
  internalOrderCreateSchema,
  internalOrderListQuerySchema,
  internalOrderPairCreateSchema,
  internalOrderReceiveSchema,
  internalOrderReceivedEditSchema,
} from "./internalOrders.schemas";
import {
  cancelInternalOrder,
  confirmInternalOrder,
  createInternalOrder,
  createInternalOrderPair,
  deleteInternalOrderPair,
  editReceivedInternalOrder,
  findScopedInternalOrder,
  internalOrderListInclude,
  internalOrderOptions,
  internalOrderScopeWhere,
  listInternalOrderPairs,
  receiveInternalOrder,
  rejectInternalOrder,
} from "./internalOrders.service";

/**
 * Order nội bộ: quán mua đặt → quán bán xác nhận (chốt giá) → quán mua nhận (tự sinh phiếu nhập kho).
 * Mỗi bước là một route riêng mang quyền TƯỜNG MINH, vì POST cho mọi bước mà suy quyền theo method thì
 * bước nào cũng thành ADD.
 *
 * Thông báo đẩy gọi SAU khi service đã commit và không await (xem `notifyInBackground`). Admin sửa SL nhận
 * cố ý không báo — giống Order bánh.
 */
export const internalOrdersRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

internalOrdersRouter.get("/", requirePermission("INTERNAL_ORDERS", "VIEW"), async (req, res) => {
  const query = internalOrderListQuerySchema.parse(req.query);
  const { skip, take, page, pageSize } = parsePagination(req, 20);

  // Lọc theo NGÀY LẬP: ranh 00:00 giờ VN (Render chạy UTC — parseDateRange lệch 7 tiếng nên không dùng).
  const createdAt =
    query.from || query.to
      ? {
          gte: query.from ? new Date(vnDayStartMs(parseDateOnly(query.from))) : undefined,
          lt: query.to ? new Date(vnDayStartMs(parseDateOnly(query.to)) + DAY_MS) : undefined,
        }
      : undefined;

  const where = {
    AND: [
      internalOrderScopeWhere(req.user),
      {
        status: query.status.length > 0 ? { in: query.status } : undefined,
        buyerUserId: query.buyerUserId,
        sellerUserId: query.sellerUserId,
        createdAt,
      },
    ],
  };

  const [items, total] = await Promise.all([
    prisma.internalOrder.findMany({
      where,
      include: internalOrderListInclude,
      orderBy: [{ deliveryOn: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
    prisma.internalOrder.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});

// Khai TRƯỚC "/:id", không thì Express hiểu "options" là một id.
internalOrdersRouter.get("/options", requirePermission("INTERNAL_ORDERS", "ADD"), async (req, res) => {
  const buyerUserId = typeof req.query.buyerUserId === "string" && req.query.buyerUserId ? req.query.buyerUserId : undefined;
  res.json({ sellers: await internalOrderOptions(req.user, buyerUserId) });
});

internalOrdersRouter.get("/:id", requirePermission("INTERNAL_ORDERS", "VIEW"), async (req, res) => {
  res.json(await findScopedInternalOrder(req.params.id as string, req.user));
});

internalOrdersRouter.post("/", requirePermission("INTERNAL_ORDERS", "ADD"), async (req, res) => {
  const data = internalOrderCreateSchema.parse(req.body);
  const order = await createInternalOrder(data, req.user);
  if (req.user) internalOrderNotifications.created(order, req.user);
  res.status(201).json(order);
});

internalOrdersRouter.post("/:id/confirm", requirePermission("INTERNAL_ORDERS", "CONFIRM"), async (req, res) => {
  const data = internalOrderConfirmSchema.parse(req.body ?? {});
  const order = await confirmInternalOrder(req.params.id as string, data, req.user);
  if (req.user) internalOrderNotifications.confirmed(order, req.user);
  res.json(order);
});

internalOrdersRouter.post("/:id/reject", requirePermission("INTERNAL_ORDERS", "CONFIRM"), async (req, res) => {
  const order = await rejectInternalOrder(req.params.id as string, req.user);
  if (req.user) internalOrderNotifications.rejected(order, req.user);
  res.json(order);
});

internalOrdersRouter.post("/:id/cancel", requirePermission("INTERNAL_ORDERS", "CANCEL"), async (req, res) => {
  const order = await cancelInternalOrder(req.params.id as string, req.user);
  if (req.user) internalOrderNotifications.cancelled(order, req.user);
  res.json(order);
});

internalOrdersRouter.post("/:id/receive", requirePermission("INTERNAL_ORDERS", "RECEIVE"), async (req, res) => {
  const data = internalOrderReceiveSchema.parse(req.body);
  const { order, affectedCostChecks } = await receiveInternalOrder(req.params.id as string, data, req.user);
  if (req.user) internalOrderNotifications.received(order, req.user);
  res.json({ ...order, affectedCostChecks });
});

internalOrdersRouter.put("/:id/received", requirePermission("INTERNAL_ORDERS", "EDIT"), async (req, res) => {
  const data = internalOrderReceivedEditSchema.parse(req.body);
  const { order, affectedCostChecks } = await editReceivedInternalOrder(req.params.id as string, data, req.user);
  res.json({ ...order, affectedCostChecks });
});

/** Cặp hàng order nội bộ (đồ thành phẩm bên bán ↔ hàng hoá bên mua). Mount ở `/api/internal-order-pairs`. */
export const internalOrderPairsRouter = Router();

internalOrderPairsRouter.get("/", requirePermission("INTERNAL_ORDER_PAIRS", "VIEW"), async (_req, res) => {
  res.json(await listInternalOrderPairs());
});

internalOrderPairsRouter.post("/", requirePermission("INTERNAL_ORDER_PAIRS", "EDIT"), async (req, res) => {
  const data = internalOrderPairCreateSchema.parse(req.body);
  res.status(201).json(await createInternalOrderPair(data));
});

internalOrderPairsRouter.delete("/:id", requirePermission("INTERNAL_ORDER_PAIRS", "EDIT"), async (req, res) => {
  await deleteInternalOrderPair(req.params.id as string);
  res.status(204).end();
});
