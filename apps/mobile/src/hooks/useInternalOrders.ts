import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/apiClient";
import type { AffectedCostCheck, InternalOrder } from "@/types";

/** Chép từ apps/web/src/hooks/useInternalOrders.ts — đổi một bên phải đổi bên kia. Danh sách đi qua useInfiniteList. */
export interface InternalOrderCreateInput {
  buyerUserId?: string;
  sellerUserId: string;
  /** "YYYY-MM-DD" */
  deliveryOn: string;
  note?: string;
  items: { productId: string; orderedQty: number; note?: string }[];
}

/** Số lượng của một bước — phải đủ mọi dòng của đơn, server từ chối nếu thiếu hoặc thừa. */
export type InternalOrderStepItems = { productId: string; quantity: number }[];

export interface InternalOrderOptions {
  sellers: { sellerUserId: string; name: string; products: { id: string; code: string; name: string; unit?: { name: string } | null }[] }[];
}

type WithAffected = InternalOrder & { affectedCostChecks: AffectedCostCheck[] };

export function useInternalOrder(id: string) {
  return useQuery({
    queryKey: ["internal-orders", id],
    queryFn: () => api.get<InternalOrder>(`/internal-orders/${id}`),
    enabled: Boolean(id),
  });
}

/** Quán bán và hàng đặt được — không kèm giá (giá chốt ở bước quán bán xác nhận). */
export function useInternalOrderOptions(buyerUserId?: string, enabled = true) {
  return useQuery({
    queryKey: ["internal-orders", "options", buyerUserId ?? "self"],
    queryFn: () => api.get<InternalOrderOptions>("/internal-orders/options", { buyerUserId }),
    enabled,
  });
}

export function useCreateInternalOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: InternalOrderCreateInput) => api.post<InternalOrder>("/internal-orders", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["internal-orders"] }),
  });
}

/**
 * Mọi bước của luồng (xác nhận, từ chối, huỷ, nhận, admin sửa) đi chung một hook: cùng trả về đơn mới,
 * cùng phải nạp lại danh sách. Bước nhận và sửa còn đổi phiếu nhập kho — nạp lại cả phiếu nhập và Trang chủ.
 */
export function useInternalOrderAction(id: string) {
  const queryClient = useQueryClient();
  const onSuccess = (order: InternalOrder) => {
    queryClient.setQueryData(["internal-orders", id], order);
    queryClient.invalidateQueries({ queryKey: ["internal-orders"] });
    if (order.status === "COMPLETED") {
      queryClient.invalidateQueries({ queryKey: ["stock-imports"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  };
  return {
    confirm: useMutation({
      mutationFn: (items: InternalOrderStepItems) => api.post<InternalOrder>(`/internal-orders/${id}/confirm`, { items }),
      onSuccess,
    }),
    reject: useMutation({ mutationFn: () => api.post<InternalOrder>(`/internal-orders/${id}/reject`), onSuccess }),
    cancel: useMutation({ mutationFn: () => api.post<InternalOrder>(`/internal-orders/${id}/cancel`), onSuccess }),
    receive: useMutation({
      mutationFn: (data: { items: InternalOrderStepItems; receivedAt?: string }) =>
        api.post<WithAffected>(`/internal-orders/${id}/receive`, data),
      onSuccess,
    }),
    editReceived: useMutation({
      mutationFn: (data: { items: InternalOrderStepItems; receivedAt: string }) =>
        api.put<WithAffected>(`/internal-orders/${id}/received`, data),
      onSuccess,
    }),
  };
}
