"use client";

import { DataTable } from "@/components/data-table/DataTable";
import { ExpenseProposalExcelExport } from "@/components/expenseProposals/ExpenseProposalExcelExport";
import { Pagination } from "@/components/data-table/Pagination";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useExpenseProposals } from "@/hooks/useExpenseProposals";
import { useUserOptions } from "@/hooks/useUsers";
import { clampDateRange } from "@/lib/dateRange";
import { EXPENSE_PROPOSAL_STATUS_LABEL, EXPENSE_PROPOSAL_STATUS_TONE } from "@/lib/expenseProposal";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import { hasScopeAll, useCan } from "@/lib/permissions";
import type { ExpenseProposal, ExpenseProposalStatus } from "@/types";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import Link from "next/link";
import { parsePage, parsePageSize, useListUrlState } from "@/hooks/useListUrlState";
import { useMemo, useState } from "react";

export default function ExpenseProposalsPage() {
  const { user, canOpen } = useCan();
  // Phạm vi SELF chỉ thấy phiếu của mình (server tự ép), nên ô lọc theo người lập vô nghĩa với họ.
  // Lấy mọi tài khoản chứ không chỉ quán: người lập có thể là tài khoản chỉ dùng chức năng đề xuất chi.
  const scopeAll = hasScopeAll(user);
  const { data: users = [] } = useUserOptions({ enabled: scopeAll, scope: "all" });
  // Quán chi: chỉ tài khoản "là quán" (scope mặc định của /users/options).
  const { data: shops = [] } = useUserOptions({ enabled: scopeAll });

  const emptyFilter = {
    from: "",
    to: "",
    status: "" as ExpenseProposalStatus | "",
    createdById: "",
    shopId: "",
  };
  // Bộ lọc ĐÃ áp + trang nằm trên URL (hooks/useListUrlState) để mở chi tiết rồi quay lại vẫn giữ;
  // ô nháp `filter` chỉ là state tạm, khởi tạo từ chính bộ lọc trên URL.
  const { values: listState, update } = useListUrlState({ ...emptyFilter, page: "1", pageSize: "20" });
  const { page: pageParam, pageSize: pageSizeParam, ...appliedFilter } = listState;
  const page = parsePage(pageParam);
  const pageSize = parsePageSize(pageSizeParam);
  const setPage = (p: number) => update({ page: String(p) });
  const [filter, setFilter] = useState(appliedFilter);
  const { data, isLoading } = useExpenseProposals({
    from: appliedFilter.from || undefined,
    to: appliedFilter.to || undefined,
    status: appliedFilter.status || undefined,
    createdById: appliedFilter.createdById || undefined,
    shopId: appliedFilter.shopId || undefined,
    page,
    pageSize,
  });

  const columns = useMemo<ColumnDef<ExpenseProposal>[]>(
    () => [
      { header: "Mã phiếu", accessorKey: "code" },
      { header: "Ngày tạo phiếu", accessorFn: (row) => formatDateOnly(row.proposalDate), id: "proposalDate" },
      { header: "Người lập", accessorFn: (row) => row.createdBy?.name ?? "-", id: "createdBy" },
      { header: "Quán chi", accessorFn: (row) => row.shop?.name ?? "-", id: "shop" },
      {
        header: "Mục đích sử dụng",
        id: "purpose",
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-64" title={row.original.purpose}>
            {row.original.purpose}
          </span>
        ),
      },
      { header: "Người duyệt", accessorFn: (row) => row.approver?.name ?? "-", id: "approver" },
      {
        header: "Tổng tiền",
        id: "totalAmount",
        cell: ({ row }) => <span className="block text-right font-medium">{formatCurrency(row.original.totalAmount)}</span>,
      },
      {
        header: "Trạng thái",
        id: "status",
        cell: ({ row }) => (
          <Badge tone={EXPENSE_PROPOSAL_STATUS_TONE[row.original.status]}>{EXPENSE_PROPOSAL_STATUS_LABEL[row.original.status]}</Badge>
        ),
      },
      {
        header: "Thao tác",
        id: "actions",
        cell: ({ row }) => (
          <Link href={`/expense-proposals/${row.original.id}`} className="text-sm text-indigo-600 hover:underline">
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
          <h1 className="text-xl font-semibold text-slate-800">Phiếu đề xuất chi & tạm ứng</h1>
          <p className="text-sm text-slate-500">Quán gửi đề xuất chi, người duyệt duyệt; sau đó tạm ứng (có thể nhiều lần) và hoàn thành kèm chứng từ.</p>
        </div>
        <div className="flex items-center gap-2">
          <ExpenseProposalExcelExport
            filter={{
              from: appliedFilter.from || undefined,
              to: appliedFilter.to || undefined,
              status: appliedFilter.status || undefined,
              createdById: appliedFilter.createdById || undefined,
              shopId: appliedFilter.shopId || undefined,
            }}
          />
          {canOpen("/expense-proposals/new") && (
            <Link href="/expense-proposals/new">
              <Button>
                <Plus size={16} />
                Thêm mới
              </Button>
            </Link>
          )}
        </div>
      </div>

      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <label className="mb-1 block text-xs font-medium text-slate-500">Từ ngày (tối đa 3 tháng)</label>
            <Input
              type="date"
              value={filter.from}
              onChange={(e) => setFilter((f) => ({ ...f, ...clampDateRange(e.target.value, f.to, "from") }))}
            />
          </div>
          <div className="w-44">
            <label className="mb-1 block text-xs font-medium text-slate-500">Đến ngày</label>
            <Input
              type="date"
              value={filter.to}
              onChange={(e) => setFilter((f) => ({ ...f, ...clampDateRange(f.from, e.target.value, "to") }))}
            />
          </div>
          <div className="w-40">
            <label className="mb-1 block text-xs font-medium text-slate-500">Trạng thái</label>
            <Select
              value={filter.status}
              onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value as ExpenseProposalStatus | "" }))}
            >
              <option value="">Tất cả</option>
              {Object.entries(EXPENSE_PROPOSAL_STATUS_LABEL).filter(([value]) => value !== "REAPPROVAL").map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          {scopeAll && (
            <div className="w-48">
              <label className="mb-1 block text-xs font-medium text-slate-500">Người lập</label>
              <Select value={filter.createdById} onChange={(e) => setFilter((f) => ({ ...f, createdById: e.target.value }))}>
                <option value="">Tất cả tài khoản</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {scopeAll && (
            <div className="w-48">
              <label className="mb-1 block text-xs font-medium text-slate-500">Quán chi</label>
              <Select value={filter.shopId} onChange={(e) => setFilter((f) => ({ ...f, shopId: e.target.value }))}>
                <option value="">Tất cả quán</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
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
          <CardTitle>Danh sách phiếu</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <DataTable columns={columns} data={data?.items ?? []} isLoading={isLoading} emptyMessage="Chưa có phiếu đề xuất chi nào" />
          {/* Tổng của CẢ bộ lọc do server cộng, không phải tổng của trang đang xem. Nói rõ cách cộng:
              cột "Tổng tiền" trong bảng là số DỰ KIẾN nên cộng lại sẽ không ra con số này. */}
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 border-t border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <span className="text-xs text-slate-400">
              phiếu đã hoàn thành tính theo thực chi, phiếu còn dở tính theo tiền đã tạm ứng
            </span>
            <span className="font-medium text-slate-500">Tiền quỹ đã xuất (theo bộ lọc)</span>
            <span className="font-semibold text-slate-800">{formatCurrency(data?.paidOutTotal ?? 0)}</span>
          </div>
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
