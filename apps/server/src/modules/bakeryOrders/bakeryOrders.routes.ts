import { Router } from "express";
import { prisma } from "../../config/db";
import { requirePermission } from "../../middleware/auth";
import { idFilter } from "../../utils/idList";
import { parsePagination } from "../../utils/pagination";
import { parseDateOnly, vnDayStartMs } from "../../utils/vnTime";
import { bakeryOrderNotifications } from "../notifications/notifications.service";
import {
  bakeryOrderConfirmSchema,
  bakeryOrderCreateSchema,
  bakeryOrderListQuerySchema,
  bakeryOrderReceiveSchema,
  bakeryOrderReceivedEditSchema,
  bakeryOrderStepSchema,
} from "./bakeryOrders.schemas";
import {
  bakeryOrderExportInclude,
  bakeryOrderListInclude,
  bakeryOrderOptions,
  bakeryOrderScopeWhere,
  cancelBakeryOrder,
  confirmBakeryOrder,
  createBakeryOrder,
  editReceivedBakeryOrder,
  findScopedBakeryOrder,
  pickUpBakeryOrder,
  receiveBakeryOrder,
  rejectBakeryOrder,
} from "./bakeryOrders.service";

/**
 * Đơn bánh: quán đặt → tiệm bánh xác nhận → vận chuyển lấy hàng → quán nhận (tự sinh phiếu nhập kho).
 * Mỗi bước là một route riêng mang quyền TƯỜNG MINH, vì POST cho mọi bước mà suy quyền theo method
 * thì bước nào cũng thành ADD.
 *
 * Thông báo gắn ở đây, SAU khi service đã commit (service trả về đơn đọc lại sau transaction) — xem
 * `notifyInBackground`. Admin sửa SL nhận (PUT /:id/received) cố ý không báo: đó là chỉnh sổ sách.
 */
export const bakeryOrdersRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

bakeryOrdersRouter.get("/", requirePermission("BAKERY_ORDERS", "VIEW"), async (req, res) => {
  const query = bakeryOrderListQuerySchema.parse(req.query);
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
      bakeryOrderScopeWhere(req.user),
      {
        status: query.status.length > 0 ? { in: query.status } : undefined,
        shopUserId: idFilter(query.shopUserId),
        supplierId: query.supplierId,
        createdAt,
      },
    ],
  };

  const [items, total] = await Promise.all([
    prisma.bakeryOrder.findMany({
      where,
      include: query.withItems ? bakeryOrderExportInclude : bakeryOrderListInclude,
      orderBy: [{ deliveryOn: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
    prisma.bakeryOrder.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});

// Khai TRƯỚC "/:id", không thì Express hiểu "options" là một id.
bakeryOrdersRouter.get("/options", requirePermission("BAKERY_ORDERS", "ADD"), async (req, res) => {
  const shopUserId = typeof req.query.shopUserId === "string" && req.query.shopUserId ? req.query.shopUserId : undefined;
  res.json({ bakeries: await bakeryOrderOptions(req.user, shopUserId) });
});

bakeryOrdersRouter.get("/:id", requirePermission("BAKERY_ORDERS", "VIEW"), async (req, res) => {
  res.json(await findScopedBakeryOrder(req.params.id as string, req.user));
});

bakeryOrdersRouter.post("/", requirePermission("BAKERY_ORDERS", "ADD"), async (req, res) => {
  const data = bakeryOrderCreateSchema.parse(req.body);
  const order = await createBakeryOrder(data, req.user);
  if (req.user) bakeryOrderNotifications.created(order, req.user);
  res.status(201).json(order);
});

bakeryOrdersRouter.post("/:id/confirm", requirePermission("BAKERY_ORDERS", "CONFIRM"), async (req, res) => {
  const data = bakeryOrderConfirmSchema.parse(req.body);
  const order = await confirmBakeryOrder(req.params.id as string, data, req.user);
  if (req.user) bakeryOrderNotifications.confirmed(order, req.user);
  res.json(order);
});

bakeryOrdersRouter.post("/:id/reject", requirePermission("BAKERY_ORDERS", "CONFIRM"), async (req, res) => {
  const order = await rejectBakeryOrder(req.params.id as string, req.user);
  if (req.user) bakeryOrderNotifications.rejected(order, req.user);
  res.json(order);
});

bakeryOrdersRouter.post("/:id/cancel", requirePermission("BAKERY_ORDERS", "CANCEL"), async (req, res) => {
  const order = await cancelBakeryOrder(req.params.id as string, req.user);
  if (req.user) bakeryOrderNotifications.cancelled(order, req.user);
  res.json(order);
});

bakeryOrdersRouter.post("/:id/pickup", requirePermission("BAKERY_ORDERS", "PICKUP"), async (req, res) => {
  const data = bakeryOrderStepSchema.parse(req.body);
  const order = await pickUpBakeryOrder(req.params.id as string, data, req.user);
  if (req.user) bakeryOrderNotifications.pickedUp(order, req.user);
  res.json(order);
});

bakeryOrdersRouter.post("/:id/receive", requirePermission("BAKERY_ORDERS", "RECEIVE"), async (req, res) => {
  const data = bakeryOrderReceiveSchema.parse(req.body);
  const { order, affectedCostChecks } = await receiveBakeryOrder(req.params.id as string, data, req.user);
  if (req.user) bakeryOrderNotifications.received(order, req.user);
  res.json({ ...order, affectedCostChecks });
});

bakeryOrdersRouter.put("/:id/received", requirePermission("BAKERY_ORDERS", "EDIT"), async (req, res) => {
  const data = bakeryOrderReceivedEditSchema.parse(req.body);
  const { order, affectedCostChecks } = await editReceivedBakeryOrder(req.params.id as string, data, req.user);
  res.json({ ...order, affectedCostChecks });
});
