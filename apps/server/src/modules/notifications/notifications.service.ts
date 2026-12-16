import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { NotificationType } from "../../generated/prisma/client";
import { can, type AuthUser } from "../../middleware/auth";
import { SCOPE_ALL_CODE } from "../roles/permissions";

const expo = new Expo(env.expoAccessToken ? { accessToken: env.expoAccessToken } : {});

/** Kênh thông báo Android — app mobile tạo kênh cùng mã này (src/lib/pushNotifications.ts). */
export const ANDROID_CHANNEL_ID = "default";

/** Người xem màn cài đặt: quyền của họ + vai trò có phải quán không (người xác nhận luôn không phải quán). */
export interface NotificationViewer {
  user: AuthUser;
  isShop: boolean;
}

interface CatalogEntry {
  group: "Đơn hàng" | "Order bánh" | "Order nội bộ" | "Điều chuyển" | "Đề xuất chi";
  label: string;
  description: string;
  /** Người này có khả năng nhận loại thông báo này không — màn cài đặt chỉ hiện những loại trả true. */
  appliesTo: (viewer: NotificationViewer) => boolean;
}

/**
 * Người "có quyền duyệt đơn" theo nghĩa nhận được thông báo: phải có thêm phạm vi mọi quán. Thiếu nó
 * thì GET /sales-orders/:id gọi assertOwner và trả 404 trên đơn của quán khác — tức nhận thông báo mà
 * bấm vào không mở được. Giữ khớp với orderApproverIds() bên dưới.
 */
function isOrderApprover(user: AuthUser): boolean {
  return user.isSystem || (can(user, "ORDERS", "APPROVE") && user.scope === "ALL");
}

/**
 * Người vận chuyển order bánh: quyền PICKUP kèm phạm vi mọi quán — họ không thuộc phía nào của đơn
 * nên thiếu phạm vi thì GET /bakery-orders/:id trả 404. Admin hệ thống CỐ Ý không tính: họ không đi
 * lấy bánh, và mỗi đơn cần vận chuyển sẽ thành một thông báo thừa. Giữ khớp với bakeryShipperIds().
 */
function isBakeryShipper(user: AuthUser): boolean {
  return !user.isSystem && can(user, "BAKERY_ORDERS", "PICKUP") && user.scope === "ALL";
}

