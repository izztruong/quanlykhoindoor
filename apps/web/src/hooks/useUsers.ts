import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

export interface ManagedUser {
  id: string;
  email: string;
  name: string;
  /** Quán là hộ kinh doanh — dùng ở trang Invoice processing. */
  isHouseholdBusiness: boolean;
  createdAt: string;
  role: { id: string; name: string; isSystem: boolean };
}

export interface UserOption {
  id: string;
  name: string;
  email: string;
}

export interface CreateUserInput {
  email: string;
  password: string;
  name: string;
  roleId: string;
  isHouseholdBusiness?: boolean;
}

export interface UpdateUserInput {
  name: string;
  roleId: string;
  /** Bỏ trống = giữ mật khẩu cũ. */
  password?: string;
  isHouseholdBusiness?: boolean;
}

/** Danh sách tài khoản đầy đủ cho trang quản trị — cần USERS.VIEW. */
export function useUsers(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => api.get<{ items: ManagedUser[] }>("/users").then((r) => r.items),
    enabled: options?.enabled ?? true,
  });
}

/**
 * "shop" = tài khoản quán, **gồm cả tiệm bánh** vì tiệm bánh cũng bật `isShop` · "other" = không
 * phải quán (vd người duyệt) · "all" = tất cả · "bakery" = chỉ tiệm bánh · "shopOnly" = quán thật,
 * **bỏ tiệm bánh ra** — dùng cho ô "quán mua" ở trang Bánh bán ra.
 */
export type UserOptionScope = "shop" | "other" | "all" | "bakery" | "shopOnly";

/**
 * Chỉ id, tên, email — cho ô chọn/lọc tài khoản ở các trang nghiệp vụ — mọi tài khoản đăng nhập đều
 * gọi được. Mặc định chỉ tài khoản thuộc vai trò "là quán" (Role.isShop). `permission` ("RESOURCE.ACTION")
 * lọc thêm theo việc tài khoản làm được, vd ô chọn người duyệt phiếu đề xuất chi.
 */
export function useUserOptions(options?: { enabled?: boolean; scope?: UserOptionScope; permission?: string }) {
  const scope = options?.scope ?? "shop";
  const permission = options?.permission;
  return useQuery({
    queryKey: ["users", "options", { scope, permission }],
    queryFn: () => api.get<{ items: UserOption[] }>("/users/options", { scope, permission }).then((r) => r.items),
    enabled: options?.enabled ?? true,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateUserInput) => api.post<ManagedUser>("/users", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: UpdateUserInput & { id: string }) => api.put<ManagedUser>(`/users/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/users/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });
}
