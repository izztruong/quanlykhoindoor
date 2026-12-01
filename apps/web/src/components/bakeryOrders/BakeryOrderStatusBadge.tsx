import { Badge } from "@/components/ui/Badge";
import { labels } from "@/lib/format";
import type { BakeryOrderStatus } from "@/types";

const TONE: Record<BakeryOrderStatus, "gray" | "green" | "yellow" | "blue"> = {
  ORDERED: "yellow",
  CONFIRMED: "blue",
  IN_TRANSIT: "blue",
  COMPLETED: "green",
  CANCELLED: "gray",
};

/**
 * Đơn KHÔNG vận chuyển cũng nằm ở CONFIRMED nhưng là đang chờ quán nhận, không phải chờ VC lấy — nhãn
 * chung của trạng thái sẽ nói sai việc đang chờ ai. Truyền `needsDelivery` để chọn đúng nhãn.
 */
export function BakeryOrderStatusBadge({ status, needsDelivery = true }: { status: BakeryOrderStatus; needsDelivery?: boolean }) {
  const label = status === "CONFIRMED" && !needsDelivery ? "Chờ quán nhận" : labels.bakeryOrderStatus(status);
  return <Badge tone={TONE[status]}>{label}</Badge>;
}
