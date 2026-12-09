import { prisma } from "../../config/db";
import type { AuthUser } from "../../middleware/auth";
import { findCostChecksUsingPeriodRecord } from "../../utils/costCheckImpact";
import { HttpError } from "../../utils/httpError";
import { subtractTareWeight } from "../../utils/tareWeight";
import type { MaterialTransferReceiveInput } from "./materialTransfers.schemas";

export const NOT_FOUND_MESSAGE = "Không tìm thấy phiếu điều chuyển";

export const listInclude = {
  _count: { select: { items: true, finishedItems: true } },
  fromUser: { select: { id: true, name: true } },
  toUser: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  receivedBy: { select: { id: true, name: true } },
};

export const detailInclude = {
  ...listInclude,
  items: { include: { product: { include: { unit: true, recipeUnit: true } }, supplier: true } },
  finishedItems: { include: { finishedGoodItem: { include: { unit: true } } } },
};

/** So hai SL theo độ chính xác của cột `Decimal(18,3)`; null và 0 coi là như nhau (đều là "không có"). */
function sameQty(a: unknown, b: unknown): boolean {
  return Math.round(Number(a ?? 0) * 1000) === Math.round(Number(b ?? 0) * 1000);
}

/**
 * Ghi SL nhận cho mọi dòng của phiếu.
 *
 * - `receive`: quán nhận xác nhận phiếu CHỜ → phiếu thành COMPLETED. Người gọi là quán nhận, hoặc phạm vi
 *   ALL (lập hộ). Gửi 10 nhận 8 thì Check Cost CẢ HAI quán tính 8 — 2 thiếu thành chênh lệch của quán gửi.
 * - `edit`: phạm vi ALL sửa SL nhận của phiếu ĐÃ XONG (phiếu xong bị khoá với quán).
 *
 * SL lẻ trừ vỏ y luật `subtractTareWeightOnChanged`: form nạp sẵn số TỊNH (số gửi khi nhận, số nhận cũ
 * khi sửa), nên chỉ dòng có SL lẻ KHÁC số nạp sẵn mới là số vừa cân lại cả vỏ. Trừ cả phiếu là dòng
 * nhận đủ bị teo đi một tare.
 */
export async function saveReceived(
  id: string,
  data: MaterialTransferReceiveInput,
  user: AuthUser | undefined,
  mode: "receive" | "edit",
) {
  const existing = await prisma.materialTransfer.findUnique({
    where: { id },
    include: {
      items: {
        select: {
          id: true,
          productId: true,
          wholeQuantity: true,
          looseQuantity: true,
          receivedWholeQuantity: true,
          receivedLooseQuantity: true,
        },
      },
      finishedItems: { select: { id: true, quantity: true, receivedQuantity: true } },
    },
  });
  if (!existing) throw new HttpError(404, NOT_FOUND_MESSAGE);

  const isAll = user?.scope === "ALL";
  if (!isAll && existing.fromUserId !== user?.id && existing.toUserId !== user?.id) {
    throw new HttpError(404, NOT_FOUND_MESSAGE);
  }

  if (mode === "receive") {
    if (existing.status !== "PENDING") throw new HttpError(409, "Phiếu đã được xác nhận nhận hàng rồi");
    if (!isAll && existing.toUserId !== user?.id) {
      throw new HttpError(403, "Chỉ quán nhận mới xác nhận được phiếu điều chuyển này");
    }
  } else {
    if (!isAll) throw new HttpError(403, "Phiếu đã hoàn thành — chỉ admin/kế toán sửa được số nhận");
    if (existing.status !== "COMPLETED") throw new HttpError(409, "Phiếu chưa được quán nhận xác nhận");
  }

  // Đủ và đúng từng dòng của phiếu — thiếu một dòng là phiếu "xong" mà có dòng không ai nhận.
  const itemIds = new Set(existing.items.map((it) => it.id));
  const fgIds = new Set(existing.finishedItems.map((it) => it.id));
  const payloadItemIds = new Set(data.items.map((it) => it.id));
  const payloadFgIds = new Set(data.finishedItems.map((it) => it.id));
  const sameSet = (a: Set<string>, b: Set<string>, n: number) => a.size === b.size && b.size === n && [...b].every((x) => a.has(x));
  if (!sameSet(itemIds, payloadItemIds, data.items.length) || !sameSet(fgIds, payloadFgIds, data.finishedItems.length)) {
    throw new HttpError(400, "Danh sách dòng không khớp với phiếu — tải lại trang rồi nhập lại số nhận");
  }

  const existingById = new Map(existing.items.map((it) => [it.id, it]));
  const changedLoose = data.items.filter((it) => {
    if (it.receivedLooseQuantity == null) return false;
    const prev = existingById.get(it.id)!;
    const baseline = mode === "receive" ? prev.looseQuantity : prev.receivedLooseQuantity;
    return !sameQty(it.receivedLooseQuantity, baseline);
  });
  const tared = await subtractTareWeight(
    changedLoose.map((it) => ({ id: it.id, productId: existingById.get(it.id)!.productId, looseQuantity: it.receivedLooseQuantity! })),
  );
  const taredLooseById = new Map(tared.map((it) => [it.id, it.looseQuantity]));

  const lines = data.items.map((it) => ({
    id: it.id,
    receivedWholeQuantity: it.receivedWholeQuantity ?? null,
    receivedLooseQuantity: taredLooseById.get(it.id) ?? it.receivedLooseQuantity ?? null,
  }));

  await prisma.$transaction(
    async (tx) => {
      if (mode === "receive") {
        // Chốt trạng thái ngay trong UPDATE: hai người bấm cùng lúc thì người sau nhận 409, không ghi đè.
        const { count } = await tx.materialTransfer.updateMany({
          where: { id, status: "PENDING" },
          data: { status: "COMPLETED", receivedAt: new Date(), receivedById: user?.id ?? null },
        });
        if (count === 0) throw new HttpError(409, "Phiếu đã được xác nhận nhận hàng rồi");
      }
      for (const line of lines) {
        await tx.materialTransferItem.update({
          where: { id: line.id },
          data: { receivedWholeQuantity: line.receivedWholeQuantity, receivedLooseQuantity: line.receivedLooseQuantity },
        });
      }
      for (const line of data.finishedItems) {
        await tx.materialTransferFinishedItem.update({
          where: { id: line.id },
          data: { receivedQuantity: line.receivedQuantity },
        });
      }
    },
    { timeout: 20000 },
  );

  const item = await prisma.materialTransfer.findUniqueOrThrow({ where: { id }, include: detailInclude });

  const mismatchCount =
    item.items.filter((it) => !sameQty(it.wholeQuantity, it.receivedWholeQuantity) || !sameQty(it.looseQuantity, it.receivedLooseQuantity))
      .length + item.finishedItems.filter((it) => !sameQty(it.quantity, it.receivedQuantity)).length;

  // Phiếu vừa vào (hoặc đổi số trong) Check Cost của CẢ HAI quán, mốc là `transferAt`.
  const affectedCostChecks = await findCostChecksUsingPeriodRecord([existing.fromUserId, existing.toUserId], existing.transferAt);

  return { item, mismatchCount, affectedCostChecks };
}
