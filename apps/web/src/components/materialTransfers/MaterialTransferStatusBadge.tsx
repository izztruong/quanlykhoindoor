import { Badge } from "@/components/ui/Badge";
import { labels } from "@/lib/format";
import type { MaterialTransferStatus } from "@/types";

const TONE: Record<MaterialTransferStatus, "green" | "yellow"> = {
  PENDING: "yellow",
  COMPLETED: "green",
};

export function MaterialTransferStatusBadge({ status }: { status: MaterialTransferStatus }) {
  return <Badge tone={TONE[status]}>{labels.materialTransferStatus(status)}</Badge>;
}