/** Danh mục duy nhất của các loại thông báo. Thêm loại mới: thêm enum trong schema.prisma + một dòng ở đây. */
export const NOTIFICATION_CATALOG: Record<NotificationType, CatalogEntry> = {
  ORDER_CREATED: {
    group: "Đơn hàng",
    label: "Đơn hàng mới",
    description: "Khi quán tạo đơn hàng hoặc Order nhanh cần bạn xử lý",
    appliesTo: ({ user }) => isOrderApprover(user),
  },
  ORDER_COMPLETED: {
    group: "Đơn hàng",
    label: "Đơn đã được xử lý",
    description: "Khi đơn của bạn được admin đánh dấu đã xử lý",
    appliesTo: ({ user }) => can(user, "ORDERS", "ADD"),
  },
  ORDER_CANCELLED: {
    group: "Đơn hàng",
    label: "Đơn bị huỷ",
    description: "Khi một đơn hàng liên quan tới bạn bị huỷ",
    appliesTo: ({ user }) => can(user, "ORDERS", "ADD") || isOrderApprover(user),
  },
  BAKERY_ORDER_CREATED: {
    group: "Order bánh",
    label: "Order bánh mới",
    description: "Khi quán đặt order bánh với tiệm bánh của bạn",
    appliesTo: ({ user }) => can(user, "BAKERY_ORDERS", "CONFIRM"),
  },
  BAKERY_ORDER_RESPONDED: {
    group: "Order bánh",
    label: "Order bánh được xác nhận hoặc bị từ chối",
    description: "Khi tiệm bánh xác nhận hoặc từ chối order bánh của quán bạn",
    appliesTo: ({ user }) => can(user, "BAKERY_ORDERS", "ADD"),
  },
  BAKERY_ORDER_DELIVERY: {
    group: "Order bánh",
    label: "Vận chuyển order bánh",
    description: "Khi có order bánh cần đi lấy hàng, hoặc order bánh của quán bạn đang được giao",
    appliesTo: ({ user }) => isBakeryShipper(user) || can(user, "BAKERY_ORDERS", "RECEIVE"),
  },
  BAKERY_ORDER_FINISHED: {
    group: "Order bánh",
    label: "Order bánh đã nhận hoặc bị huỷ",
    description: "Khi quán đã nhận hàng, hoặc huỷ order bánh đặt với tiệm bánh của bạn",
    appliesTo: ({ user }) => can(user, "BAKERY_ORDERS", "CONFIRM"),
  },
  INTERNAL_ORDER_CREATED: {
    group: "Order nội bộ",
    label: "Order nội bộ mới",
    description: "Khi quán khác đặt order nội bộ với quán bạn",
    appliesTo: ({ user }) => can(user, "INTERNAL_ORDERS", "CONFIRM"),
  },
  INTERNAL_ORDER_RESPONDED: {
    group: "Order nội bộ",
    label: "Order nội bộ được xác nhận hoặc bị từ chối",
    description: "Khi quán bán xác nhận hoặc từ chối order nội bộ của quán bạn",
    appliesTo: ({ user }) => can(user, "INTERNAL_ORDERS", "ADD"),
  },
  INTERNAL_ORDER_FINISHED: {
    group: "Order nội bộ",
    label: "Order nội bộ đã nhận hoặc bị huỷ",
    description: "Khi quán mua đã nhận hàng, hoặc huỷ order nội bộ đặt với quán bạn",
    appliesTo: ({ user }) => can(user, "INTERNAL_ORDERS", "CONFIRM"),
  },
  MATERIAL_TRANSFER_CREATED: {
    group: "Điều chuyển",
    label: "Phiếu điều chuyển cần xác nhận",
    description: "Khi quán khác lập phiếu điều chuyển hàng sang quán bạn",
    appliesTo: ({ user }) => can(user, "MATERIAL_TRANSFERS", "RECEIVE"),
  },
  MATERIAL_TRANSFER_RECEIVED: {
    group: "Điều chuyển",
    label: "Phiếu điều chuyển đã được nhận",
    description: "Khi quán nhận xác nhận số lượng trên phiếu điều chuyển quán bạn gửi",
    appliesTo: ({ user }) => can(user, "MATERIAL_TRANSFERS", "ADD"),
  },
  EXPENSE_PROPOSAL_CREATED: {
    group: "Đề xuất chi",
    label: "Phiếu cần bạn duyệt",
    description: "Khi có phiếu đề xuất chi chọn bạn làm người duyệt",
    // Người xác nhận bắt buộc là tài khoản không phải quán (assertParties trong expenseProposals.service.ts).
    appliesTo: ({ isShop }) => !isShop,
  },
  EXPENSE_PROPOSAL_DECIDED: {
    group: "Đề xuất chi",
    label: "Phiếu được duyệt hoặc bị từ chối",
    description: "Khi phiếu bạn lập được duyệt hoặc bị từ chối",
    appliesTo: ({ user }) => can(user, "EXPENSE_PROPOSALS", "ADD"),
  },
  EXPENSE_PROPOSAL_PAID: {
    group: "Đề xuất chi",
    label: "Phiếu được tạm ứng hoặc đã hoàn thành",
    description: "Khi phiếu bạn lập được tạm ứng (kể cả tạm ứng thêm) hoặc đã hoàn thành",
    appliesTo: ({ user }) => can(user, "EXPENSE_PROPOSALS", "ADD"),
  },
};

/** Mọi tài khoản nhận thông báo "đơn hàng cần duyệt". Cùng điều kiện với isOrderApprover. */
export async function orderApproverIds(): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      role: {
        OR: [{ isSystem: true }, { permissions: { hasEvery: ["ORDERS.APPROVE", SCOPE_ALL_CODE] } }],
      },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/** Mọi tài khoản nhận thông báo "order bánh cần vận chuyển". Cùng điều kiện với isBakeryShipper. */
export async function bakeryShipperIds(): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { role: { isSystem: false, permissions: { hasEvery: ["BAKERY_ORDERS.PICKUP", SCOPE_ALL_CODE] } } },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export interface NotifyInput {
  type: NotificationType;
  /** Danh sách id, hoặc hàm tự đi tìm (vd orderApproverIds) — để việc tra cứu cũng nằm sau lớp bắt lỗi. */
  recipientIds: (string | null | undefined)[] | (() => Promise<string[]>);
  /** Người vừa thao tác — không bao giờ tự báo cho chính mình. */
  actorId?: string;
  title: string;
  body: string;
  /** Đường dẫn trong app mobile khi bấm vào thông báo. */
  href?: string;
}

