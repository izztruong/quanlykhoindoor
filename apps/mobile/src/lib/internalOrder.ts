import type { BadgeTone } from "@/components/ui/Badge";
import type { InternalOrderStatus } from "@/types";

/** Nhãn và màu trạng thái order nội bộ — giữ đúng bản web (lib/format.ts + InternalOrderStatusBadge). */
export const INTERNAL_ORDER_STATUS_LABEL: Record<InternalOrderStatus, string> = {
  ORDERED: "Chờ quán bán xác nhận",
  CONFIRMED: "Chờ quán mua nhận",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
};

export const INTERNAL_ORDER_STATUS_TONE: Record<InternalOrderStatus, BadgeTone> = {
  ORDERED: "yellow",
  CONFIRMED: "blue",
  COMPLETED: "green",
  CANCELLED: "gray",
};

export const INTERNAL_ORDER_STATUS_OPTIONS = (Object.keys(INTERNAL_ORDER_STATUS_LABEL) as InternalOrderStatus[]).map((value) => ({
  value,
  label: INTERNAL_ORDER_STATUS_LABEL[value],
}));
