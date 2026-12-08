"use client";

import { DataTable } from "@/components/data-table/DataTable";
import { Pagination } from "@/components/data-table/Pagination";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { parsePage, parsePageSize, useListUrlState } from "@/hooks/useListUrlState";
import { useCreateInvoiceProcessing, useDeleteInvoiceProcessing, useInvoiceProcessingList } from "@/hooks/useInvoiceProcessings";
import { ApiError } from "@/lib/api-client";
import { todayForDateInput } from "@/lib/dateRange";
import { formatDateTime } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import type { InvoiceProcessingSummary } from "@/types";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, FilePlus2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

/** Ngày đầu tháng hiện tại, cho ô "Từ ngày". */
function firstDayOfMonth(): string {
  return `${todayForDateInput().slice(0, 7)}-01`;
}

/** "dd/MM/yyyy" theo giờ máy — mốc lưu là đầu/cuối ngày theo giờ VN nên không lệch ngày. */
function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Quyền truy cập trang chặn tập trung ở app/(app)/layout.tsx theo nav-config (INVOICE_PROCESSING.VIEW).
export default function InvoiceProcessingListPage() {
  const router = useRouter();
  const { can } = useCan();
  const { values, update } = useListUrlState({ page: "1", pageSize: "20" });
  const page = parsePage(values.page);
  const pageSize = Math.min(parsePageSize(values.pageSize), 20);
  const { data, isLoading } = useInvoiceProcessingList({ page, pageSize });
  const createMutation = useCreateInvoiceProcessing();
  const deleteMutation = useDeleteInvoiceProcessing();

  const [from, setFrom] = useState(firstDayOfMonth);
  const [to, setTo] = useState(todayForDateInput);
  const [error, setError] = useState<string | null>(null);

  const canAdd = can("INVOICE_PROCESSING", "ADD");
  const canDelete = can("INVOICE_PROCESSING", "DELETE");

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!from || !to) return setError("Chọn đủ Từ ngày và Đến ngày.");
    if (from > to) return setError("Từ ngày phải trước hoặc bằng Đến ngày.");
    // Đầu ngày "Từ" và cuối ngày "Đến" theo giờ máy (VN) — phiếu nhập có cả giờ (transactionAt).
    const fromIso = new Date(`${from}T00:00:00`).toISOString();
    const toIso = new Date(`${to}T23:59:59.999`).toISOString();
    createMutation.mutate(
      { from: fromIso, to: toIso },
      {
        onSuccess: (created) => router.push(`/admin/invoice-processing/${created.id}`),
        onError: (err) => setError(err instanceof ApiError ? err.message : "Tạo phiếu thất bại"),
      },
    );
  }

  const columns = useMemo<ColumnDef<InvoiceProcessingSummary>[]>(
    () => [
      { header: "Mã phiếu", accessorKey: "code" },
      { header: "Từ ngày", accessorFn: (row) => formatDay(row.fromAt), id: "fromAt" },
      { header: "Đến ngày", accessorFn: (row) => formatDay(row.toAt), id: "toAt" },
      { header: "Người lập", accessorFn: (row) => row.createdBy?.name ?? "-", id: "createdBy" },
      { header: "Ngày lập", accessorFn: (row) => formatDateTime(row.createdAt), id: "createdAt" },
      {
        header: "Thao tác",
        id: "actions",
        cell: ({ row }) => (
          <span className="flex items-center justify-center gap-1">
            <Link
              href={`/admin/invoice-processing/${row.original.id}`}
              title="Xem phiếu"
              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Eye size={14} />
            </Link>
            {canDelete && (
              <button
                type="button"
                title="Xoá phiếu"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (!confirm(`Xoá phiếu ${row.original.code}?`)) return;
                  // Thông báo thành công/lỗi do MutationCache chung hiện (lib/query-client.tsx).
                  deleteMutation.mutate(row.original.id);
                }}
                className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
              >
                <Trash2 size={14} />
              </button>
            )}
          </span>
        ),
      },
    ],
    [canDelete, deleteMutation],
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-800">Invoice processing</h1>
        <p className="text-sm text-slate-500">
          Tổng hợp tiền hàng NCC theo quán từ phiếu nhập kho trong kỳ, đối chiếu hoá đơn khách hàng của các quán hộ kinh doanh.
        </p>
      </div>

      {canAdd && (
        <Card>
          <CardHeader>
            <CardTitle>Tạo phiếu</CardTitle>
          </CardHeader>
          <CardBody>
            <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(2,minmax(0,12rem))_auto] sm:items-end">
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-600">Từ ngày</label>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-600">Đến ngày</label>
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
              </div>
              <Button type="submit" disabled={createMutation.isPending} className="sm:w-fit">
                <FilePlus2 size={16} />
                {createMutation.isPending ? "Đang tổng hợp…" : "Tạo phiếu"}
              </Button>
            </form>
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            <p className="mt-2 text-xs text-slate-400">
              Số tiền hàng được chụp từ phiếu nhập kho lúc tạo phiếu (bỏ phiếu tự sinh từ Order bánh). Sửa phiếu nhập về sau không làm
              đổi phiếu này.
            </p>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Danh sách phiếu</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <DataTable columns={columns} data={data?.items ?? []} isLoading={isLoading} />
          <Pagination
            page={page}
            pageSize={pageSize}
            total={data?.total ?? 0}
            pageSizeOptions={[20]}
            onPageChange={(p) => update({ page: String(p) })}
            onPageSizeChange={(size) => update({ pageSize: String(size), page: "1" })}
          />
        </CardBody>
      </Card>
    </div>
  );
}
