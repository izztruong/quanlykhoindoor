"use client";

import { BakeryOrderStatusBadge } from "@/components/bakeryOrders/BakeryOrderStatusBadge";
import { BakeryOrderSummaryExport } from "@/components/bakeryOrders/BakeryOrderSummaryExport";
import { DataTable } from "@/components/data-table/DataTable";
import { Pagination } from "@/components/data-table/Pagination";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useBakeryOrderList } from "@/hooks/useBakeryOrders";
import { useUserOptions } from "@/hooks/useUsers";
import { clampDateRange } from "@/lib/dateRange";
import { BAKERY_ORDER_STATUS_OPTIONS, formatDateOnly, formatDateTime } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import type { AuthUser, BakeryOrder } from "@/types";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import Link from "next/link";
import { parsePage, parsePageSize, useListUrlState } from "@/hooks/useListUrlState";
import { useMemo, useState } from "react";

/**
 * Mỗi vai trò mở danh sách ra là thấy ngay việc của mình: tiệm bánh thấy đơn chờ xác nhận, người vận
 * chuyển thấy đơn chờ lấy. Quán và admin thấy hết — đơn của quán ít, lọc sẵn lại làm khuất đơn mới đặt.
 */
function defaultStatus(user: AuthUser | null | undefined): string {
  if (!user || user.isSystem) return "";
  if (user.isBakery) return "ORDERED";
  if (!user.isShop && user.permissions.includes("BAKERY_ORDERS.PICKUP")) return "CONFIRMED";
  return "";
}

export default function BakeryOrdersPage() {
  const { user, canOpen, scopeAll } = useCan();
  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: scopeAll });

  // Trạng thái mặc định theo vai trò chỉ dùng khi URL không có `status`; bỏ hết ô tick sẽ ghi `status=`
  // nên quay lại vẫn là "Tất cả" chứ không bật về mặc định.
  const initial = { status: defaultStatus(user), shopUserId: "", from: "", to: "" };
  // Bộ lọc ĐÃ áp + trang nằm trên URL (hooks/useListUrlState) để mở chi tiết rồi quay lại vẫn giữ;
  // ô nháp `filter` chỉ là state tạm, khởi tạo từ chính bộ lọc trên URL.
  const { values: listState, update } = useListUrlState({ ...initial, page: "1", pageSize: "20" });
  const { page: pageParam, pageSize: pageSizeParam, ...appliedFilter } = listState;
  const page = parsePage(pageParam);
  const pageSize = parsePageSize(pageSizeParam);
  const setPage = (p: number) => update({ page: String(p) });
  const [filter, setFilter] = useState(appliedFilter);
  // Lọc nhiều trạng thái: URL chỉ giữ chuỗi nên lưu dạng "ORDERED,CONFIRMED" (link cũ một trạng thái vẫn mở
  // đúng). Không tick ô nào = mọi trạng thái. Giữ thứ tự theo danh sách trạng thái cho URL ổn định.
  const selectedStatuses = filter.status.split(",").filter(Boolean);
  const toggleStatus = (status: string) =>
    setFilter((f) => {
      const current = f.status.split(",").filter(Boolean);
      const next = current.includes(status) ? current.filter((s) => s !== status) : [...current, status];
      const ordered = BAKERY_ORDER_STATUS_OPTIONS.map((o) => o.value).filter((v) => next.includes(v));
      return { ...f, status: ordered.join(",") };
    });
  const { data, isLoading } = useBakeryOrderList({
    status: appliedFilter.status || undefined,
    shopUserId: appliedFilter.shopUserId || undefined,
    from: appliedFilter.from || undefined,
    to: appliedFilter.to || undefined,
    page,
    pageSize,
  });

  const columns = useMemo<ColumnDef<BakeryOrder>[]>(
    () => [
      { header: "Mã đơn", accessorKey: "code" },
      { header: "Ngày lập", accessorFn: (row) => formatDateTime(row.createdAt), id: "createdAt" },
      { header: "Ngày giao", accessorFn: (row) => formatDateOnly(row.deliveryOn), id: "deliveryOn" },
      { header: "Quán", accessorFn: (row) => row.shopUser?.name ?? "-", id: "shopUser" },
      { header: "Tiệm bánh", accessorFn: (row) => row.supplier?.name ?? "-", id: "supplier" },
      { header: "Số loại bánh", accessorFn: (row) => row._count?.items ?? 0, id: "itemCount" },
      {
        header: "Trạng thái",
        id: "status",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <BakeryOrderStatusBadge status={row.original.status} needsDelivery={row.original.needsDelivery} />
            {!row.original.needsDelivery && <span className="text-xs text-slate-500">Không VC</span>}
          </div>
        ),
      },
      {
        header: "Thao tác",
        id: "actions",
        cell: ({ row }) => (
          <Link href={`/bakery-orders/${row.original.id}`} className="text-sm text-indigo-600 hover:underline">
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
          <h1 className="text-xl font-semibold text-slate-800">Order bánh</h1>
          <p className="text-sm text-slate-500">
            Quán đặt → tiệm bánh xác nhận → vận chuyển lấy hàng → quán nhận. Quán nhận xong thì phiếu nhập kho tự sinh.
          </p>
        </div>
        {canOpen("/bakery-orders/new") && (
          <Link href="/bakery-orders/new">
            <Button>
              <Plus size={16} />
              Đặt bánh
            </Button>
          </Link>
        )}
      </div>

      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <div className="flex w-full flex-col gap-1">
            <label className="text-xs font-medium text-slate-500">Trạng thái (không tick ô nào = tất cả)</label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1">
              {BAKERY_ORDER_STATUS_OPTIONS.map((opt) => (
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
            <div className="w-56">
              <label className="mb-1 block text-xs font-medium text-slate-500">Quán</label>
              <Select value={filter.shopUserId} onChange={(e) => setFilter((f) => ({ ...f, shopUserId: e.target.value }))}>
                <option value="">Tất cả quán</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </Select>
            </div>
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
          <Button
            variant="secondary"
            onClick={() => {
              update({ ...filter, page: "1" });
            }}
          >
            Lọc
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Danh sách order bánh</CardTitle>
          <BakeryOrderSummaryExport
            filter={{
              status: appliedFilter.status || undefined,
              shopUserId: appliedFilter.shopUserId || undefined,
              from: appliedFilter.from || undefined,
              to: appliedFilter.to || undefined,
            }}
          />
        </CardHeader>
        <CardBody className="p-0">
          <DataTable columns={columns} data={data?.items ?? []} isLoading={isLoading} />
          <Pagination
            page={page}
            pageSize={pageSize}
            total={data?.total ?? 0}
            onPageChange={setPage}
            onPageSizeChange={(size) => update({ pageSize: String(size), page: "1" })}
          />
        </CardBody>
      </Card>
    </div>
  );
}
