import { z } from "zod";

/** Ngày giao là chuỗi "YYYY-MM-DD" — cùng lý do như `bakeryOrders.schemas.ts`: ngày trần không bị trừ 7 tiếng. */
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phải có dạng YYYY-MM-DD");

const STATUSES = ["ORDERED", "CONFIRMED", "COMPLETED", "CANCELLED"] as const;

/** Mỗi hàng hoá một dòng — cột có `@@unique([internalOrderId, productId])`, chặn sớm để trả lỗi tiếng Việt. */
function uniqueProducts<T extends { productId: string }>(items: T[]) {
  return new Set(items.map((it) => it.productId)).size === items.length;
}

export const internalOrderCreateSchema = z.object({
  /** Bỏ trống = chính mình (quán tự đặt). Đặt hộ quán khác cần DATA.SCOPE_ALL. */
  buyerUserId: z.string().min(1).optional(),
  sellerUserId: z.string().min(1, "Chọn quán bán"),
  deliveryOn: dateOnly,
  note: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        orderedQty: z.coerce.number().positive("Số lượng đặt phải lớn hơn 0"),
        note: z.string().optional(),
      }),
    )
    .min(1, "Cần ít nhất 1 dòng hàng")
    .refine(uniqueProducts, "Mỗi hàng chỉ được một dòng"),
});

/**
 * Số lượng của MỘT bước (xác nhận / nhận). Phải gửi đủ mọi dòng của đơn, mỗi dòng một lần — server so
 * với danh sách dòng thật và từ chối nếu thiếu hoặc thừa, để không dòng nào lặng lẽ giữ cột rỗng.
 */
const stepItems = z
  .array(z.object({ productId: z.string().min(1), quantity: z.coerce.number().nonnegative("Số lượng không được âm") }))
  .min(1)
  .refine(uniqueProducts, "Mỗi hàng chỉ được một dòng");

/** Bên bán xác nhận CẢ ĐƠN. Không gửi `items` = xác nhận đúng số đặt. */
export const internalOrderConfirmSchema = z.object({ items: stepItems.optional() });

export const internalOrderReceiveSchema = z.object({
  items: stepItems,
  /** Có CẢ GIỜ — thành mốc kỳ Check Cost của CẢ HAI bên. Bỏ trống = lúc bấm. */
  receivedAt: z.coerce.date().optional(),
});

/** Admin sửa đơn ĐÃ HOÀN THÀNH: SL nhận và giờ nhận. */
export const internalOrderReceivedEditSchema = z.object({
  items: stepItems,
  receivedAt: z.coerce.date(),
});

/** Ô lọc để trống gửi "" — coi như không lọc. */
const blankAsUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

/** Lọc NHIỀU trạng thái: "ORDERED,CONFIRMED". Trả mảng (rỗng = không lọc). */
const statusList = z
  .string()
  .optional()
  .transform((v) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(z.enum(STATUSES, { error: "Trạng thái order nội bộ không hợp lệ" })));

export const internalOrderListQuerySchema = z.object({
  status: statusList,
  buyerUserId: blankAsUndefined(z.string()),
  sellerUserId: blankAsUndefined(z.string()),
  /** Lọc theo NGÀY LẬP đơn (`createdAt`, ngày giờ VN). */
  from: blankAsUndefined(dateOnly),
  to: blankAsUndefined(dateOnly),
});

export const internalOrderPairCreateSchema = z.object({
  finishedGoodItemId: z.string().min(1, "Chọn đồ thành phẩm bên bán"),
  productId: z.string().min(1, "Chọn hàng hoá bên mua nhận"),
});