async function notify({ type, recipientIds, actorId, title, body, href }: NotifyInput): Promise<void> {
  const ids = typeof recipientIds === "function" ? await recipientIds() : recipientIds;
  const candidates = [...new Set(ids.filter((id): id is string => Boolean(id) && id !== actorId))];
  if (candidates.length === 0) return;

  // Không có dòng tuỳ chọn = đang bật, nên chỉ cần loại những người đã chủ động tắt.
  const muted = await prisma.notificationPreference.findMany({
    where: { userId: { in: candidates }, type, enabled: false },
    select: { userId: true },
  });
  const mutedIds = new Set(muted.map((m) => m.userId));
  const recipients = candidates.filter((id) => !mutedIds.has(id));
  if (recipients.length === 0) return;

  await prisma.notification.createMany({
    data: recipients.map((userId) => ({ userId, type, title, body, href })),
  });
  if (!env.pushEnabled) return;

  const tokens = await prisma.pushToken.findMany({ where: { userId: { in: recipients } }, select: { token: true } });
  const messages: ExpoPushMessage[] = tokens
    .filter((t) => Expo.isExpoPushToken(t.token))
    .map((t) => ({
      to: t.token,
      title,
      body,
      sound: "default",
      // Expo mặc định normal trên Android; Doze có thể giữ tin lại khi app đã đóng.
      priority: "high",
      channelId: ANDROID_CHANNEL_ID,
      data: href ? { href } : {},
    }));

  const staleTokens: string[] = [];
  for (const chunk of expo.chunkPushNotifications(messages)) {
    // Mỗi lô tự bắt lỗi: một lô hỏng mạng không được chặn các lô sau.
    try {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      tickets.forEach((ticket, index) => {
        if (ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered") {
          staleTokens.push(chunk[index].to as string);
        }
      });
    } catch (err) {
      console.error("[notifications] gửi push thất bại", type, err);
    }
  }

  // Máy đã gỡ app hoặc thu hồi quyền — xoá để lần sau khỏi gửi vào chỗ chết.
  if (staleTokens.length > 0) {
    await prisma.pushToken.deleteMany({ where: { token: { in: staleTokens } } });
  }
}

/**
 * Gửi thông báo sau khi thao tác chính đã ghi DB xong. KHÔNG await ở nơi gọi: gửi push mất vài trăm
 * mili-giây, không bắt người đang bấm nút phải chờ, và lỗi gửi thông báo không bao giờ được làm hỏng
 * thao tác chính. Express 5 không bắt promise không được await, nên `.catch` ở đây là bắt buộc — thiếu
 * nó thì một lỗi mạng tới Expo có thể làm sập cả tiến trình Node.
 *
 * Luôn gọi SAU khi commit transaction, không bao giờ gọi bên trong callback `tx`.
 */
export function notifyInBackground(input: NotifyInput): void {
  void notify(input).catch((err) => console.error("[notifications] notify thất bại", input.type, err));
}

// --- Nội dung từng loại. Gom ở đây để các route chỉ còn một dòng gọi. ---

const moneyFormat = new Intl.NumberFormat("vi-VN");

function truncate(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

interface OrderRef {
  id: string;
  code: string;
  createdById: string | null;
}

export const orderNotifications = {
  created(order: OrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "ORDER_CREATED",
      recipientIds: orderApproverIds,
      actorId: actor.id,
      title: "Đơn hàng mới cần xử lý",
      body: `${actor.name} vừa tạo đơn ${order.code}.`,
      href: `/orders/${order.id}`,
    });
  },

  /** Chỉ gọi ở lần ĐẦU đơn được tick "Đã xử lý" — bỏ tích rồi tick lại không báo nữa. */
  completed(order: OrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "ORDER_COMPLETED",
      recipientIds: [order.createdById],
      actorId: actor.id,
      title: "Đơn hàng đã được xử lý",
      body: `Đơn ${order.code} đã được đánh dấu là đã xử lý.`,
      href: `/orders/${order.id}`,
    });
  },

  /** Quán tự huỷ đơn của mình → báo người duyệt; người khác huỷ → báo quán đặt đơn. */
  cancelled(order: OrderRef, actor: AuthUser) {
    const cancelledByOther = Boolean(order.createdById) && order.createdById !== actor.id;
    notifyInBackground({
      type: "ORDER_CANCELLED",
      recipientIds: cancelledByOther ? [order.createdById] : orderApproverIds,
      actorId: actor.id,
      title: "Đơn hàng đã bị huỷ",
      body: `${actor.name} đã huỷ đơn ${order.code}.`,
      href: `/orders/${order.id}`,
    });
  },
};

