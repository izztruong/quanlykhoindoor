import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { CompressedImage } from "@/lib/imageCompress";
import type { AffectedCostCheck, PagedResult, StockImport, StockImportImage } from "@/types";

const KEY = "stock-imports";

export interface StockImportItemInput {
  productId: string;
  quantity: number;
  /** GIÁ XUẤT. Không gửi = server lấy giá hàng hoá. */
  exportPrice?: number;
  /**
   * GIÁ NHẬP gõ tay — server chỉ nhận ở SỬA phiếu, từ người có quyền "Giá theo NCC" (chỗ khác bị bỏ qua).
   * Không gửi = server tự tính (giá NCC, không có thì bằng giá xuất; sửa phiếu thì giữ giá cũ của dòng không đổi).
   */
  importPrice?: number;
  /** Phần trăm (8 = 8%). Không gửi = server lấy VAT danh mục; `null` = cố ý không VAT. */
  vatPercent?: number | null;
  note?: string;
}

/**
 * Không có `status` (server luôn ghi COMPLETED) và không có `customerId`. `supplierId` bắt buộc —
 * mỗi phiếu là một chuyến giao từ một NCC, xem stockTransaction.schemas.ts.
 */
export interface StockImportInput {
  type: string;
  /** ISO. Phải có GIỜ — đây là mốc kỳ Check Cost dùng. */
  transactionAt: string;
  form: string;
  note?: string;
  warehouseId: string;
  supplierId: string;
  items: StockImportItemInput[];
}

/** Mọi đường ghi đều trả về danh sách phiếu Check Cost cần tạo lại. */
type WithAffected<T> = T & { affectedCostChecks: AffectedCostCheck[] };

/** Danh sách kèm tổng cột "Tổng tiền vốn" của CẢ bộ lọc (server cộng), không phải của trang đang xem. */
export type StockImportListResult = PagedResult<StockImport> & {
  /** null khi người xem không có quyền "Giá theo NCC". */
  sumCostAmount?: number | null;
  sumCostAmountVat?: number | null;
  sumExportAmount?: number;
};

export function useStockImports(
  filter: { warehouseId?: string; supplierId?: string; type?: string; from?: string; to?: string; page?: number; pageSize?: number } = {},
) {
  return useQuery({
    queryKey: [KEY, filter],
    queryFn: () => api.get<StockImportListResult>("/stock-imports", { ...filter, pageSize: filter.pageSize ?? 20 }),
  });
}

export function useStockImport(id: string) {
  return useQuery({
    queryKey: [KEY, id],
    queryFn: () => api.get<StockImport>(`/stock-imports/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateStockImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: StockImportInput) => api.post<WithAffected<StockImport>>("/stock-imports", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      // Số liệu Check Cost và Trang chủ đọc từ phiếu nhập.
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

/** Một phiếu trùng (kho, NCC, thời gian) đã có trong hệ thống — server trả về ở bước cảnh báo. */
export interface StockImportDuplicate {
  code: string;
  warehouseCode: string;
  supplierName: string | null;
  transactionAt: string;
}

export interface StockImportBulkResult {
  created: number;
  codes: string[];
  affectedCostChecks: AffectedCostCheck[];
  /** Có phần tử **và** `created === 0` nghĩa là chưa ghi gì, đang chờ người dùng xác nhận. */
  duplicates: StockImportDuplicate[];
}

/**
 * Nhập nhiều phiếu từ một file Excel. Lần gửi đầu để `confirmDuplicates` false: nếu có phiếu trùng
 * thì server trả `created: 0` kèm danh sách, chưa ghi gì — gửi lại với `true` mới ghi.
 */
export function useBulkImportStockImports() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ items, confirmDuplicates }: { items: StockImportInput[]; confirmDuplicates: boolean }) =>
      api.post<StockImportBulkResult>("/stock-imports/bulk-import", { items, confirmDuplicates }),
    onSuccess: (result) => {
      // Lần trả về chỉ để cảnh báo trùng thì chưa có gì đổi, khỏi nạp lại danh sách.
      if (result.created === 0) return;
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateStockImport(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: StockImportInput) => api.put<WithAffected<StockImport>>(`/stock-imports/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteStockImport() {
  const queryClient = useQueryClient();
  return useMutation({
    // Route này trả 200 + affectedCostChecks chứ không 204 — xem stockImports.routes.ts.
    mutationFn: (id: string) => api.delete<{ affectedCostChecks: AffectedCostCheck[] }>(`/stock-imports/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

/** URL ảnh là URL ký có hạn 1 giờ — chỉ tải khi mở phần chứng từ của phiếu. */
export function useStockImportImages(id: string, enabled = true) {
  return useQuery({
    queryKey: [KEY, id, "images"],
    queryFn: () => api.get<StockImportImage[]>(`/stock-imports/${id}/images`),
    enabled: Boolean(id) && enabled,
  });
}

export function useUploadStockImportImages(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (images: CompressedImage[]) =>
      api.post<{ created: number }>(`/stock-imports/${id}/images`, {
        images: images.map(({ contentType, dataBase64 }) => ({ contentType, dataBase64 })),
      }),
    // Invalidate [KEY, id] kéo theo cả danh sách ảnh (cùng tiền tố) lẫn imageCount trong chi tiết.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY, id] }),
  });
}

export function useDeleteStockImportImage(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (imageId: string) => api.delete<void>(`/stock-imports/${id}/images/${imageId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY, id] }),
  });
}

/** Một phiếu tra được theo mã — cho màn đính ảnh hàng loạt. */
export interface StockImportByCode {
  id: string;
  code: string;
  imageCount: number;
}

/**
 * Tra phiếu theo danh sách mã. Mã không tồn tại HOẶC ngoài phạm vi đều không có trong kết quả — client
 * báo "không tìm thấy" cho cả hai, đúng luật phạm vi của repo.
 */
export function useLookupStockImportsByCodes() {
  return useMutation({
    mutationFn: (codes: string[]) => api.post<StockImportByCode[]>("/stock-imports/by-codes", { codes }),
  });
}
