"use client";

import { InternalOrderStatusBadge } from "@/components/internalOrders/InternalOrderStatusBadge";
import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useInternalOrder, useInternalOrderAction } from "@/hooks/useInternalOrders";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { nowForDatetimeLocal, toDatetimeLocal } from "@/lib/dateRange";
import { formatCurrency, formatDateOnly, formatDateTime, formatNumber } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import type { AffectedCostCheck, InternalOrder, InternalOrderItem } from "@/types";
import Link from "next/link";
import { useState } from "react";

/** Cột số lượng của từng bước, theo đúng thứ tự luồng. */
const STEPS = [
  { key: "orderedQty", label: "Đặt" },
  { key: "confirmedQty", label: "Quán bán XN" },
  { key: "receivedQty", label: "Quán mua nhận" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

/** Hiện dần: cột của bước chưa tới thì ẩn, trừ cột đang nhập. */
function visibleSteps(order: InternalOrder, inputColumn: StepKey | undefined) {
  return STEPS.filter(
    (s) =>
      s.key === "orderedQty" ||
      s.key === inputColumn ||
      (s.key === "confirmedQty" && order.confirmedAt) ||
      (s.key === "receivedQty" && order.receivedAt),
  );
}

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));
const parseQty = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(",", ".")));

function affectedMessage(list: AffectedCostCheck[]) {
  if (list.length === 0) return;
  alert(
    `Thời gian nhận nằm trong kỳ của ${list.length} phiếu Check Cost đã chốt (${list.map((cc) => cc.code).join(", ")}) — ` +
      "có thể của cả quán mua lẫn quán bán. Hãy tạo lại những phiếu đó để số liệu khớp.",
  );
}