/**
 * Một order bánh có HAI phía: quán đặt (`shopUserId`) và tiệm bánh nhận (`supplier.bakeryUserId`), cộng
 * người vận chuyển khi tiệm bánh chọn cần vận chuyển. Mỗi bước báo cho phía CÒN LẠI. Không báo cho
 * `createdById`: admin đặt hộ quán là chuyện thường, mà người cần biết tiệm bánh đã trả lời là quán.
 */
interface BakeryOrderRef {
  id: string;
  code: string;
  shopUserId: string;
  shopUser: { name: string };
  supplier: { name: string; bakeryUserId: string | null };
  deliveryOn: Date;
}

const bakeryOrderHref = (order: BakeryOrderRef) => `/bakery-orders/${order.id}`;

/** Ngày giao lưu ở cột DATE (00:00 UTC) nên đọc theo UTC, không theo giờ máy. */
function formatDeliveryOn(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

export const bakeryOrderNotifications = {
  created(order: BakeryOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "BAKERY_ORDER_CREATED",
      recipientIds: [order.supplier.bakeryUserId],
      actorId: actor.id,
      title: "Order bánh mới",
      body: `${order.shopUser.name} đặt order ${order.code}, giao ngày ${formatDeliveryOn(order.deliveryOn)}.`,
      href: bakeryOrderHref(order),
    });
  },

  /** Đơn cần vận chuyển thì báo thêm người vận chuyển đi lấy hàng — tách lời gọi để tiêu đề nói đúng việc của họ. */
  confirmed(
    order: BakeryOrderRef & { needsDelivery: boolean; items: { orderedQty: unknown; confirmedQty: unknown }[] },
    actor: AuthUser,
  ) {
    // Quán phải biết ngay tiệm bánh làm không đúng số đặt, không đợi tới lúc nhận hàng mới thấy.
    const diffCount = order.items.filter((it) => Number(it.confirmedQty) !== Number(it.orderedQty)).length;
    const diffNote = diffCount > 0 ? ` (có ${diffCount} bánh khác số đặt)` : "";
    notifyInBackground({
      type: "BAKERY_ORDER_RESPONDED",
      recipientIds: [order.shopUserId],
      actorId: actor.id,
      title: "Order bánh đã được xác nhận",
      body: order.needsDelivery
        ? `${order.supplier.name} đã xác nhận order ${order.code}${diffNote}, chờ người vận chuyển lấy hàng.`
        : `${order.supplier.name} đã xác nhận order ${order.code}${diffNote}. Quán nhận hàng trực tiếp, nhớ xác nhận SL nhận.`,
      href: bakeryOrderHref(order),
    });
    if (order.needsDelivery) {
      notifyInBackground({
        type: "BAKERY_ORDER_DELIVERY",
        recipientIds: bakeryShipperIds,
        actorId: actor.id,
        title: "Order bánh cần vận chuyển",
        body: `Lấy order ${order.code} ở ${order.supplier.name} giao cho ${order.shopUser.name}, ngày ${formatDeliveryOn(order.deliveryOn)}.`,
        href: bakeryOrderHref(order),
      });
    }
  },

  rejected(order: BakeryOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "BAKERY_ORDER_RESPONDED",
      recipientIds: [order.shopUserId],
      actorId: actor.id,
      title: "Order bánh bị từ chối",
      body: `${order.supplier.name} đã từ chối order ${order.code}.`,
      href: bakeryOrderHref(order),
    });
  },

  pickedUp(order: BakeryOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "BAKERY_ORDER_DELIVERY",
      recipientIds: [order.shopUserId],
      actorId: actor.id,
      title: "Order bánh đang được giao",
      body: `${actor.name} đã lấy order ${order.code} ở ${order.supplier.name}. Nhận hàng xong nhớ xác nhận SL nhận.`,
      href: bakeryOrderHref(order),
    });
  },

  received(order: BakeryOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "BAKERY_ORDER_FINISHED",
      recipientIds: [order.supplier.bakeryUserId],
      actorId: actor.id,
      title: "Quán đã nhận order bánh",
      body: `${order.shopUser.name} đã nhận order ${order.code}.`,
      href: bakeryOrderHref(order),
    });
  },

  /** Chỉ huỷ được khi tiệm bánh chưa xác nhận, nên chỉ cần báo tiệm bánh — người vận chuyển chưa được gọi. */
  cancelled(order: BakeryOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "BAKERY_ORDER_FINISHED",
      recipientIds: [order.supplier.bakeryUserId],
      actorId: actor.id,
      title: "Order bánh đã bị huỷ",
      body: `${order.shopUser.name} đã huỷ order ${order.code}.`,
      href: bakeryOrderHref(order),
    });
  },
};

