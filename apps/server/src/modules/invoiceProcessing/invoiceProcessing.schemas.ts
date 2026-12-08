import { z } from "zod";

const money = z.coerce.number().finite().min(0, "Số tiền không được âm");
const vatPercent = z.coerce.number().finite().min(0, "VAT không được âm").max(100, "VAT tối đa 100%");

export const invoiceProcessingCreateSchema = z
  .object({
    // Client gửi mốc đầu ngày "Từ" và cuối ngày "Đến" theo giờ máy (VN), đã đổi sang ISO.
    from: z.coerce.date(),
    to: z.coerce.date(),
  })
  .refine((data) => data.from <= data.to, { message: "Ngày bắt đầu phải trước ngày kết thúc", path: ["to"] });

export const invoiceProcessingUpdateSchema = z.object({
  // Chỉ sửa được số trên dòng NCC đã chụp lúc lập phiếu — không thêm/bớt dòng.
  supplierLines: z.array(
    z.object({
      id: z.string().min(1),
      amount: money,
      vatPercent: vatPercent.nullable(),
      // NCC có được chọn vào bảng không. Thiếu = giữ nguyên.
      included: z.boolean().optional(),
    }),
  ),
  // Thay toàn bộ bảng "Tổng HDKH đã xuất".
  shopLines: z.array(
    z.object({
      shopUserId: z.string().min(1),
      issuedAmount: money,
    }),
  ),
  customerInvoiceTotal: money.nullable(),
  hkdVatPercent: vatPercent.nullable(),
});

export type InvoiceProcessingUpdateInput = z.infer<typeof invoiceProcessingUpdateSchema>;
