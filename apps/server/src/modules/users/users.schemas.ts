import { z } from "zod";

// `isHouseholdBusiness` cố ý KHÔNG có `.default()`: app mobile bản cũ không gửi trường này, mà có
// default thì mỗi lần nó lưu tài khoản là cờ Hộ kinh doanh bị reset về false. Thiếu = giữ nguyên.
export const userCreateSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự"),
  name: z.string().min(1),
  roleId: z.string().min(1, "Chưa chọn vai trò"),
  isHouseholdBusiness: z.boolean().optional(),
});

export const userUpdateSchema = z.object({
  name: z.string().min(1),
  roleId: z.string().min(1, "Chưa chọn vai trò"),
  // Bỏ trống = giữ mật khẩu cũ.
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").optional().or(z.literal("")),
  isHouseholdBusiness: z.boolean().optional(),
});
