/**
 * Ô lọc chọn NHIỀU quán/kho gửi một tham số nối bằng dấu phẩy: `?shopId=a,b,c`. Một id vẫn hợp lệ
 * như trước, nên app chưa cập nhật (chỉ gửi một id) không hỏng.
 */
export function parseIdList(raw: unknown): string[] | undefined {
  if (typeof raw !== "string") return undefined;
  const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
  return ids.length > 0 ? ids : undefined;
}

/** Điều kiện Prisma cho một cột id: bỏ trống = không lọc, một id = so bằng, nhiều id = `in`. */
export function idFilter(ids: string[] | undefined): string | { in: string[] } | undefined {
  if (!ids || ids.length === 0) return undefined;
  return ids.length === 1 ? ids[0] : { in: ids };
}
