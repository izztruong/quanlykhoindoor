import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { AffectedCostCheck, InternalOrder, InternalOrderPair, PagedResult } from "@/types";

export interface InternalOrderFilter {
  /** Một hoặc nhiều trạng thái phân cách dấu phẩy: "ORDERED,CONFIRMED". Rỗng = mọi trạng thái. */
  status?: string;
  buyerUserId?: string;
  sellerUserId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface InternalOrderCreateInput {
  buyerUserId?: string;
  sellerUserId: string;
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

export function useInternalOrderList(filter: InternalOrderFilter = {}) {
  return useQuery({
    queryKey: ["internal-orders", filter],
    queryFn: () => api.get<PagedResult<InternalOrder>>("/internal-orders", { ...filter, pageSize: filter.pageSize ?? 20 }),
  });
}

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
      // Không gửi `items` = xác nhận đúng SL đặt.
      mutationFn: (items?: InternalOrderStepItems) => api.post<InternalOrder>(`/internal-orders/${id}/confirm`, items ? { items } : {}),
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

export function useInternalOrderPairs(enabled = true) {
  return useQuery({
    queryKey: ["internal-order-pairs"],
    queryFn: () => api.get<InternalOrderPair[]>("/internal-order-pairs"),
    enabled,
  });
}

export function useCreateInternalOrderPair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { finishedGoodItemId: string; productId: string }) => api.post<InternalOrderPair>("/internal-order-pairs", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["internal-order-pairs"] });
      queryClient.invalidateQueries({ queryKey: ["internal-orders", "options"] });
    },
  });
}

export function useDeleteInternalOrderPair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/internal-order-pairs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["internal-order-pairs"] });
      queryClient.invalidateQueries({ queryKey: ["internal-orders", "options"] });
    },
  });
}
