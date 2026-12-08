import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/apiClient";
import { type BakeryOrderWithItems, summarizeBakeryOrders } from "@/lib/bakeryOrder";
import type { AffectedCostCheck, BakeryOrder, PagedResult } from "@/types";

/** Chép từ apps/web/src/hooks/useBakeryOrders.ts — đổi một bên phải đổi bên kia. */
export interface BakeryOrderCreateInput {
  shopUserId?: string;
  supplierId: string;
  /** "YYYY-MM-DD" */
  deliveryOn: string;
  note?: string;
  items: { productId: string; orderedQty: number; note?: string }[];
}

/** Số lượng của một bước — phải đủ mọi dòng của đơn, server từ chối nếu thiếu hoặc thừa. */
export type BakeryOrderStepItems = { productId: string; quantity: number }[];

export interface BakeryOrderOptions {
  bakeries: { supplierId: string; name: string; products: { id: string; code: string; name: string; unit?: { name: string } | null }[] }[];
}

type WithAffected = BakeryOrder & { affectedCostChecks: AffectedCostCheck[] };

/** Bộ lọc của màn danh sách — đúng các tham số đang truyền cho useInfiniteList. */
export interface BakeryOrderSummaryFilter {
  /** Một hoặc nhiều trạng thái phân cách dấu phẩy: "ORDERED,CONFIRMED". */
  status?: string;
  shopUserId?: string;
  from?: string;
  to?: string;
}

/**
 * Tổng từng bánh của MỌI đơn khớp bộ lọc màn danh sách (không chỉ các trang đã cuộn tới) — lặp trang 500
 * tới hết. Key nằm dưới ["bakery-orders"] nên mọi bước xác nhận/huỷ/nhận đang invalidate sẵn cũng làm mới.
 */
export function useBakeryOrderSummary(filter: BakeryOrderSummaryFilter, enabled: boolean) {
  return useQuery({
    queryKey: ["bakery-orders", "summary", filter],
    enabled,
    queryFn: async () => {
      const pageSize = 500;
      const all: BakeryOrderWithItems[] = [];
      for (let page = 1; ; page++) {
        const res = await api.get<PagedResult<BakeryOrderWithItems>>("/bakery-orders", {
          ...filter,
          withItems: 1,
          page,
          pageSize,
        });
        all.push(...res.items);
        if (res.items.length < pageSize || all.length >= res.total) break;
      }
      return summarizeBakeryOrders(all, filter.status);
    },
  });
}

export function useBakeryOrder(id: string) {
  return useQuery({
    queryKey: ["bakery-orders", id],
    queryFn: () => api.get<BakeryOrder>(`/bakery-orders/${id}`),
    enabled: Boolean(id),
  });
}

/** Tiệm bánh và bánh quán đặt được — không kèm giá (bảng giá NCC là dữ liệu nhạy cảm). */
export function useBakeryOrderOptions(shopUserId?: string, enabled = true) {
  return useQuery({
    queryKey: ["bakery-orders", "options", shopUserId ?? "self"],
    queryFn: () => api.get<BakeryOrderOptions>("/bakery-orders/options", { shopUserId }),
    enabled,
  });
}

export function useCreateBakeryOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: BakeryOrderCreateInput) => api.post<BakeryOrder>("/bakery-orders", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["bakery-orders"] }),
  });
}

/**
 * Mọi bước của luồng đi chung một hook: cùng trả về đơn mới, cùng phải nạp lại danh sách. Bước nhận
 * và sửa còn đổi phiếu nhập kho — nạp lại cả danh sách phiếu nhập và Trang chủ.
 */
export function useBakeryOrderAction(id: string) {
  const queryClient = useQueryClient();
  const onSuccess = (order: BakeryOrder) => {
    queryClient.setQueryData(["bakery-orders", id], order);
    queryClient.invalidateQueries({ queryKey: ["bakery-orders"] });
    if (order.status === "COMPLETED") {
      queryClient.invalidateQueries({ queryKey: ["stock-imports"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    }
  };
  return {
    confirm: useMutation({
      // Xác nhận CẢ ĐƠN đúng SL đặt. App gửi kèm `items` = SL đặt (web thì không): OTA tới máy có thể
      // TRƯỚC khi server mới lên, mà server cũ bắt buộc `items` — gửi kèm thì server nào cũng nhận, kết quả như nhau.
      mutationFn: (data: { needsDelivery: boolean; items: BakeryOrderStepItems }) =>
        api.post<BakeryOrder>(`/bakery-orders/${id}/confirm`, data),
      onSuccess,
    }),
    reject: useMutation({ mutationFn: () => api.post<BakeryOrder>(`/bakery-orders/${id}/reject`), onSuccess }),
    cancel: useMutation({ mutationFn: () => api.post<BakeryOrder>(`/bakery-orders/${id}/cancel`), onSuccess }),
    pickUp: useMutation({
      mutationFn: (items: BakeryOrderStepItems) => api.post<BakeryOrder>(`/bakery-orders/${id}/pickup`, { items }),
      onSuccess,
    }),
    receive: useMutation({
      mutationFn: (data: { items: BakeryOrderStepItems; receivedAt?: string }) =>
        api.post<WithAffected>(`/bakery-orders/${id}/receive`, data),
      onSuccess,
    }),
    editReceived: useMutation({
      mutationFn: (data: { items: BakeryOrderStepItems; receivedAt: string }) =>
        api.put<WithAffected>(`/bakery-orders/${id}/received`, data),
      onSuccess,
    }),
  };
}
