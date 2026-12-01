import type { BadgeTone } from "@/components/ui/Badge";
import type { BakeryOrderStatus } from "@/types";

/** Nhãn và màu trạng thái đơn bánh — giữ đúng bản web (lib/format.ts + BakeryOrderStatusBadge). */
export const BAKERY_ORDER_STATUS_LABEL: Record<BakeryOrderStatus, string> = {
  ORDERED: "Chờ tiệm bánh xác nhận",
  CONFIRMED: "Chờ vận chuyển lấy",
  IN_TRANSIT: "Đang giao",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
};

/**
 * Nhãn theo cả đơn: đơn KHÔNG vận chuyển nằm ở CONFIRMED nhưng là đang chờ quán nhận, không phải chờ VC
 * lấy. Giữ đúng bản web (BakeryOrderStatusBadge).
 */
export function bakeryOrderStatusLabel(order: { status: BakeryOrderStatus; needsDelivery?: boolean }): string {
  if (order.status === "CONFIRMED" && order.needsDelivery === false) return "Chờ quán nhận";
  return BAKERY_ORDER_STATUS_LABEL[order.status];
}

export const BAKERY_ORDER_STATUS_TONE: Record<BakeryOrderStatus, BadgeTone> = {
  ORDERED: "yellow",
  CONFIRMED: "blue",
  IN_TRANSIT: "blue",
  COMPLETED: "green",
  CANCELLED: "gray",
};

export const BAKERY_ORDER_STATUS_OPTIONS = (Object.keys(BAKERY_ORDER_STATUS_LABEL) as BakeryOrderStatus[]).map((value) => ({
  value,
  label: BAKERY_ORDER_STATUS_LABEL[value],
}));

/** Số lượng gõ tay: nhận cả dấu phẩy thập phân. Rỗng = NaN để nơi gọi báo lỗi. */
export function parseQty(value: string): number {
  return value.trim() === "" ? NaN : Number(value.replace(",", "."));
}
