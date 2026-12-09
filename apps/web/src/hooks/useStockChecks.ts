import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { AffectedCostCheck, PagedResult, StockCheck } from "@/types";

export interface StockCheckItemInput {
  productId: string;
  wholeQuantity?: number;
  looseQuantity?: number;
  wholePrice?: number;
  loosePrice?: number;
  note?: string;
}

export interface StockCheckFinishedItemInput {
  finishedGoodItemId: string;
  quantity: number;
  price?: number;
  note?: string;
}

export interface StockCheckCreateInput {
  checkedAt?: string;
  note?: string;
  items: StockCheckItemInput[];
  finishedItems: StockCheckFinishedItemInput[];
}

export function useStockChecks(
  filter: { from?: string; to?: string; createdById?: string; page?: number; pageSize?: number } = {},
) {
  return useQuery({
    queryKey: ["stock-checks", filter],
    queryFn: () => api.get<PagedResult<StockCheck>>("/stock-checks", { ...filter, pageSize: filter.pageSize ?? 20 }),
  });
}

export function useStockCheck(id: string) {
  return useQuery({
    queryKey: ["stock-checks", id],
    queryFn: () => api.get<StockCheck>(`/stock-checks/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateStockCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: StockCheckCreateInput) => api.post<StockCheck>("/stock-checks", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stock-checks"] }),
  });
}

export function useUpdateStockCheck(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: StockCheckCreateInput) => api.put<StockCheck & { affectedCostChecks: AffectedCostCheck[] }>(`/stock-checks/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stock-checks"] });
      queryClient.invalidateQueries({ queryKey: ["stock-checks", id] });
    },
  });
}

export function useDeleteStockCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ affectedCostChecks: AffectedCostCheck[] }>(`/stock-checks/${id}`),
    onSuccess: (_result, id) => {
      // Bỏ hẳn cache chi tiết trước khi làm mới danh sách: invalidate theo tiền tố sẽ refetch luôn phiếu vừa xoá → 404.
      queryClient.removeQueries({ queryKey: ["stock-checks", id] });
      queryClient.invalidateQueries({ queryKey: ["stock-checks"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
