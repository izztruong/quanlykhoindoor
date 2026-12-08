"use client";

import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useInvoiceProcessing, useUpdateInvoiceProcessing } from "@/hooks/useInvoiceProcessings";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { pushToast } from "@/lib/toastBus";
import type { InvoiceProcessingDetail, InvoiceProcessingSupplierLine } from "@/types";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { useMemo, useState } from "react";

const th = "border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-center text-[11px] font-semibold tracking-wider whitespace-nowrap text-slate-500 uppercase";
const td = "border border-slate-200 px-3 py-2 whitespace-nowrap text-slate-700";
const tdNum = cn(td, "text-right tabular-nums");
const tfoot = "border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold whitespace-nowrap text-slate-800";
const numInput = "h-9 text-right tabular-nums";

/** Ô số đang gõ (chuỗi) -> số; trống = null. */
function toNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Mọi số TÍNH RA trên phiếu làm tròn về đồng (hàng đơn vị). Làm tròn từng dòng trước khi cộng để dòng
 * tổng khớp với cộng tay các dòng đang hiển thị. */
const roundUnit = (n: number) => Math.round(n);

/** Khoá NCC để chọn/bỏ chọn — phiếu nhập cũ không có NCC gom chung một khoá rỗng. */
const supplierKey = (line: InvoiceProcessingSupplierLine) => line.supplier?.id ?? "";
const supplierLabel = (line: InvoiceProcessingSupplierLine) => line.supplier?.name ?? "(Không có NCC)";

function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function InvoiceProcessingDetailClient({ id }: { id: string }) {
  const { data, isLoading, error } = useInvoiceProcessing(id);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-slate-400">
        <Loader2 size={16} className="animate-spin" /> Đang tải phiếu…
      </div>
    );
  }
  if (error || !data) {
    return <p className="py-12 text-red-600">{error instanceof ApiError ? error.message : "Không tải được phiếu"}</p>;
  }
  // key theo updatedAt: lưu xong (hoặc tải lại) thì form nạp lại đúng số trên server.
  return <InvoiceProcessingForm key={data.updatedAt} data={data} />;
}

