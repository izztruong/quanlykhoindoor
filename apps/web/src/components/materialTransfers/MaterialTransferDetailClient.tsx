"use client";

import { MaterialTransferStatusBadge } from "@/components/materialTransfers/MaterialTransferStatusBadge";
import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { rememberedListUrl } from "@/hooks/useListUrlState";
import {
  useDeleteMaterialTransfer,
  useMaterialTransfer,
  useSaveMaterialTransferReceived,
  type MaterialTransferReceiveInput,
} from "@/hooks/useMaterialTransfers";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import type { AffectedCostCheck, MaterialTransfer } from "@/types";
import { CheckCheck, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Qty = string | number | null | undefined;

/** null/rỗng → null; còn lại là số (nhận cả dấu phẩy thập phân). NaN = ô gõ sai. */
function parseQty(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return Number(trimmed.replace(",", "."));
}

const toText = (v: Qty) => (v == null || v === "" ? "" : String(Number(v)));
const fmt = (v: Qty, unit?: string) => (v == null || v === "" ? "-" : `${formatNumber(v)}${unit ? ` ${unit}` : ""}`);
const differs = (a: Qty, b: Qty) => Math.round(Number(a ?? 0) * 1000) !== Math.round(Number(b ?? 0) * 1000);

function warnAffected(affected: AffectedCostCheck[], verb: string) {
  if (affected.length === 0) return;
  alert(
    `Phiếu vừa ${verb} nằm trong kỳ của ${affected.length} phiếu Check Cost đã chốt ` +
      `(${affected.map((cc) => cc.code).join(", ")}). Hãy tạo lại những phiếu đó.`,
  );
}

/** Số nạp sẵn vào ô nhập: khi nhận → số GỬI; khi admin sửa → số NHẬN cũ. */
function initialDraft(transfer: MaterialTransfer, from: "sent" | "received") {
  const items: Record<string, { whole: string; loose: string }> = {};
  for (const it of transfer.items ?? []) {
    items[it.id] =
      from === "sent"
        ? { whole: toText(it.wholeQuantity), loose: toText(it.looseQuantity) }
        : { whole: toText(it.receivedWholeQuantity), loose: toText(it.receivedLooseQuantity) };
  }
  const finished: Record<string, string> = {};
  for (const it of transfer.finishedItems ?? []) {
    finished[it.id] = toText(from === "sent" ? it.quantity : it.receivedQuantity);
  }
  return { items, finished };
}

export function MaterialTransferDetailClient({ id }: { id: string }) {
  const { data: transfer, isLoading } = useMaterialTransfer(id);
  const { can, user, scopeAll } = useCan();
  const router = useRouter();
  const deleteTransfer = useDeleteMaterialTransfer();
  const saveReceived = useSaveMaterialTransferReceived(id);
  const [editingReceived, setEditingReceived] = useState(false);
  const [draft, setDraft] = useState<ReturnType<typeof initialDraft> | null>(null);

  if (isLoading || !transfer) {
    return <p className="text-slate-400">Đang tải...</p>;
  }

  const isPending = transfer.status === "PENDING";
  const isSender = transfer.fromUserId === user?.id;
  const isReceiver = transfer.toUserId === user?.id;
  // Cùng luật với server (materialTransfers.routes.ts) — ở đây chỉ để ẩn nút.
  const canReceive = isPending && can("MATERIAL_TRANSFERS", "RECEIVE") && (isReceiver || scopeAll);
  const canEditReceived = !isPending && scopeAll && can("MATERIAL_TRANSFERS", "RECEIVE");
  const canEdit = isPending && can("MATERIAL_TRANSFERS", "EDIT") && (isSender || scopeAll);
  const canDelete = can("MATERIAL_TRANSFERS", "DELETE") && (isPending ? isSender || scopeAll : scopeAll);

  const inputMode: "receive" | "edit" | null = canReceive ? "receive" : editingReceived ? "edit" : null;
  const values = draft ?? (inputMode ? initialDraft(transfer, inputMode === "receive" ? "sent" : "received") : null);
  // Phiếu chờ mà mình không nhận được thì cột Nhận chỉ toàn "—": ẩn đi cho gọn.
  const showReceived = !isPending || inputMode !== null;

  function handleDelete() {
    if (!transfer) return;
    const warning = isPending ? "" : " Số liệu Check Cost của kỳ liên quan ở cả hai quán sẽ phải tạo lại.";
    if (!window.confirm(`Xoá phiếu điều chuyển ${transfer.code}?${warning}`)) return;
    deleteTransfer.mutate(transfer.id, {
      onSuccess: (result) => {
        warnAffected(result.affectedCostChecks, "xoá");
        router.replace(rememberedListUrl("/material-transfers"));
      },
      onError: (err) => alert(err instanceof ApiError ? err.message : "Xoá phiếu thất bại"),
    });
  }

  function handleSaveReceived() {
    if (!transfer || !values || !inputMode) return;
    const payload: MaterialTransferReceiveInput = { items: [], finishedItems: [] };
    for (const it of transfer.items ?? []) {
      const v = values.items[it.id] ?? { whole: "", loose: "" };
      const whole = parseQty(v.whole);
      const loose = parseQty(v.loose);
      if ((whole != null && (Number.isNaN(whole) || whole < 0)) || (loose != null && (Number.isNaN(loose) || loose < 0))) {
        alert(`Số nhận của "${it.product.name}" không hợp lệ`);
        return;
      }
      payload.items.push({ id: it.id, receivedWholeQuantity: whole, receivedLooseQuantity: loose });
    }
    for (const it of transfer.finishedItems ?? []) {
      const q = parseQty(values.finished[it.id] ?? "");
      if (q != null && (Number.isNaN(q) || q < 0)) {
        alert(`Số nhận của "${it.finishedGoodItem.name}" không hợp lệ`);
        return;
      }
      payload.finishedItems.push({ id: it.id, receivedQuantity: q ?? 0 });
    }
    if (inputMode === "receive" && !window.confirm("Xác nhận đã nhận đúng các số lượng này? Sau khi xác nhận, phiếu bị khoá.")) return;

    saveReceived.mutate(
      { mode: inputMode, data: payload },
      {
        onSuccess: (result) => {
          setDraft(null);
          setEditingReceived(false);
          warnAffected(result.affectedCostChecks, inputMode === "receive" ? "xác nhận" : "sửa");
        },
        onError: (err) => alert(err instanceof ApiError ? err.message : "Lưu số nhận thất bại"),
      },
    );
  }

  const setItem = (lineId: string, key: "whole" | "loose", text: string) =>
    values && setDraft({ ...values, items: { ...values.items, [lineId]: { ...values.items[lineId]!, [key]: text } } });
  const setFinished = (lineId: string, text: string) =>
    values && setDraft({ ...values, finished: { ...values.finished, [lineId]: text } });

  const th = "border border-slate-200 px-4 py-2";
  const td = "border border-slate-200 px-4 py-2";
  const inputCell = "border border-slate-200 bg-indigo-50 px-2 py-1";

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/material-transfers" className="self-start text-sm text-indigo-600 hover:underline">
        ← Danh sách phiếu điều chuyển
      </BackToListLink>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-800">Phiếu điều chuyển {transfer.code}</h1>
            <MaterialTransferStatusBadge status={transfer.status} />
          </div>
          <p className="text-sm text-slate-500">
            {transfer.fromUser?.name ?? "-"} → {transfer.toUser?.name ?? "-"} · {formatDateTime(transfer.transferAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canEditReceived && !editingReceived && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditingReceived(true)}>
              <Pencil size={14} />
              Sửa số nhận
            </Button>
          )}
          {canEdit && (
            <Link href={`/material-transfers/${transfer.id}/edit`}>
              <Button type="button" variant="secondary" size="sm">
                <Pencil size={14} />
                Sửa
              </Button>
            </Link>
          )}
          {canDelete && (
            <Button type="button" variant="danger" size="sm" disabled={deleteTransfer.isPending} onClick={handleDelete}>
              <Trash2 size={14} />
              Xoá
            </Button>
          )}
        </div>
      </div>

      {isPending && !canReceive && (
        <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-700">
          Phiếu đang chờ {transfer.toUser?.name ?? "quán nhận"} xác nhận số lượng nhận. Chỉ khi quán nhận xác nhận, phiếu mới
          được tính vào Check Cost.
        </p>
      )}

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
                    <th className={th}>Tên NL</th>
                    <th className={th}>Đơn vị</th>
                    <th className={th}>Gửi chẵn</th>
                    <th className={th}>Gửi lẻ</th>
                    {showReceived && <th className={cn(th, inputMode && "bg-indigo-50")}>Nhận chẵn</th>}
                    {showReceived && <th className={cn(th, inputMode && "bg-indigo-50")}>Nhận lẻ</th>}
                    <th className={th}>NCC</th>
                    <th className={th}>Giá vốn</th>
                    <th className={th}>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {(transfer.items ?? []).map((item) => {
                    const looseUnit = item.product.recipeUnit?.name;
                    return (
                      <tr key={item.id}>
                        <td className={td}>{item.product.name}</td>
                        <td className={td}>{item.product.unit?.name}</td>
                        <td className={td}>{fmt(item.wholeQuantity)}</td>
                        <td className={td}>{fmt(item.looseQuantity, looseUnit)}</td>
                        {showReceived &&
                          (inputMode && values ? (
                            <>
                              <td className={inputCell}>
                                <Input
                                  inputMode="decimal"
                                  className="h-8 w-24 text-right"
                                  value={values.items[item.id]?.whole ?? ""}
                                  onChange={(e) => setItem(item.id, "whole", e.target.value)}
                                />
                              </td>
                              <td className={inputCell}>
                                <Input
                                  inputMode="decimal"
                                  className="h-8 w-24 text-right"
                                  value={values.items[item.id]?.loose ?? ""}
                                  onChange={(e) => setItem(item.id, "loose", e.target.value)}
                                />
                              </td>
                            </>
                          ) : (
                            <>
                              <td
                                className={cn(
                                  td,
                                  differs(item.wholeQuantity, item.receivedWholeQuantity) && "bg-amber-50 font-medium text-amber-700",
                                )}
                              >
                                {fmt(item.receivedWholeQuantity)}
                              </td>
                              <td
                                className={cn(
                                  td,
                                  differs(item.looseQuantity, item.receivedLooseQuantity) && "bg-amber-50 font-medium text-amber-700",
                                )}
                              >
                                {fmt(item.receivedLooseQuantity, looseUnit)}
                              </td>
                            </>
                          ))}
                        <td className={td}>{item.supplier?.name ?? "-"}</td>
                        <td className={td}>{item.costPrice != null ? formatNumber(item.costPrice) : "-"}</td>
                        <td className={td}>{item.note || "-"}</td>
                      </tr>
                    );
                  })}
                  {(transfer.items ?? []).length === 0 && (
                    <tr>
                      <td className="border border-slate-200 px-4 py-3 text-slate-400" colSpan={showReceived ? 9 : 7}>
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
                      <th className={th}>Đồ thành phẩm</th>
                      <th className={th}>Đơn vị</th>
                      <th className={th}>SL gửi</th>
                      {showReceived && <th className={cn(th, inputMode && "bg-indigo-50")}>SL nhận</th>}
                      <th className={th}>Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(transfer.finishedItems ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className={td}>{item.finishedGoodItem.name}</td>
                        <td className={td}>{item.finishedGoodItem.unit?.name ?? "-"}</td>
                        <td className={td}>{fmt(item.quantity)}</td>
                        {showReceived &&
                          (inputMode && values ? (
                            <td className={inputCell}>
                              <Input
                                inputMode="decimal"
                                className="h-8 w-24 text-right"
                                value={values.finished[item.id] ?? ""}
                                onChange={(e) => setFinished(item.id, e.target.value)}
                              />
                            </td>
                          ) : (
                            <td
                              className={cn(td, differs(item.quantity, item.receivedQuantity) && "bg-amber-50 font-medium text-amber-700")}
                            >
                              {fmt(item.receivedQuantity)}
                            </td>
                          ))}
                        <td className={td}>{item.note || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          )}

          {inputMode && (
            <Card>
              <CardBody className="flex flex-col gap-3">
                <p className="text-sm text-slate-600">
                  {inputMode === "receive"
                    ? "Ô nhận đã điền sẵn số gửi — sửa những dòng nhận thiếu/thừa rồi bấm xác nhận. Để trống = không nhận được."
                    : "Sửa số nhận của phiếu đã hoàn thành. Check Cost của cả hai quán sẽ phải tạo lại nếu đã chốt kỳ này."}{" "}
                  SL lẻ nếu cân lại thì nhập số cân cả vỏ, hệ thống tự trừ vỏ; giữ nguyên số điền sẵn thì không trừ.
                </p>
                <div className="flex justify-end gap-2">
                  {inputMode === "edit" && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setEditingReceived(false);
                        setDraft(null);
                      }}
                    >
                      Huỷ
                    </Button>
                  )}
                  <Button type="button" disabled={saveReceived.isPending} onClick={handleSaveReceived}>
                    <CheckCheck size={16} />
                    {inputMode === "receive" ? "Xác nhận đã nhận" : "Lưu số nhận"}
                  </Button>
                </div>
              </CardBody>
            </Card>
          )}
        </div>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>Thông tin chung</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-4">
            <Info label="Trạng thái">
              <MaterialTransferStatusBadge status={transfer.status} />
            </Info>
            <Info label="Quán gửi">{transfer.fromUser?.name ?? "-"}</Info>
            <Info label="Quán nhận">{transfer.toUser?.name ?? "-"}</Info>
            <Info label="Thời gian điều chuyển">{formatDateTime(transfer.transferAt)}</Info>
            {transfer.receivedAt && (
              <Info label="Xác nhận nhận hàng">
                {transfer.receivedBy?.name ?? "-"} · {formatDateTime(transfer.receivedAt)}
              </Info>
            )}
            <Info label="Ghi chú">{transfer.note || "-"}</Info>
            {transfer.createdBy && <Info label="Người tạo">{transfer.createdBy.name}</Info>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-slate-600">{label}</label>
      <div className="text-sm text-slate-800">{children}</div>
    </div>
  );
}
