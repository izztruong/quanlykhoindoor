import { z } from "zod";

export const materialTransferCreateSchema = z
  .object({
    fromUserId: z.string().min(1),
    toUserId: z.string().min(1),
    transferAt: z.coerce.date().default(() => new Date()),
    note: z.string().optional(),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          wholeQuantity: z.coerce.number().nonnegative().optional(),
          looseQuantity: z.coerce.number().nonnegative().optional(),
          supplierId: z.string().min(1).optional(),
          costPrice: z.coerce.number().nonnegative().optional(),
          note: z.string().optional(),
        }),
      )
      .default([]),
    // Chỉ món nhóm THANH_PHAM — route chốt, vì schema không biết nhóm của món.
    finishedItems: z
      .array(
        z.object({
          finishedGoodItemId: z.string().min(1),
          quantity: z.coerce.number().nonnegative(),
          note: z.string().optional(),
        }),
      )
      .default([]),
  })
  .refine((data) => data.items.length > 0 || data.finishedItems.length > 0, {
    message: "Cần ít nhất 1 dòng nguyên liệu hoặc đồ thành phẩm",
    path: ["items"],
  })
  .refine((data) => data.fromUserId !== data.toUserId, {
    message: "Quán gửi và quán nhận phải khác nhau",
    path: ["toUserId"],
  })
  .refine((data) => data.items.every((it) => it.wholeQuantity != null || it.looseQuantity != null), {
    message: "Mỗi dòng cần ít nhất 1 trong 2 số lượng (chẵn/lẻ)",
    path: ["items"],
  });

/**
 * Nhập nhiều phiếu điều chuyển từ một file Excel. Mỗi phần tử dùng ĐÚNG `materialTransferCreateSchema`
 * nên hai `.refine` ở trên tự áp cho từng phiếu: quán gửi ≠ quán nhận, và mỗi dòng phải có ít nhất một
 * trong hai số lượng.
 *
 * Trần 200 phiếu — cùng mức với phiếu nhập kho; file lớn hơn thì chia ra chứ đừng để transaction chạm
 * timeout của Neon.
 */
export const materialTransferBulkSchema = z.object({
  items: z.array(materialTransferCreateSchema).min(1, "File không có phiếu nào").max(200, "Một lần nhập tối đa 200 phiếu"),
  /** Người dùng đã xem danh sách phiếu trùng ở bước xem trước và vẫn muốn ghi. */
  confirmDuplicates: z.boolean().optional().default(false),
});

/**
 * Quán nhận xác nhận SL thực nhận — và admin sửa lại số đó sau khi phiếu đã xong. Theo ID DÒNG (khác
 * PUT phiếu, vốn tạo lại dòng): phải có đủ MỌI dòng của phiếu, thiếu/thừa là 400, để không có dòng nào
 * "chưa nhận" nằm trong một phiếu đã hoàn thành. Để trống cả hai SL = nhận 0.
 */
export const materialTransferReceiveSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        receivedWholeQuantity: z.coerce.number().nonnegative().nullable().optional(),
        receivedLooseQuantity: z.coerce.number().nonnegative().nullable().optional(),
      }),
    )
    .default([]),
  finishedItems: z
    .array(z.object({ id: z.string().min(1), receivedQuantity: z.coerce.number().nonnegative() }))
    .default([]),
});

export type MaterialTransferReceiveInput = z.infer<typeof materialTransferReceiveSchema>;