/**
 * Order nội bộ cũng có HAI phía: quán mua (`buyerUserId`) và quán bán (`sellerUserId`). Mỗi bước báo cho
 * phía CÒN LẠI; không báo `createdById` vì admin đặt hộ là chuyện thường — y như Order bánh.
 */
interface InternalOrderRef {
  id: string;
  code: string;
  buyerUserId: string;
  sellerUserId: string;
  buyerUser: { name: string };
  sellerUser: { name: string };
  deliveryOn: Date;
}

const internalOrderHref = (order: InternalOrderRef) => `/internal-orders/${order.id}`;

export const internalOrderNotifications = {
  created(order: InternalOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "INTERNAL_ORDER_CREATED",
      recipientIds: [order.sellerUserId],
      actorId: actor.id,
      title: "Order nội bộ mới",
      body: `${order.buyerUser.name} đặt order ${order.code}, giao ngày ${formatDeliveryOn(order.deliveryOn)}.`,
      href: internalOrderHref(order),
    });
  },

  confirmed(order: InternalOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "INTERNAL_ORDER_RESPONDED",
      recipientIds: [order.buyerUserId],
      actorId: actor.id,
      title: "Order nội bộ đã được xác nhận",
      body: `${order.sellerUser.name} đã xác nhận order ${order.code}. Nhận hàng xong nhớ xác nhận SL nhận.`,
      href: internalOrderHref(order),
    });
  },

  rejected(order: InternalOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "INTERNAL_ORDER_RESPONDED",
      recipientIds: [order.buyerUserId],
      actorId: actor.id,
      title: "Order nội bộ bị từ chối",
      body: `${order.sellerUser.name} đã từ chối order ${order.code}.`,
      href: internalOrderHref(order),
    });
  },

  received(order: InternalOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "INTERNAL_ORDER_FINISHED",
      recipientIds: [order.sellerUserId],
      actorId: actor.id,
      title: "Quán đã nhận order nội bộ",
      body: `${order.buyerUser.name} đã nhận order ${order.code}.`,
      href: internalOrderHref(order),
    });
  },

  /** Chỉ huỷ được khi quán bán chưa xác nhận. */
  cancelled(order: InternalOrderRef, actor: AuthUser) {
    notifyInBackground({
      type: "INTERNAL_ORDER_FINISHED",
      recipientIds: [order.sellerUserId],
      actorId: actor.id,
      title: "Order nội bộ đã bị huỷ",
      body: `${order.buyerUser.name} đã huỷ order ${order.code}.`,
      href: internalOrderHref(order),
    });
  },
};

/**
 * Phiếu điều chuyển: quán GỬI lập → quán NHẬN xác nhận SL. Mỗi bước báo cho phía còn lại; không báo
 * `createdById` vì admin lập hộ là chuyện thường — y như order nội bộ.
 */
interface MaterialTransferRef {
  id: string;
  code: string;
  fromUserId: string;
  toUserId: string;
  fromUser: { name: string };
  toUser: { name: string };
}

const materialTransferHref = (t: MaterialTransferRef) => `/material-transfers/${t.id}`;

