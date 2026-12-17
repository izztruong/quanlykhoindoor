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

type Db = Pick<Prisma.TransactionClient, "product" | "productSupplierPrice">;

/** Dòng phiếu đã lưu, dùng để giữ giá khi sửa. Nhận `unknown` vì Prisma trả Decimal. */
type SavedLine = { productId: string; exportPrice: unknown; costPrice: unknown };

/** Giá xuất gợi ý = giá vốn HIỆN TẠI của hàng hoá trong danh mục. */
async function catalogExportPrices(db: Pick<Db, "product">, productIds: string[]): Promise<Map<string, number>> {
  if (productIds.length === 0) return new Map();
  const products = await db.product.findMany({
    where: { id: { in: [...new Set(productIds)] } },
    select: { id: true, costPrice: true },
  });
  return new Map(products.map((p) => [p.id, Number(p.costPrice)]));
}

/**
 * Chốt hai giá cho dòng phiếu nhập kho (POST, PUT, bulk-import Excel ở `stockImports`):
 *  - GIÁ XUẤT: số người dùng gõ; để trống thì lấy giá vốn hàng hoá trong danh mục.
 *  - GIÁ NHẬP: giá nhập của NCC trên đầu phiếu cho hàng đó; NCC chưa khai giá thì BẰNG GIÁ XUẤT của dòng.
 *  - Ngoại lệ: dòng mang `importPrice` (chỉ PUT, chỉ người có quyền xem giá nhập — route lọc) thì lấy đúng số đó,
 *    ưu tiên trên cả giá giữ lại lẫn giá NCC.
 *
 * `previous` (chỉ PUT, và chỉ khi phiếu KHÔNG đổi NCC): PUT xoá rồi tạo lại dòng, nên dòng còn nguyên hàng và
 * giá xuất phải giữ giá nhập đã lưu — không thì sửa ghi chú phiếu tháng trước là tiền vốn nhảy theo giá NCC
 * tháng này. Mỗi dòng cũ dùng một lần, vì một hàng có thể nằm ở nhiều dòng. Giá nhập cũ bằng 0 nghĩa là "chưa
 * có giá" (luật trước đây) nên không giữ mà tính lại.
 *
 * Một query mỗi loại cho cả lô — mỗi dòng tự mang `supplierId` để bulk-import (mỗi phiếu một NCC) dùng chung.
 */
export async function resolveImportPrices<
  T extends { productId: string; supplierId: string; exportPrice?: number; importPrice?: number },
>(
  db: Db,
  lines: T[],
  previous: SavedLine[] = [],
): Promise<(T & { exportPrice: number; costPrice: number })[]> {
  const catalog = await catalogExportPrices(
    db,
    lines.filter((it) => it.exportPrice === undefined).map((it) => it.productId),
  );

  const keptCosts = new Map<string, number[]>();
  for (const it of previous) {
    const costPrice = Number(it.costPrice);
    if (!(costPrice > 0)) continue;
    const key = `${it.productId}|${Number(it.exportPrice)}`;
    keptCosts.set(key, [...(keptCosts.get(key) ?? []), costPrice]);
  }

  const withExport = lines.map((it) => {
    const exportPrice = it.exportPrice ?? catalog.get(it.productId) ?? 0;
    // Giá gõ tay thắng hết, và không tiêu dòng cũ nào — dòng cũ đó còn để dành cho dòng khác cùng hàng.
    const kept = it.importPrice ?? keptCosts.get(`${it.productId}|${exportPrice}`)?.shift();
    return { ...it, exportPrice, kept };
  });

  const toResolve = withExport.filter((it) => it.kept === undefined);
  const prices = toResolve.length
    ? await db.productSupplierPrice.findMany({
        where: {
          supplierId: { in: [...new Set(toResolve.map((it) => it.supplierId))] },
          productId: { in: [...new Set(toResolve.map((it) => it.productId))] },
        },
        select: { supplierId: true, productId: true, importPrice: true },
      })
    : [];
  const byPair = new Map(prices.map((p) => [`${p.supplierId}|${p.productId}`, Number(p.importPrice)]));

  return withExport.map(({ kept, ...it }) => ({
    ...(it as unknown as T & { exportPrice: number }),
    costPrice: kept ?? byPair.get(`${it.supplierId}|${it.productId}`) ?? it.exportPrice,
  }));
}

/**
 * Giá xuất cho dòng phiếu nhập TỰ SINH (order bánh, order nội bộ): không ai gõ nên lấy giá vốn danh mục. Giá nhập
 * của các phiếu này là giá đã chốt trên đơn, hàm này không đụng tới.
 *
 * Admin sửa SL nhận là xoá rồi tạo lại dòng, nên truyền `previous` để dòng cũ giữ giá xuất đã chốt.
 */
export async function withCatalogExportPrice<T extends { productId: string }>(
  db: Pick<Db, "product">,
  lines: T[],
  previous: { productId: string; exportPrice: unknown }[] = [],
): Promise<(T & { exportPrice: number })[]> {
  const saved = new Map(previous.map((it) => [it.productId, Number(it.exportPrice)]));
  const catalog = await catalogExportPrices(
    db,
    lines.filter((it) => !saved.has(it.productId)).map((it) => it.productId),
  );
  return lines.map((it) => ({ ...it, exportPrice: saved.get(it.productId) ?? catalog.get(it.productId) ?? 0 }));
}
