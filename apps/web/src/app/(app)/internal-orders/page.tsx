"use client";

import { InternalOrderStatusBadge } from "@/components/internalOrders/InternalOrderStatusBadge";
import { DataTable } from "@/components/data-table/DataTable";
import { Pagination } from "@/components/data-table/Pagination";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useInternalOrderList } from "@/hooks/useInternalOrders";
import { parsePage, parsePageSize, useListUrlState } from "@/hooks/useListUrlState";
import { useUserOptions } from "@/hooks/useUsers";
import { clampDateRange } from "@/lib/dateRange";
import { INTERNAL_ORDER_STATUS_OPTIONS, formatDateOnly, formatDateTime } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import type { InternalOrder } from "@/types";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

export default function InternalOrdersPage() {
  const { canOpen, scopeAll } = useCan();
  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: scopeAll });

  // Bộ lọc ĐÃ áp + trang nằm trên URL (hooks/useListUrlState) để mở chi tiết rồi quay lại vẫn giữ;
  // ô nháp `filter` chỉ là state tạm, khởi tạo từ chính bộ lọc trên URL.
  const { values: listState, update } = useListUrlState({
    status: "",
    buyerUserId: "",
    sellerUserId: "",
    from: "",
    to: "",
    page: "1",
    pageSize: "20",
  });
  const { page: pageParam, pageSize: pageSizeParam, ...appliedFilter } = listState;
  const page = parsePage(pageParam);
  const pageSize = parsePageSize(pageSizeParam);
  const [filter, setFilter] = useState(appliedFilter);

  // Lọc nhiều trạng thái, lưu trên URL dạng "ORDERED,CONFIRMED". Không tick ô nào = mọi trạng thái.
  const selectedStatuses = filter.status.split(",").filter(Boolean);
  const toggleStatus = (status: string) =>
    setFilter((f) => {
      const current = f.status.split(",").filter(Boolean);
      const next = current.includes(status) ? current.filter((s) => s !== status) : [...current, status];
      const ordered = INTERNAL_ORDER_STATUS_OPTIONS.map((o) => o.value).filter((v) => next.includes(v));
      return { ...f, status: ordered.join(",") };
    });

  const { data, isLoading } = useInternalOrderList({
    status: appliedFilter.status || undefined,
    buyerUserId: appliedFilter.buyerUserId || undefined,
    sellerUserId: appliedFilter.sellerUserId || undefined,
    from: appliedFilter.from || undefined,
    to: appliedFilter.to || undefined,
    page,
    pageSize,
  });

  const columns = useMemo<ColumnDef<InternalOrder>[]>(
    () => [
      { header: "Mã đơn", accessorKey: "code" },
      { header: "Ngày lập", accessorFn: (row) => formatDateTime(row.createdAt), id: "createdAt" },
      { header: "Ngày giao", accessorFn: (row) => formatDateOnly(row.deliveryOn), id: "deliveryOn" },
      { header: "Quán mua", accessorFn: (row) => row.buyerUser?.name ?? "-", id: "buyerUser" },
      { header: "Quán bán", accessorFn: (row) => row.sellerUser?.name ?? "-", id: "sellerUser" },
      { header: "Số loại hàng", accessorFn: (row) => row._count?.items ?? 0, id: "itemCount" },
      {
        header: "Trạng thái",
        id: "status",
        cell: ({ row }) => <InternalOrderStatusBadge status={row.original.status} />,
      },
      {
        header: "Thao tác",
        id: "actions",
        cell: ({ row }) => (
          <Link href={`/internal-orders/${row.original.id}`} className="text-sm text-indigo-600 hover:underline">
            Xem chi tiết
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Order nội bộ</h1>
          <p className="text-sm text-slate-500">
            Quán mua đặt → quán bán xác nhận (chốt giá) → quán mua nhận. Nhận xong thì phiếu nhập kho tự sinh cho quán mua, và
            Check Cost của quán bán tự cộng doanh thu.
          </p>
        </div>
        {canOpen("/internal-orders/new") && (
          <Link href="/internal-orders/new">
            <Button>
              <Plus size={16} />
              Đặt hàng
            </Button>
          </Link>
        )}
      </div>

      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <div className="flex w-full flex-col gap-1">
            <label className="text-xs font-medium text-slate-500">Trạng thái (không tick ô nào = tất cả)</label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1">
              {INTERNAL_ORDER_STATUS_OPTIONS.map((opt) => (
                <label key={opt.value} className="flex items-center gap-1.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={selectedStatuses.includes(opt.value)}
                    onChange={() => toggleStatus(opt.value)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>
          {scopeAll && (
            <>
              <div className="w-52">
                <label className="mb-1 block text-xs font-medium text-slate-500">Quán mua</label>
                <Select value={filter.buyerUserId} onChange={(e) => setFilter((f) => ({ ...f, buyerUserId: e.target.value }))}>
                  <option value="">Tất cả</option>
                  {shops.map((shop) => (
                    <option key={shop.id} value={shop.id}>
                      {shop.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-52">
                <label className="mb-1 block text-xs font-medium text-slate-500">Quán bán</label>
                <Select value={filter.sellerUserId} onChange={(e) => setFilter((f) => ({ ...f, sellerUserId: e.target.value }))}>
                  <option value="">Tất cả</option>
                  {shops.map((shop) => (
                    <option key={shop.id} value={shop.id}>
                      {shop.name}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}
          <div className="w-44">
            <label className="mb-1 block text-xs font-medium text-slate-500">Lập từ ngày</label>
            <Input
              type="date"
              value={filter.from}
              onChange={(e) => setFilter((f) => ({ ...f, ...clampDateRange(e.target.value, f.to ?? "", "from") }))}
            />
          </div>
          <div className="w-44">
            <label className="mb-1 block text-xs font-medium text-slate-500">Đến ngày</label>
            <Input
              type="date"
              value={filter.to}
              onChange={(e) => setFilter((f) => ({ ...f, ...clampDateRange(f.from ?? "", e.target.value, "to") }))}
            />
          </div>
          <Button variant="secondary" onClick={() => update({ ...filter, page: "1" })}>
            Lọc
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Danh sách order nội bộ</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <DataTable columns={columns} data={data?.items ?? []} isLoading={isLoading} />
          <Pagination
            page={page}
            pageSize={pageSize}
            total={data?.total ?? 0}
            onPageChange={(p) => update({ page: String(p) })}
            onPageSizeChange={(size) => update({ pageSize: String(size), page: "1" })}
          />
        </CardBody>
      </Card>
    </div>
  );
}
