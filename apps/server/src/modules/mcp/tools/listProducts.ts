import { z } from "zod";
import { prisma } from "../../../config/db";
import type { Prisma, ProductType } from "../../../generated/prisma/client";
import { productShopWhere } from "../../../utils/shopMenu";
import { defineTool, MAX_ROWS, num, shopIdParam } from "../shared";

/** Nhãn loại hàng — chép từ lib/format.ts của web; claude.ai đọc nhãn dễ hơn mã enum. */
const TYPE_LABEL: Record<ProductType, string> = {
  NVL: "Nguyên vật liệu",
  NVL_TIEU_HAO: "Nguyên vật liệu tiêu hao",
  COC_TAKE: "Cốc & ống hút",
  BANH: "Bánh",
  DO_AN_VAT: "Đồ ăn vặt",
  DUNG_CU: "Dụng cụ",
  KHAC: "Khác",
};

const PRODUCT_TYPES = Object.keys(TYPE_LABEL) as [ProductType, ...ProductType[]];

/**
 * Cả bảng hàng hoá (danh mục). Không dùng `capRows`: bảng này có thể vượt `MAX_ROWS` mà người dùng cần ĐỦ, nên
 * chia trang bằng `offset` + `nextOffset` thay vì cắt và bảo "thu hẹp bộ lọc" — danh mục không có khoảng ngày để thu.
 */
export const listProducts = defineTool({
  name: "list_products",
  title: "Danh mục hàng hoá",
  description:
    "Bảng hàng hoá (danh mục) — mặc định trả CẢ hàng đang dùng lẫn ngừng dùng, sắp theo mã. " +
    `Mỗi lần tối đa ${MAX_ROWS} dòng: nếu nextOffset khác null thì gọi lại với offset = nextOffset để lấy tiếp tới khi đủ total. ` +
    "Mỗi dòng: code, name, unit (đơn vị chính), group (nhóm hàng), type (loại hàng — Nguyên vật liệu, Nguyên vật liệu tiêu hao, " +
    "Cốc & ống hút, Bánh, Đồ ăn vặt, Dụng cụ, Khác; NVL tiêu hao/Dụng cụ/Khác không vào chi phí Check Cost), " +
    "costPrice (giá vốn danh mục theo đơn vị chính, đồng — cũng là giá xuất gợi ý ở phiếu nhập kho; KHÔNG phải giá nhập NCC), " +
    "vatPercent (phần trăm, null = chưa khai), active (false = ngừng dùng), recipeUnit + recipeUnitsPerBaseUnit " +
    "(1 đơn vị chính = bấy nhiêu đơn vị công thức, vd gam; null = công thức dùng thẳng đơn vị chính), " +
    "tareWeight (khối lượng vỏ theo đơn vị công thức, tự trừ khi kiểm kê), note, " +
    "shops (tên các quán được gán; mảng RỖNG = mọi quán đều dùng).",
  input: {
    shopId: shopIdParam.describe(
      "Chỉ hàng quán này dùng được — id lấy từ tool list_shops (gồm cả hàng chưa gán quán nào). Bỏ trống = mọi hàng.",
    ),
    type: z.enum(PRODUCT_TYPES).optional().describe("Lọc theo loại hàng (mã enum). Bỏ trống = mọi loại."),
    activeOnly: z.boolean().optional().describe("true = chỉ hàng đang dùng. Bỏ trống/false = cả hàng ngừng dùng."),
    search: z.string().trim().optional().describe("Tìm trong mã hoặc tên (không phân biệt hoa thường, phải đúng dấu)."),
    offset: z.number().int().min(0).optional().describe("Bỏ qua bấy nhiêu dòng đầu — lấy từ nextOffset của lần gọi trước. Mặc định 0."),
  },
  run: async ({ shopId, type, activeOnly, search, offset = 0 }) => {
    const where: Prisma.ProductWhereInput = {
      AND: [
        productShopWhere(shopId),
        type ? { type } : {},
        activeOnly ? { active: true } : {},
        search
          ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }] }
          : {},
      ],
    };
    const [total, products] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        // Thêm `id` làm khoá phụ để thứ tự ổn định giữa các trang.
        orderBy: [{ code: "asc" }, { id: "asc" }],
        skip: offset,
        take: MAX_ROWS,
        include: {
          unit: { select: { name: true } },
          recipeUnit: { select: { name: true } },
          productGroup: { select: { name: true } },
          shops: { select: { shopUser: { select: { name: true } } } },
        },
      }),
    ]);
    const rows = products.map((p) => ({
      code: p.code,
      name: p.name,
      unit: p.unit.name,
      group: p.productGroup.name,
      type: TYPE_LABEL[p.type],
      costPrice: num(p.costPrice),
      vatPercent: num(p.vatPercent),
      active: p.active,
      recipeUnit: p.recipeUnit?.name ?? null,
      recipeUnitsPerBaseUnit: num(p.recipeUnitsPerBaseUnit),
      tareWeight: num(p.tareWeight),
      note: p.note,
      shops: p.shops.map((s) => s.shopUser.name).sort(),
    }));
    const next = offset + rows.length;
    return { total, offset, rowCount: rows.length, nextOffset: next < total ? next : null, rows };
  },
});
