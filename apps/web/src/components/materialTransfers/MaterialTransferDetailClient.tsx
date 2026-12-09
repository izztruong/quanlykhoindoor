"use client";

import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { rememberedListUrl } from "@/hooks/useListUrlState";
import { useDeleteMaterialTransfer, useMaterialTransfer } from "@/hooks/useMaterialTransfers";
import { ApiError } from "@/lib/api-client";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function MaterialTransferDetailClient({ id }: { id: string }) {
  const { data: transfer, isLoading } = useMaterialTransfer(id);
  const { can } = useCan();
  const router = useRouter();
  const deleteTransfer = useDeleteMaterialTransfer();

  function handleDelete() {
    if (!transfer) return;
    if (!window.confirm(`Xoá phiếu điều chuyển ${transfer.code}? Số liệu Check Cost của kỳ liên quan ở cả hai quán sẽ phải tạo lại.`)) return;
    deleteTransfer.mutate(transfer.id, {
      onSuccess: (result) => {
        if (result.affectedCostChecks.length > 0) {
          alert(
            `Phiếu vừa xoá nằm trong kỳ của ${result.affectedCostChecks.length} phiếu Check Cost đã chốt ` +
              `(${result.affectedCostChecks.map((cc) => cc.code).join(", ")}). Hãy tạo lại những phiếu đó.`,
          );
        }
        router.replace(rememberedListUrl("/material-transfers"));
      },
      onError: (err) => alert(err instanceof ApiError ? err.message : "Xoá phiếu thất bại"),
    });
  }

  if (isLoading || !transfer) {
    return <p className="text-slate-400">Đang tải...</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/material-transfers" className="self-start text-sm text-indigo-600 hover:underline">
        ← Danh sách phiếu điều chuyển
      </BackToListLink>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Phiếu điều chuyển {transfer.code}</h1>
          <p className="text-sm text-slate-500">
            {transfer.fromUser?.name ?? "-"} → {transfer.toUser?.name ?? "-"} · {formatDateTime(transfer.transferAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {can("MATERIAL_TRANSFERS", "EDIT") && (
            <Link href={`/material-transfers/${transfer.id}/edit`}>
              <Button type="button" variant="secondary" size="sm">
                <Pencil size={14} />
                Sửa
              </Button>
            </Link>
          )}
          {can("MATERIAL_TRANSFERS", "DELETE") && (
            <Button type="button" variant="danger" size="sm" disabled={deleteTransfer.isPending} onClick={handleDelete}>
              <Trash2 size={14} />
              Xoá
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Nguyên liệu điều chuyển</CardTitle>
          </CardHeader>
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-medium uppercase text-slate-500">
                  <th className="border border-slate-200 px-5 py-2">Tên NL</th>
                  <th className="border border-slate-200 px-5 py-2">Đơn vị</th>
                  <th className="border border-slate-200 px-5 py-2">SL chẵn</th>
                  <th className="border border-slate-200 px-5 py-2">SL lẻ</th>
                  <th className="border border-slate-200 px-5 py-2">NCC</th>
                  <th className="border border-slate-200 px-5 py-2">Giá vốn</th>
                  <th className="border border-slate-200 px-5 py-2">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {(transfer.items ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="border border-slate-200 px-5 py-2">{item.product.name}</td>
                    <td className="border border-slate-200 px-5 py-2">{item.product.unit?.name}</td>
                    <td className="border border-slate-200 px-5 py-2">{item.wholeQuantity != null ? formatNumber(item.wholeQuantity) : "-"}</td>
                    <td className="border border-slate-200 px-5 py-2">
                      {item.looseQuantity != null
                        ? `${formatNumber(item.looseQuantity)}${item.product.recipeUnit?.name ? ` ${item.product.recipeUnit.name}` : ""}`
                        : "-"}
                    </td>
                    <td className="border border-slate-200 px-5 py-2">{item.supplier?.name ?? "-"}</td>
                    <td className="border border-slate-200 px-5 py-2">{item.costPrice != null ? formatNumber(item.costPrice) : "-"}</td>
                    <td className="border border-slate-200 px-5 py-2">{item.note || "-"}</td>
                  </tr>
                ))}
                {(transfer.items ?? []).length === 0 && (
                  <tr>
                    <td className="border border-slate-200 px-5 py-3 text-slate-400" colSpan={7}>
                      Không có dòng nguyên liệu nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardBody>
        </Card>

        {(transfer.finishedItems ?? []).length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Đồ thành phẩm điều chuyển</CardTitle>
            </CardHeader>
            <CardBody className="overflow-x-auto p-0">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium uppercase text-slate-500">
                    <th className="border border-slate-200 px-5 py-2">Đồ thành phẩm</th>
                    <th className="border border-slate-200 px-5 py-2">Đơn vị</th>
                    <th className="border border-slate-200 px-5 py-2">Số lượng</th>
                    <th className="border border-slate-200 px-5 py-2">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {(transfer.finishedItems ?? []).map((item) => (
                    <tr key={item.id}>
                      <td className="border border-slate-200 px-5 py-2">{item.finishedGoodItem.name}</td>
                      <td className="border border-slate-200 px-5 py-2">{item.finishedGoodItem.unit?.name ?? "-"}</td>
                      <td className="border border-slate-200 px-5 py-2">{formatNumber(item.quantity)}</td>
                      <td className="border border-slate-200 px-5 py-2">{item.note || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>
        )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Thông tin chung</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Quán gửi</label>
              <p className="text-sm font-medium text-slate-800">{transfer.fromUser?.name ?? "-"}</p>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Quán nhận</label>
              <p className="text-sm font-medium text-slate-800">{transfer.toUser?.name ?? "-"}</p>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Thời gian điều chuyển</label>
              <p className="text-sm font-medium text-slate-800">{formatDateTime(transfer.transferAt)}</p>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Ghi chú</label>
              <p className="text-sm text-slate-800">{transfer.note || "-"}</p>
            </div>
            {transfer.createdBy && (
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-600">Người tạo</label>
                <p className="text-sm text-slate-800">{transfer.createdBy.name}</p>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
