import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/apiClient";
import type { AffectedCostCheck, MaterialTransfer, PagedResult } from "@/types";

export type MaterialTransferListRow = Omit<MaterialTransfer, "items"> & { _count: { items: number } };

export interface MaterialTransferItemInput {
  productId: string;
  wholeQuantity?: number;
  looseQuantity?: number;
  supplierId?: string;
  costPrice?: number;
  note?: string;
}

export interface MaterialTransferCreateInput {
  fromUserId: string;
  toUserId: string;
  transferAt?: string;
  note?: string;
  items: MaterialTransferItemInput[];
  finishedItems?: MaterialTransferFinishedItemInput[];
}

export interface MaterialTransferFinishedItemInput {
  finishedGoodItemId: string;
  quantity: number;
  note?: string;
}

export function useMaterialTransferList(filter: { from?: string; to?: string; page?: number; pageSize?: number } = {}) {
  return useQuery({
    queryKey: ["material-transfers", filter],
    queryFn: () => api.get<PagedResult<MaterialTransferListRow>>("/material-transfers", { ...filter, pageSize: filter.pageSize ?? 20 }),
  });
}

export function useMaterialTransfer(id: string) {
  return useQuery({
    queryKey: ["material-transfers", id],
    queryFn: () => api.get<MaterialTransfer>(`/material-transfers/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateMaterialTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: MaterialTransferCreateInput) => api.post<MaterialTransfer>("/material-transfers", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["material-transfers"] }),
  });
}

export function useUpdateMaterialTransfer(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: MaterialTransferCreateInput) =>
      api.put<MaterialTransfer & { affectedCostChecks: AffectedCostCheck[] }>(`/material-transfers/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["material-transfers"] });
      queryClient.invalidateQueries({ queryKey: ["material-transfers", id] });
    },
  });
}

/** SL nhận của MỌI dòng, theo id dòng. Để trống cả hai SL = nhận 0. Chép từ web. */
export interface MaterialTransferReceiveInput {
  items: { id: string; receivedWholeQuantity?: number | null; receivedLooseQuantity?: number | null }[];
  finishedItems: { id: string; receivedQuantity: number }[];
}

/** Quán nhận xác nhận (`receive`, phiếu chờ → hoàn thành) hoặc admin sửa SL nhận phiếu đã xong (`edit`). */
export function useSaveMaterialTransferReceived(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mode, data }: { mode: "receive" | "edit"; data: MaterialTransferReceiveInput }) =>
      mode === "receive"
        ? api.post<MaterialTransfer & { affectedCostChecks: AffectedCostCheck[] }>(`/material-transfers/${id}/receive`, data)
        : api.put<MaterialTransfer & { affectedCostChecks: AffectedCostCheck[] }>(`/material-transfers/${id}/received`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["material-transfers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteMaterialTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ affectedCostChecks: AffectedCostCheck[] }>(`/material-transfers/${id}`),
    onSuccess: (_result, id) => {
      // Bỏ hẳn cache chi tiết trước khi làm mới danh sách: invalidate theo tiền tố sẽ refetch luôn phiếu vừa xoá → 404.
      queryClient.removeQueries({ queryKey: ["material-transfers", id] });
      queryClient.invalidateQueries({ queryKey: ["material-transfers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
