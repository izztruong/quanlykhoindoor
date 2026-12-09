import type { Prisma } from "../generated/prisma/client";
import { can, type AuthUser } from "../middleware/auth";

/**
 * GIÁ NHẬP (`StockImportItem.costPrice`/`costAmount`, `ProductSupplierPrice.importPrice`) chỉ dành cho người có
 * quyền "Giá theo Nhà cung cấp" (`SUPPLIER_PRICES.VIEW`). Ẩn ở giao diện không phải lớp bảo vệ, nên mọi
 * endpoint trả giá nhập phải tự xoá trường đó khi người gọi không có quyền — thêm endpoint mới trả giá nhập
 * mà quên gọi `hideImportPrices` là hở.
 *
 * Cố ý KHÔNG áp ở Invoice processing và Order bánh (người dùng đã chốt), và tool MCP đứng ngoài hệ vai trò.
 */
export function canSeeImportPrices(user: AuthUser | undefined): boolean {
  return can(user, "SUPPLIER_PRICES", "VIEW");
}

/** Bản sao phiếu nhập với giá/tiền vốn từng dòng = null. Giữ nguyên mọi trường khác (kể cả giá xuất). */
export function hideImportPrices<T extends { items: { costPrice: unknown; costAmount: unknown }[] }>(row: T) {
  return { ...row, items: row.items.map((it) => ({ ...it, costPrice: null, costAmount: null })) };
}

type ImportLine = { productId: string; costPrice?: number };

/**
 * Điền giá cho dòng phiếu nhập KHÔNG mang giá: lấy giá nhập của NCC trên đầu phiếu cho hàng đó, NCC chưa
 * khai giá thì 0. Dòng đã có giá giữ nguyên. Một query cho cả lô — mỗi phần tử tự mang `supplierId` để
 * bulk-import (mỗi phiếu một NCC) dùng chung.
 *
 * Người KHÔNG có quyền xem giá thì route xoá `costPrice` của họ TRƯỚC khi gọi (họ chỉ nhập số lượng), nên
 * mọi dòng của họ đi qua đây.
 */
export async function resolveImportCostPrices<T extends ImportLine & { supplierId: string }>(
  db: Pick<Prisma.TransactionClient, "productSupplierPrice">,
  lines: T[],
): Promise<(T & { costPrice: number })[]> {
  const missing = lines.filter((it) => it.costPrice === undefined);
  const prices = missing.length
    ? await db.productSupplierPrice.findMany({
        where: {
          supplierId: { in: [...new Set(missing.map((it) => it.supplierId))] },
          productId: { in: [...new Set(missing.map((it) => it.productId))] },
        },
        select: { supplierId: true, productId: true, importPrice: true },
      })
    : [];
  const byPair = new Map(prices.map((p) => [`${p.supplierId}|${p.productId}`, Number(p.importPrice)]));
  return lines.map((it) => ({
    ...it,
    costPrice: it.costPrice !== undefined ? it.costPrice : (byPair.get(`${it.supplierId}|${it.productId}`) ?? 0),
  }));
}

/**
 * Sửa phiếu bởi người KHÔNG thấy giá: PUT tạo lại dòng, mà họ không gửi được giá cũ vì không nhìn thấy nó.
 * Dòng của họ vì vậy GIỮ giá của dòng cũ cùng hàng (mỗi dòng cũ dùng một lần — một hàng có thể nằm ở nhiều
 * dòng), dòng mới thêm để trống cho `resolveImportCostPrices` tra theo NCC. Không làm vậy thì mỗi lần quán
 * sửa số lượng là giá admin gõ tay bị thay bằng giá bảng NCC.
 */
export function keepPreviousCostPrices<T extends ImportLine>(lines: T[], previous: { productId: string; costPrice: unknown }[]): T[] {
  const pool = new Map<string, number[]>();
  for (const it of previous) {
    const list = pool.get(it.productId) ?? [];
    list.push(Number(it.costPrice));
    pool.set(it.productId, list);
  }
  return lines.map((it) => {
    const list = pool.get(it.productId);
    const kept = list?.shift();
    return { ...it, costPrice: kept };
  });
}

/** Người không có quyền: bỏ giá client gửi (họ không thấy giá, chỉ khai số lượng). */
export function dropCostPrices<T extends ImportLine>(lines: T[]): T[] {
  return lines.map((it) => ({ ...it, costPrice: undefined }));
}
