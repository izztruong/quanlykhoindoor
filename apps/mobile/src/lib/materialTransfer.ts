import type { BadgeTone } from "@/components/ui/Badge";
import type { MaterialTransferStatus } from "@/types";

/** Chép từ web (lib/format.ts → materialTransferStatus) — đổi bên này nhớ đổi bên kia. */
export const MATERIAL_TRANSFER_STATUS_LABEL: Record<MaterialTransferStatus, string> = {
  PENDING: "Chờ quán nhận",
  COMPLETED: "Hoàn thành",
};

export const MATERIAL_TRANSFER_STATUS_TONE: Record<MaterialTransferStatus, BadgeTone> = {
  PENDING: "yellow",
  COMPLETED: "green",
};

export const MATERIAL_TRANSFER_STATUS_OPTIONS = (Object.keys(MATERIAL_TRANSFER_STATUS_LABEL) as MaterialTransferStatus[]).map(
  (value) => ({ value, label: MATERIAL_TRANSFER_STATUS_LABEL[value] }),
);
