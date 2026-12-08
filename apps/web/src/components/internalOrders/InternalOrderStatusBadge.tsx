import { Badge } from "@/components/ui/Badge";
import { labels } from "@/lib/format";
import type { InternalOrderStatus } from "@/types";

const TONE: Record<InternalOrderStatus, "gray" | "green" | "yellow" | "blue"> = {
  ORDERED: "yellow",
  CONFIRMED: "blue",
  COMPLETED: "green",
  CANCELLED: "gray",
};

export function InternalOrderStatusBadge({ status }: { status: InternalOrderStatus }) {
  return <Badge tone={TONE[status]}>{labels.internalOrderStatus(status)}</Badge>;
}