export function InternalOrderDetailClient({ id }: { id: string }) {
  const { data: order, isLoading } = useInternalOrder(id);
  const { user, can, scopeAll } = useCan();
  const actions = useInternalOrderAction(id);

  // Ô nhập của bước đang chờ (hoặc của lần admin sửa SL nhận). null = chưa gõ gì, dùng số điền sẵn.
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [receivedAt, setReceivedAt] = useState("");
  const [editingReceived, setEditingReceived] = useState(false);
  const [error, setError] = useState("");

  if (isLoading || !order) return <p className="text-slate-400">Đang tải...</p>;

  const items = order.items ?? [];
  const isSellerSide = scopeAll || user?.id === order.sellerUserId;
  const isBuyerSide = scopeAll || user?.id === order.buyerUserId;

  // Ai được làm ở bước đang chờ. Server chốt lại y như vậy — đây chỉ để ẩn nút.
  const canConfirm = order.status === "ORDERED" && can("INTERNAL_ORDERS", "CONFIRM") && isSellerSide;
  const canReceive = order.status === "CONFIRMED" && can("INTERNAL_ORDERS", "RECEIVE") && isBuyerSide;
  const canCancel = order.status === "ORDERED" && can("INTERNAL_ORDERS", "CANCEL") && isBuyerSide;
  const canEditReceived = order.status === "COMPLETED" && can("INTERNAL_ORDERS", "EDIT");

  const active: { column: StepKey; prefillFrom: StepKey } | undefined = editingReceived
    ? { column: "receivedQty", prefillFrom: "receivedQty" }
    : canConfirm
      ? { column: "confirmedQty", prefillFrom: "orderedQty" }
      : canReceive
        ? { column: "receivedQty", prefillFrom: "confirmedQty" }
        : undefined;
  const inputColumn = active?.column;
  const steps = visibleSteps(order, inputColumn);
  const values: Record<string, string> =
    draft ?? Object.fromEntries(items.map((it) => [it.productId, String(num(it[active?.prefillFrom ?? "orderedQty"]) ?? "")]));
  const showReceivedAt = inputColumn === "receivedQty";
  const effectiveReceivedAt = receivedAt || (editingReceived && order.receivedAt ? toDatetimeLocal(order.receivedAt) : nowForDatetimeLocal());
  // Giá chỉ có sau khi quán bán xác nhận. Thành tiền theo SL nhận nếu đã nhận, không thì theo SL xác nhận.
  const showPrice = items.some((it) => it.unitPrice != null);
  const amountOf = (it: InternalOrderItem) => (num(it.receivedQty) ?? num(it.confirmedQty) ?? 0) * (num(it.unitPrice) ?? 0);
  const totalAmount = items.reduce((sum, it) => sum + amountOf(it), 0);

  const pending =
    actions.confirm.isPending ||
    actions.reject.isPending ||
    actions.cancel.isPending ||
    actions.receive.isPending ||
    actions.editReceived.isPending;

  const onError = (err: unknown) => setError(err instanceof ApiError ? err.message : "Thao tác thất bại");
  const reset = () => {
    setDraft(null);
    setReceivedAt("");
    setEditingReceived(false);
    setError("");
  };

  function collect() {
    const result = items.map((it) => ({ productId: it.productId, quantity: parseQty(values[it.productId] ?? "") }));
    if (result.some((r) => !Number.isFinite(r.quantity) || r.quantity < 0)) {
      setError("Mỗi dòng cần một số lượng từ 0 trở lên");
      return null;
    }
    return result;
  }

  function submitStep() {
    setError("");
    const stepItems = collect();
    if (!stepItems) return;
    if (inputColumn === "confirmedQty") {
      if (!window.confirm(`Xác nhận đơn ${order!.code}? Giá nội bộ chốt theo giá vốn hiện tại của từng hàng.`)) return;
      actions.confirm.mutate(stepItems, { onSuccess: reset, onError });
      return;
    }
    const payload = { items: stepItems, receivedAt: new Date(effectiveReceivedAt).toISOString() };
    const onSuccess = (result: { affectedCostChecks: AffectedCostCheck[] }) => {
      reset();
      affectedMessage(result.affectedCostChecks);
    };
    if (editingReceived) actions.editReceived.mutate(payload, { onSuccess, onError });
    else actions.receive.mutate(payload, { onSuccess, onError });
  }

  const submitLabel =
    inputColumn === "confirmedQty" ? "Xác nhận đơn" : editingReceived ? "Lưu số lượng nhận" : "Xác nhận đã nhận hàng";

  const total = (key: StepKey) => items.reduce((sum, it) => sum + (num(it[key]) ?? 0), 0);

  /** Ô lệch với bước liền trước thì tô màu — lệch ở đâu là thấy ngay ở đó. */
  function differsFromPrevious(it: InternalOrderItem, stepIndex: number) {
    if (stepIndex === 0) return false;
    const current = num(it[steps[stepIndex].key]);
    const previous = num(it[steps[stepIndex - 1].key]);
    return current != null && previous != null && current !== previous;
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/internal-orders" className="self-start text-sm text-indigo-600 hover:underline">
        ← Danh sách order nội bộ
      </BackToListLink>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-slate-800">Order nội bộ {order.code}</h1>
            <InternalOrderStatusBadge status={order.status} />
          </div>
          <p className="text-sm text-slate-500">
            {order.buyerUser.name} đặt của {order.sellerUser.name} · giao ngày {formatDateOnly(order.deliveryOn)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canConfirm && (
            <Button
              variant="danger"
              size="sm"
              disabled={pending}
              onClick={() => window.confirm(`Từ chối đơn ${order.code}?`) && actions.reject.mutate(undefined, { onSuccess: reset, onError })}
            >
              Từ chối
            </Button>
          )}
          {canCancel && (
            <Button
              variant="danger"
              size="sm"
              disabled={pending}
              onClick={() => window.confirm(`Huỷ đơn ${order.code}?`) && actions.cancel.mutate(undefined, { onSuccess: reset, onError })}
            >
              Huỷ đơn
            </Button>
          )}
          {canEditReceived && !editingReceived && (
            <Button variant="secondary" size="sm" onClick={() => setEditingReceived(true)}>
              Sửa SL nhận / giờ nhận
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader>
            <CardTitle>Chi tiết đơn</CardTitle>
          </CardHeader>
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-medium uppercase text-slate-500">
                  <th className="border border-slate-200 px-4 py-2 min-w-48">Hàng</th>
                  <th className="border border-slate-200 px-4 py-2">ĐVT</th>
                  {steps.map((step) => (
                    <th key={step.key} className={cn("w-28 border border-slate-200 px-4 py-2 text-right", step.key === inputColumn && "bg-indigo-50")}>
                      {step.label}
                    </th>
                  ))}
                  {showPrice && <th className="border border-slate-200 px-4 py-2 text-right">Đơn giá</th>}
                  {showPrice && <th className="border border-slate-200 px-4 py-2 text-right">Thành tiền</th>}
                  <th className="border border-slate-200 px-4 py-2">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="border border-slate-200 px-4 py-2">
                      <div>{it.product.name}</div>
                      <div className="text-xs text-slate-400">Bên bán: {it.finishedGoodItem.name}</div>
                    </td>
                    <td className="border border-slate-200 px-4 py-2">{it.product.unit?.name ?? "-"}</td>
                    {steps.map((step, stepIndex) =>
                      step.key === inputColumn ? (
                        <td key={step.key} className="border border-slate-200 bg-indigo-50 px-2 py-1">
                          <Input
                            inputMode="decimal"
                            className="h-8 text-right"
                            value={values[it.productId] ?? ""}
                            onChange={(e) => setDraft({ ...values, [it.productId]: e.target.value })}
                          />
                        </td>
                      ) : (
                        <td
                          key={step.key}
                          className={cn(
                            "border border-slate-200 px-4 py-2 text-right",
                            differsFromPrevious(it, stepIndex) && "bg-amber-50 font-medium text-amber-700",
                          )}
                        >
                          {num(it[step.key]) == null ? "—" : formatNumber(num(it[step.key])!)}
                        </td>
                      ),
                    )}
                    {showPrice && (
                      <td className="border border-slate-200 px-4 py-2 text-right">
                        {it.unitPrice == null ? "—" : formatCurrency(num(it.unitPrice)!)}
                      </td>
                    )}
                    {showPrice && <td className="border border-slate-200 px-4 py-2 text-right">{formatCurrency(amountOf(it))}</td>}
                    <td className="border border-slate-200 px-4 py-2">{it.note || "-"}</td>
                  </tr>
                ))}
                <tr className="font-medium">
                  <td className="border border-slate-200 px-4 py-2" colSpan={2}>
                    Tổng
                  </td>
                  {steps.map((step) => (
                    <td key={step.key} className="border border-slate-200 px-4 py-2 text-right">
                      {items.some((it) => it[step.key] != null) ? formatNumber(total(step.key)) : "—"}
                    </td>
                  ))}
                  {showPrice && <td className="border border-slate-200 px-4 py-2" />}
                  {showPrice && <td className="border border-slate-200 px-4 py-2 text-right">{formatCurrency(totalAmount)}</td>}
                  <td className="border border-slate-200 px-4 py-2" />
                </tr>
              </tbody>
            </table>
          </CardBody>
          {inputColumn && (
            <CardBody className="flex flex-wrap items-end justify-end gap-3 border-t border-slate-200">
              {inputColumn === "confirmedQty" && (
                <p className="mr-auto max-w-md text-xs text-slate-500">
                  Sửa ô nếu không đủ hàng cho số đặt (0 = không giao hàng đó). Giá nội bộ chốt theo giá vốn hàng hoá lúc bấm xác nhận.
                </p>
              )}
              {showReceivedAt && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-500">Thời gian nhận</label>
                  <Input type="datetime-local" value={effectiveReceivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
                </div>
              )}
              {editingReceived && (
                <Button variant="secondary" disabled={pending} onClick={reset}>
                  Bỏ sửa
                </Button>
              )}
              <Button disabled={pending} onClick={submitStep}>
                {pending ? "Đang lưu..." : submitLabel}
              </Button>
            </CardBody>
          )}
          {error && (
            <CardBody className="border-t border-slate-200">
              <p className="text-sm text-red-600">{error}</p>
            </CardBody>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Các bước</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-3 text-sm">
            <StepLine label="Quán mua đặt" who={order.createdBy?.name} at={order.createdAt} />
            <StepLine label="Quán bán xác nhận" who={order.confirmedBy?.name} at={order.confirmedAt} />
            <StepLine label="Quán mua nhận hàng" who={order.receivedBy?.name} at={order.receivedAt} />
            {order.status === "CANCELLED" && <StepLine label="Huỷ / từ chối" who={order.cancelledBy?.name} at={order.cancelledAt} />}
            {order.stockImport && (
              <div className="flex flex-col gap-1">
                <span className="text-slate-500">Phiếu nhập kho tự sinh (quán mua)</span>
                <Link href={`/stock/imports/${order.stockImport.id}`} className="font-medium text-indigo-600 hover:underline">
                  {order.stockImport.code}
                </Link>
              </div>
            )}
            {order.status === "COMPLETED" && (
              <p className="text-xs text-slate-500">
                Đơn đã tính vào Check Cost của {order.sellerUser.name} (doanh thu + định mức nguyên liệu) theo thời gian nhận.
              </p>
            )}
            {order.note && (
              <div className="flex flex-col gap-1">
                <span className="text-slate-500">Ghi chú</span>
                <span className="text-slate-800">{order.note}</span>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function StepLine({ label, who, at }: { label: string; who?: string | null; at?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-slate-500">{label}</span>
      <span className={cn("font-medium", at ? "text-slate-800" : "text-slate-400")}>
        {at ? `${who ?? "—"} · ${formatDateTime(at)}` : "Chưa tới"}
      </span>
    </div>
  );
}