export const materialTransferNotifications = {
  created(transfer: MaterialTransferRef, actor: AuthUser) {
    notifyInBackground({
      type: "MATERIAL_TRANSFER_CREATED",
      recipientIds: [transfer.toUserId],
      actorId: actor.id,
      title: "Phiếu điều chuyển cần xác nhận",
      body: `${transfer.fromUser.name} chuyển hàng sang quán bạn (phiếu ${transfer.code}). Nhận hàng xong nhớ xác nhận SL nhận.`,
      href: materialTransferHref(transfer),
    });
  },

  /** `mismatchCount` = số dòng SL nhận khác SL gửi. */
  received(transfer: MaterialTransferRef, mismatchCount: number, actor: AuthUser) {
    notifyInBackground({
      type: "MATERIAL_TRANSFER_RECEIVED",
      recipientIds: [transfer.fromUserId],
      actorId: actor.id,
      title: "Phiếu điều chuyển đã được nhận",
      body:
        `${transfer.toUser.name} đã xác nhận phiếu ${transfer.code}` +
        (mismatchCount > 0 ? ` — ${mismatchCount} dòng nhận lệch so với số gửi.` : ", nhận đủ số gửi."),
      href: materialTransferHref(transfer),
    });
  },
};

interface ProposalRef {
  id: string;
  code: string;
  createdById: string | null;
  approverId: string | null;
  purpose: string;
  totalAmount: unknown;
  spentAmount?: unknown;
  rejectReason?: string | null;
}

const proposalHref = (proposal: ProposalRef) => `/expense-proposals/${proposal.id}`;

export const expenseProposalNotifications = {
  created(proposal: ProposalRef, actor: AuthUser) {
    notifyInBackground({
      type: "EXPENSE_PROPOSAL_CREATED",
      recipientIds: [proposal.approverId],
      actorId: actor.id,
      title: "Phiếu đề xuất chi cần duyệt",
      body: `${actor.name} đề xuất chi ${moneyFormat.format(Number(proposal.totalAmount))}đ — ${truncate(proposal.purpose)}`,
      href: proposalHref(proposal),
    });
  },

  decided(proposal: ProposalRef, actor: AuthUser, outcome: "APPROVED" | "REJECTED") {
    notifyInBackground({
      type: "EXPENSE_PROPOSAL_DECIDED",
      recipientIds: [proposal.createdById],
      actorId: actor.id,
      title: outcome === "APPROVED" ? "Phiếu đề xuất chi đã được duyệt" : "Phiếu đề xuất chi bị từ chối",
      body:
        outcome === "APPROVED"
          ? `Phiếu ${proposal.code} đã được ${actor.name} duyệt.`
          : `Phiếu ${proposal.code} bị từ chối: ${truncate(proposal.rejectReason ?? "không ghi lý do")}`,
      href: proposalHref(proposal),
    });
  },

  /** Mỗi lần tạm ứng (kể cả tạm ứng thêm) báo đúng số tiền của lần đó. */
  advanced(proposal: ProposalRef, actor: AuthUser, amount: number) {
    notifyInBackground({
      type: "EXPENSE_PROPOSAL_PAID",
      recipientIds: [proposal.createdById],
      actorId: actor.id,
      title: "Phiếu đề xuất chi được tạm ứng",
      body: `Phiếu ${proposal.code} được tạm ứng ${moneyFormat.format(amount)}đ.`,
      href: proposalHref(proposal),
    });
  },

  completed(proposal: ProposalRef, actor: AuthUser) {
    notifyInBackground({
      type: "EXPENSE_PROPOSAL_PAID",
      recipientIds: [proposal.createdById],
      actorId: actor.id,
      title: "Phiếu đề xuất chi đã hoàn thành",
      body: `Phiếu ${proposal.code} đã hoàn thành, thực chi ${moneyFormat.format(Number(proposal.spentAmount ?? 0))}đ.`,
      href: proposalHref(proposal),
    });
  },
};

// --- Phục vụ các route của chính module thông báo ---

export async function listPreferences(viewer: NotificationViewer) {
  const saved = await prisma.notificationPreference.findMany({ where: { userId: viewer.user.id } });
  const enabledByType = new Map(saved.map((p) => [p.type, p.enabled]));

  return (Object.keys(NOTIFICATION_CATALOG) as NotificationType[])
    .filter((type) => NOTIFICATION_CATALOG[type].appliesTo(viewer))
    .map((type) => {
      const { group, label, description } = NOTIFICATION_CATALOG[type];
      return { type, group, label, description, enabled: enabledByType.get(type) ?? true };
    });
}

export function isNotificationType(value: string): value is NotificationType {
  return value in NotificationType;
}
