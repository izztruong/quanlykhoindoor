import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { InvoiceProcessingDetail, InvoiceProcessingSummary, PagedResult } from "@/types";

export interface InvoiceProcessingUpdateInput {
  supplierLines: { id: string; amount: number; vatPercent: number | null; included: boolean }[];
  shopLines: { shopUserId: string; issuedAmount: number }[];
  customerInvoiceTotal: number | null;
  hkdVatPercent: number | null;
}

export function useInvoiceProcessingList(filter: { page: number; pageSize: number }) {
  return useQuery({
    queryKey: ["invoice-processings", filter],
    queryFn: () => api.get<PagedResult<InvoiceProcessingSummary>>("/invoice-processings", filter),
  });
}

export function useInvoiceProcessing(id: string) {
  return useQuery({
    queryKey: ["invoice-processings", id],
    queryFn: () => api.get<InvoiceProcessingDetail>(`/invoice-processings/${id}`),
    enabled: Boolean(id),
  });
}

/** `from`/`to` là ISO của đầu ngày "Từ" và cuối ngày "Đến" theo giờ máy. */
export function useCreateInvoiceProcessing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { from: string; to: string }) => api.post<{ id: string }>("/invoice-processings", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice-processings"] }),
  });
}

export function useUpdateInvoiceProcessing(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: InvoiceProcessingUpdateInput) => api.put<InvoiceProcessingDetail>(`/invoice-processings/${id}`, input),
    onSuccess: (data) => {
      qc.setQueryData(["invoice-processings", id], data);
      qc.invalidateQueries({ queryKey: ["invoice-processings"], exact: false, refetchType: "none" });
    },
  });
}

export function useDeleteInvoiceProcessing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/invoice-processings/${id}`),
    meta: { successMessage: "Xoá thành công" },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice-processings"] }),
  });
}