function InvoiceProcessingForm({ data }: { data: InvoiceProcessingDetail }) {
  const { can } = useCan();
  const canEdit = can("INVOICE_PROCESSING", "EDIT");
  const updateMutation = useUpdateInvoiceProcessing(data.id);

  const [supplierEdits, setSupplierEdits] = useState(() =>
    Object.fromEntries(
      data.supplierLines.map((line) => [line.id, { amount: String(line.amount), vatPercent: line.vatPercent == null ? "" : String(line.vatPercent) }]),
    ),
  );
  // NCC đang được chọn vào bảng. Chọn theo NCC: NCC có ít nhất một dòng `included` thì coi là chọn.
  const [selectedSuppliers, setSelectedSuppliers] = useState(
    () => new Set(data.supplierLines.filter((line) => line.included).map(supplierKey)),
  );
  const [issued, setIssued] = useState(() =>
    Object.fromEntries(data.shopLines.map((line) => [line.shopUserId, line.issuedAmount ? String(line.issuedAmount) : ""])),
  );
  const [customerInvoiceTotal, setCustomerInvoiceTotal] = useState(data.customerInvoiceTotal == null ? "" : String(data.customerInvoiceTotal));
  const [hkdVatPercent, setHkdVatPercent] = useState(data.hkdVatPercent == null ? "" : String(data.hkdVatPercent));

  // Danh sách NCC có trên phiếu (kèm tổng tiền theo số đang gõ) cho khối chọn NCC.
  const supplierOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; amount: number; lineCount: number }>();
    for (const line of data.supplierLines) {
      const key = supplierKey(line);
      const option = map.get(key) ?? { key, label: supplierLabel(line), amount: 0, lineCount: 0 };
      option.amount += toNumber(supplierEdits[line.id].amount) ?? 0;
      option.lineCount += 1;
      map.set(key, option);
    }
    return [...map.values()].sort((a, b) => (a.key === "" ? 1 : b.key === "" ? -1 : a.label.localeCompare(b.label, "vi")));
  }, [data.supplierLines, supplierEdits]);

  function toggleSupplier(key: string, checked: boolean) {
    setSelectedSuppliers((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  const computed = useMemo(() => {
    // NCC bỏ chọn: ẩn khỏi bảng và không tính vào tổng nào (bảng NCC, bảng HKD, dòng mua ngoài).
    const supplierRows = data.supplierLines.filter((line) => selectedSuppliers.has(supplierKey(line))).map((line) => {
      const edit = supplierEdits[line.id];
      const amount = toNumber(edit.amount) ?? 0;
      const vat = toNumber(edit.vatPercent);
      return { line, amount, vat, totalWithVat: roundUnit(amount * (1 + (vat ?? 0) / 100)) };
    });
    const supplierTotal = roundUnit(supplierRows.reduce((sum, row) => sum + row.amount, 0));
    const supplierTotalWithVat = roundUnit(supplierRows.reduce((sum, row) => sum + row.totalWithVat, 0));

    // Tổng tiền hàng (chưa VAT, đã tính ô sửa tay) của từng quán ở bảng NCC.
    const goodsByShop = new Map<string, number>();
    for (const row of supplierRows) goodsByShop.set(row.line.shopUserId, (goodsByShop.get(row.line.shopUserId) ?? 0) + row.amount);

    const hkdVat = toNumber(hkdVatPercent) ?? 0;
    const hkdRows = data.shopLines.map((shop) => {
      const goods = roundUnit((goodsByShop.get(shop.shopUserId) ?? 0) - (toNumber(issued[shop.shopUserId] ?? "") ?? 0));
      return { shop, goods, vat: roundUnit((goods * hkdVat) / 100) };
    });
    const issuedTotal = roundUnit(data.shopLines.reduce((sum, shop) => sum + (toNumber(issued[shop.shopUserId] ?? "") ?? 0), 0));
    const hkdGoodsTotal = roundUnit(hkdRows.reduce((sum, row) => sum + row.goods, 0));
    const hkdVatTotal = roundUnit(hkdRows.reduce((sum, row) => sum + row.vat, 0));

    const customerTotal = toNumber(customerInvoiceTotal);
    const outsidePurchase = customerTotal == null ? null : roundUnit(customerTotal - supplierTotal);

    return { supplierRows, supplierTotal, supplierTotalWithVat, hkdRows, issuedTotal, hkdGoodsTotal, hkdVatTotal, outsidePurchase };
  }, [data, supplierEdits, selectedSuppliers, issued, hkdVatPercent, customerInvoiceTotal]);

  function handleSave() {
    const invalid = (value: string) => value.trim() !== "" && (toNumber(value) == null || toNumber(value)! < 0);
    if (Object.values(supplierEdits).some((edit) => invalid(edit.amount) || invalid(edit.vatPercent))) {
      return pushToast("error", "Có ô Tổng tiền hoặc VAT không hợp lệ (phải là số không âm).");
    }
    if (Object.values(issued).some(invalid) || invalid(customerInvoiceTotal) || invalid(hkdVatPercent)) {
      return pushToast("error", "Có ô số tiền hoặc VAT không hợp lệ (phải là số không âm).");
    }
    updateMutation.mutate(
      {
        supplierLines: data.supplierLines.map((line) => ({
          id: line.id,
          amount: toNumber(supplierEdits[line.id].amount) ?? 0,
          vatPercent: toNumber(supplierEdits[line.id].vatPercent),
          included: selectedSuppliers.has(supplierKey(line)),
        })),
        shopLines: data.shopLines.map((shop) => ({ shopUserId: shop.shopUserId, issuedAmount: toNumber(issued[shop.shopUserId] ?? "") ?? 0 })),
        customerInvoiceTotal: toNumber(customerInvoiceTotal),
        hkdVatPercent: toNumber(hkdVatPercent),
      },
      // Không truyền onSuccess/onError: thông báo do MutationCache chung hiện (lib/query-client.tsx).
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/admin/invoice-processing" className="inline-flex w-fit items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft size={14} /> Danh sách phiếu
      </BackToListLink>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Invoice processing · {data.code}</h1>
          <p className="text-sm text-slate-500">
            Kỳ {formatDay(data.fromAt)} – {formatDay(data.toAt)} · Lập bởi {data.createdBy?.name ?? "-"} lúc {formatDateTime(data.createdAt)}
          </p>
        </div>
        {canEdit && (
          <Button onClick={handleSave} disabled={updateMutation.isPending}>
            <Save size={16} />
            {updateMutation.isPending ? "Đang lưu…" : "Lưu phiếu"}
          </Button>
        )}
      </div>

      {/* 1. Tổng hợp tiền hàng NCC */}
      <Card>
        <CardHeader>
          <CardTitle>Tổng hợp tiền hàng của các NCC</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-3 text-xs text-slate-500">
            Tổng tiền = tiền hàng chưa VAT của các phiếu nhập kho của NCC cho quán trong kỳ — sửa được; ô đã sửa tô vàng, rê chuột để xem số
            gốc. VAT ghi theo phần trăm (8 = 8%). Tổng tiền VAT = Tổng tiền + thuế VAT.
          </p>

          {supplierOptions.length > 0 && (
            <div className="mb-4 rounded-xl border border-slate-200 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-slate-700">
                  Chọn NCC ({selectedSuppliers.size}/{supplierOptions.length})
                </span>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      className="text-xs text-indigo-600 hover:underline"
                      onClick={() => setSelectedSuppliers(new Set(supplierOptions.map((option) => option.key)))}
                    >
                      Chọn tất cả
                    </button>
                    <button type="button" className="text-xs text-indigo-600 hover:underline" onClick={() => setSelectedSuppliers(new Set())}>
                      Bỏ chọn tất cả
                    </button>
                  </>
                )}
                <span className="text-xs text-slate-400">NCC bỏ chọn sẽ ẩn khỏi bảng và không tính vào bất kỳ tổng nào bên dưới.</span>
              </div>
              <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                {supplierOptions.map((option) => (
                  <label key={option.key || "none"} className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={selectedSuppliers.has(option.key)}
                      disabled={!canEdit}
                      onChange={(e) => toggleSupplier(option.key, e.target.checked)}
                      className="h-4 w-4 shrink-0 rounded border-slate-300"
                    />
                    <span className={cn("truncate", option.key === "" && "text-slate-400")} title={option.label}>
                      {option.label}
                    </span>
                    <span className="ml-auto shrink-0 text-xs text-slate-400 tabular-nums">{formatCurrency(roundUnit(option.amount))}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={th}>NCC</th>
                  <th className={th}>Quán</th>
                  <th className={th}>Tổng tiền</th>
                  <th className={th}>VAT (%)</th>
                  <th className={th}>Tổng tiền VAT</th>
                </tr>
              </thead>
              <tbody>
                {computed.supplierRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className={cn(td, "py-8 text-center text-slate-400")}>
                      {data.supplierLines.length === 0 ? "Không có phiếu nhập kho nào trong kỳ." : "Chưa chọn NCC nào."}
                    </td>
                  </tr>
                )}
                {computed.supplierRows.map(({ line, amount, totalWithVat }) => {
                  const edited = round2(amount) !== round2(line.systemAmount);
                  return (
                    <tr key={line.id} className="even:bg-slate-50/40">
                      <td className={td}>{line.supplier?.name ?? <span className="text-slate-400">(Không có NCC)</span>}</td>
                      <td className={td}>{line.shopName}</td>
                      <td className={cn(td, "w-48 p-1")}>
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          value={supplierEdits[line.id].amount}
                          disabled={!canEdit}
                          title={edited ? `Số gốc từ phiếu nhập: ${formatCurrency(roundUnit(line.systemAmount))}` : undefined}
                          className={cn(numInput, edited && "border-amber-300 bg-amber-50")}
                          onChange={(e) =>
                            setSupplierEdits((prev) => ({ ...prev, [line.id]: { ...prev[line.id], amount: e.target.value } }))
                          }
                        />
                      </td>
                      <td className={cn(td, "w-28 p-1")}>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={supplierEdits[line.id].vatPercent}
                          disabled={!canEdit}
                          className={numInput}
                          onChange={(e) =>
                            setSupplierEdits((prev) => ({ ...prev, [line.id]: { ...prev[line.id], vatPercent: e.target.value } }))
                          }
                        />
                      </td>
                      <td className={tdNum}>{formatCurrency(totalWithVat)}</td>
                    </tr>
                  );
                })}
              </tbody>
              {computed.supplierRows.length > 0 && (
                <tfoot>
                  <tr>
                    <td className={tfoot} colSpan={2}>
                      Tổng
                    </td>
                    <td className={cn(tfoot, "text-right tabular-nums")}>{formatCurrency(computed.supplierTotal)}</td>
                    <td className={tfoot} />
                    <td className={cn(tfoot, "text-right tabular-nums")}>{formatCurrency(computed.supplierTotalWithVat)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      {/* 2. Tổng HDKH đã xuất */}
      <Card>
        <CardHeader>
          <CardTitle>Tổng HĐKH đã xuất</CardTitle>
        </CardHeader>
        <CardBody>
          {data.shopLines.length === 0 ? (
            <p className="text-sm text-slate-500">
              Chưa có quán nào được đánh dấu Hộ kinh doanh. Đánh dấu ở trang Tài khoản người dùng (sửa tài khoản quán → ô &quot;Hộ kinh
              doanh&quot;).
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[420px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={th}>Quán</th>
                    <th className={th}>Tiền hàng</th>
                  </tr>
                </thead>
                <tbody>
                  {data.shopLines.map((shop) => (
                    <tr key={shop.shopUserId} className="even:bg-slate-50/40">
                      <td className={td}>{shop.shopName}</td>
                      <td className={cn(td, "w-56 p-1")}>
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          placeholder="0"
                          value={issued[shop.shopUserId] ?? ""}
                          disabled={!canEdit}
                          className={numInput}
                          onChange={(e) => setIssued((prev) => ({ ...prev, [shop.shopUserId]: e.target.value }))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className={tfoot}>Tổng</td>
                    <td className={cn(tfoot, "text-right tabular-nums")}>{formatCurrency(computed.issuedTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* 3. Ô nhập Tổng HD xuất KH + % VAT HKD */}
      <Card>
        <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[16rem_10rem]">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Tổng HĐ xuất KH</label>
            <Input
              type="number"
              min={0}
              step="any"
              value={customerInvoiceTotal}
              disabled={!canEdit}
              className="text-right tabular-nums"
              onChange={(e) => setCustomerInvoiceTotal(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">VAT HĐ từ HKD (%)</label>
            <Input
              type="number"
              min={0}
              max={100}
              step="any"
              placeholder="vd 8"
              value={hkdVatPercent}
              disabled={!canEdit}
              className="text-right tabular-nums"
              onChange={(e) => setHkdVatPercent(e.target.value)}
            />
          </div>
        </CardBody>
      </Card>

      {/* 4. Tiền hoá đơn từ HKD cho KH + dòng mua ngoài */}
      <Card>
        <CardHeader>
          <CardTitle>Tiền hoá đơn từ HKD cho KH</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-3 text-xs text-slate-500">
            Tiền hàng = tổng tiền hàng của quán ở bảng NCC − tiền hàng HĐKH đã xuất của quán. VAT = Tiền hàng × % VAT ở trên.
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={th}>Quán</th>
                  <th className={th}>Tiền hàng</th>
                  <th className={th}>VAT</th>
                </tr>
              </thead>
              <tbody>
                {computed.hkdRows.length === 0 && (
                  <tr>
                    <td colSpan={3} className={cn(td, "py-6 text-center text-slate-400")}>
                      Chưa có quán hộ kinh doanh.
                    </td>
                  </tr>
                )}
                {computed.hkdRows.map(({ shop, goods, vat }) => (
                  <tr key={shop.shopUserId} className="even:bg-slate-50/40">
                    <td className={td}>{shop.shopName}</td>
                    <td className={cn(tdNum, goods < 0 && "text-red-600")}>{formatCurrency(goods)}</td>
                    <td className={cn(tdNum, vat < 0 && "text-red-600")}>{formatCurrency(vat)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {computed.hkdRows.length > 0 && (
                  <tr>
                    <td className={tfoot}>Tổng</td>
                    <td className={cn(tfoot, "text-right tabular-nums")}>{formatCurrency(computed.hkdGoodsTotal)}</td>
                    <td className={cn(tfoot, "text-right tabular-nums")}>{formatCurrency(computed.hkdVatTotal)}</td>
                  </tr>
                )}
                <tr>
                  <td className={tfoot} title="Tổng HĐ xuất KH − tổng cột Tổng tiền (chưa VAT) của bảng NCC">
                    Tổng tiền hoá đơn mua ngoài
                  </td>
                  <td
                    colSpan={2}
                    className={cn(tfoot, "text-right tabular-nums", computed.outsidePurchase != null && computed.outsidePurchase < 0 && "text-red-600")}
                  >
                    {computed.outsidePurchase == null ? (
                      <span className="font-normal text-slate-400">Nhập Tổng HĐ xuất KH để tính</span>
                    ) : (
                      formatCurrency(computed.outsidePurchase)
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
