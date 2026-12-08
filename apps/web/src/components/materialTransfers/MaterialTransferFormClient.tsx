"use client";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useFinishedGoodItems, useProducts, useSuppliers } from "@/hooks/useCatalog";
import { useCreateMaterialTransfer, useUpdateMaterialTransfer } from "@/hooks/useMaterialTransfers";
import { useProductSupplierPrices } from "@/hooks/useProductSupplierPrices";
import { useUserOptions } from "@/hooks/useUsers";
import { ApiError } from "@/lib/api-client";
import { useCan } from "@/lib/permissions";
import { nowForDatetimeLocal, toDatetimeLocal } from "@/lib/dateRange";
import { filterSuggestions } from "@/lib/searchSuggestions";
import type { FinishedGoodItem, MaterialTransfer, Product } from "@/types";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

interface MaterialRow {
  productId: string;
  product: Product;
  wholeQuantity: string;
  looseQuantity: string;
  supplierId: string;
  costPrice: string;
  note: string;
}

function toMaterialRows(transfer?: MaterialTransfer): MaterialRow[] {
  return (transfer?.items ?? []).map((it) => ({
    productId: it.productId,
    product: it.product,
    wholeQuantity: it.wholeQuantity != null ? String(Number(it.wholeQuantity)) : "",
    looseQuantity: it.looseQuantity != null ? String(Number(it.looseQuantity)) : "",
    supplierId: it.supplierId ?? "",
    costPrice: it.costPrice != null ? String(Number(it.costPrice)) : "",
    note: it.note ?? "",
  }));
}

interface FinishedRow {
  finishedGoodItemId: string;
  item: FinishedGoodItem;
  quantity: string;
  note: string;
}

function toFinishedRows(transfer?: MaterialTransfer): FinishedRow[] {
  return (transfer?.finishedItems ?? []).map((it) => ({
    finishedGoodItemId: it.finishedGoodItemId,
    item: it.finishedGoodItem,
    quantity: String(Number(it.quantity)),
    note: it.note ?? "",
  }));
}

interface MaterialTransferFormClientProps {
  /** Phiếu hiện có — truyền vào để vào chế độ sửa; để trống là tạo mới. */
  existing?: MaterialTransfer;
}

export function MaterialTransferFormClient({ existing }: MaterialTransferFormClientProps) {
  const isEdit = Boolean(existing);
  const router = useRouter();
  const { user: currentUser, scopeAll } = useCan();
  const { data: users = [] } = useUserOptions();
  const { data: products = [] } = useProducts({ activeOnly: true });
  const { data: suppliers = [] } = useSuppliers();
  const { data: prices = [] } = useProductSupplierPrices();
  const createTransfer = useCreateMaterialTransfer();
  const updateTransfer = useUpdateMaterialTransfer(existing?.id ?? "");

  const [fromUserId, setFromUserId] = useState(existing?.fromUserId ?? "");
  const [toUserId, setToUserId] = useState(existing?.toUserId ?? "");
  const [transferAt, setTransferAt] = useState(() => (existing ? toDatetimeLocal(existing.transferAt) : nowForDatetimeLocal()));
  const [note, setNote] = useState(existing?.note ?? "");
  const [rows, setRows] = useState<MaterialRow[]>(() => toMaterialRows(existing));
  const [finishedRows, setFinishedRows] = useState<FinishedRow[]>(() => toFinishedRows(existing));
  const [finishedSearch, setFinishedSearch] = useState("");
  // Menu của QUÁN GỬI — server chốt theo quán gửi (tài khoản quán thì server tự ép về quán mình).
  // Chỉ nhóm THANH_PHAM: món khác không có trong phiếu kiểm nên Check Cost của quán nhận sẽ lệch.
  const { data: finishedGoodItems = [] } = useFinishedGoodItems({ shopUserId: fromUserId || undefined });

  // Không có phạm vi mọi quán thì phiếu buộc phải có quán mình ở một đầu — điền sẵn đầu GỬI (hướng
  // hay gặp) khi form còn trống, vẫn đổi sang đầu nhận được. Server chốt lại luật này.
  // Gán state ngay trong thân component (mẫu React khuyến nghị; repo bật rule react-hooks/set-state-in-effect).
  if (!scopeAll && currentUser && !fromUserId && !toUserId) setFromUserId(currentUser.id);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const rowIds = useMemo(() => new Set(rows.map((r) => r.productId)), [rows]);
  const suggestions = useMemo(() => filterSuggestions(products, rowIds, search), [search, products, rowIds]);
  const finishedRowIds = useMemo(() => new Set(finishedRows.map((r) => r.finishedGoodItemId)), [finishedRows]);
  // Món đã có trên phiếu thì giữ object món của nó (toFinishedRows) nên vẫn hiện và sửa được dù đã ngừng dùng.
  const finishedSuggestions = useMemo(
    () =>
      filterSuggestions(
        finishedGoodItems.filter((f) => f.category === "THANH_PHAM" && f.active !== false),
        finishedRowIds,
        finishedSearch,
      ),
    [finishedSearch, finishedGoodItems, finishedRowIds],
  );

  function addFinishedRow(item: FinishedGoodItem) {
    setFinishedRows((prev) =>
      prev.some((r) => r.finishedGoodItemId === item.id) ? prev : [...prev, { finishedGoodItemId: item.id, item, quantity: "", note: "" }],
    );
    setFinishedSearch("");
  }

  function updateFinishedRow(finishedGoodItemId: string, patch: Partial<FinishedRow>) {
    setFinishedRows((prev) => prev.map((r) => (r.finishedGoodItemId === finishedGoodItemId ? { ...r, ...patch } : r)));
  }

  function removeFinishedRow(finishedGoodItemId: string) {
    setFinishedRows((prev) => prev.filter((r) => r.finishedGoodItemId !== finishedGoodItemId));
  }

  function addRow(product: Product) {
    setRows((prev) =>
      prev.some((r) => r.productId === product.id)
        ? prev
        : [...prev, { productId: product.id, product, wholeQuantity: "", looseQuantity: "", supplierId: "", costPrice: "", note: "" }],
    );
    setSearch("");
  }

  function updateRow(productId: string, patch: Partial<MaterialRow>) {
    setRows((prev) => prev.map((r) => (r.productId === productId ? { ...r, ...patch } : r)));
  }

  function setRowSupplier(row: MaterialRow, supplierId: string) {
    const price = prices.find((p) => p.productId === row.productId && p.supplierId === supplierId);
    updateRow(row.productId, price ? { supplierId, costPrice: String(price.exportPrice) } : { supplierId });
  }

  function suppliersForProduct(productId: string) {
    const supplierIds = new Set(prices.filter((p) => p.productId === productId).map((p) => p.supplierId));
    return suppliers.filter((s) => supplierIds.has(s.id));
  }

  function removeRow(productId: string) {
    setRows((prev) => prev.filter((r) => r.productId !== productId));
  }

  function handleSubmit() {
    setError(null);
    if (!fromUserId || !toUserId) {
      setError("Vui lòng chọn quán gửi và quán nhận.");
      return;
    }
    if (fromUserId === toUserId) {
      setError("Quán gửi và quán nhận phải khác nhau.");
      return;
    }
    if (!scopeAll && fromUserId !== currentUser?.id && toUserId !== currentUser?.id) {
      setError("Bạn chỉ lập được phiếu điều chuyển có quán của mình ở một đầu.");
      return;
    }
    const items = rows
      .filter((r) => r.wholeQuantity !== "" || r.looseQuantity !== "")
      .map((r) => ({
        productId: r.productId,
        wholeQuantity: r.wholeQuantity !== "" ? Number(r.wholeQuantity) : undefined,
        looseQuantity: r.looseQuantity !== "" ? Number(r.looseQuantity) : undefined,
        supplierId: r.supplierId || undefined,
        costPrice: r.costPrice !== "" ? Number(r.costPrice) : undefined,
        note: r.note || undefined,
      }));

    const finishedItems = finishedRows
      .filter((r) => r.quantity !== "" && !Number.isNaN(Number(r.quantity)))
      .map((r) => ({
        finishedGoodItemId: r.finishedGoodItemId,
        quantity: Number(r.quantity),
        note: r.note || undefined,
      }));

    if (items.length === 0 && finishedItems.length === 0) {
      setError("Vui lòng thêm ít nhất 1 dòng nguyên liệu hoặc đồ thành phẩm.");
      return;
    }

    const payload = {
      fromUserId,
      toUserId,
      transferAt: transferAt ? new Date(transferAt).toISOString() : undefined,
      note: note || undefined,
      items,
      finishedItems,
    };

    if (isEdit && existing) {
      updateTransfer.mutate(payload, {
        onSuccess: (updated) => {
          if (updated.affectedCostChecks.length > 0) {
            const codes = updated.affectedCostChecks.map((c) => c.code).join(", ");
            router.push(`/material-transfers/${existing.id}`);
            alert(
              `Đã lưu phiếu. Phiếu này đã được dùng để tính các phiếu Check Cost sau — số liệu các phiếu đó CHƯA được cập nhật, vui lòng tạo lại nếu cần: ${codes}`,
            );
            return;
          }
          router.push(`/material-transfers/${existing.id}`);
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : "Lưu phiếu điều chuyển thất bại"),
      });
      return;
    }

    createTransfer.mutate(payload, {
      onSuccess: (created) => router.push(`/material-transfers/${created.id}`),
      onError: (err) => setError(err instanceof ApiError ? err.message : "Lưu phiếu điều chuyển thất bại"),
    });
  }

  const isPending = isEdit ? updateTransfer.isPending : createTransfer.isPending;
  const backHref = isEdit && existing ? `/material-transfers/${existing.id}` : "/material-transfers";

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href={backHref} className="self-start text-sm text-indigo-600 hover:underline">
          ← {isEdit ? "Chi tiết phiếu điều chuyển" : "Danh sách phiếu điều chuyển"}
        </Link>
        <h1 className="mt-2 text-xl font-semibold text-slate-800">{isEdit ? `Sửa phiếu ${existing?.code}` : "Tạo phiếu điều chuyển"}</h1>
        <p className="text-sm text-slate-500">
          Chuyển nguyên liệu và đồ thành phẩm trực tiếp giữa 2 quán, không qua kho trung tâm. NCC/giá vốn không bắt buộc — chỉ
          để tham khảo sau này.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Thông tin chung</CardTitle>
        </CardHeader>
        <CardBody className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Quán gửi</label>
            <Select value={fromUserId} onChange={(e) => setFromUserId(e.target.value)}>
              <option value="">Chọn quán gửi</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Quán nhận</label>
            <Select value={toUserId} onChange={(e) => setToUserId(e.target.value)}>
              <option value="">Chọn quán nhận</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Thời gian điều chuyển</label>
            <Input type="datetime-local" value={transferAt} onChange={(e) => setTransferAt(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1 md:col-span-3">
            <label className="text-sm font-medium text-slate-600">Ghi chú</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (không bắt buộc)" />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nguyên liệu điều chuyển</CardTitle>
        </CardHeader>
        <CardBody className="flex flex-col gap-3">
          <div className="relative w-72">
            <Input placeholder="Nhập mã/tên và chọn" value={search} onChange={(e) => setSearch(e.target.value)} />
            {suggestions.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg">
                {suggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addRow(p)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="text-slate-700">{p.name}</span>
                    <span className="text-xs text-slate-400">{p.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {rows.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có nguyên liệu nào được chọn</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-medium uppercase text-slate-500">
                  <th className="border border-slate-200 px-3 py-2">Nguyên liệu</th>
                  <th className="border border-slate-200 px-3 py-2">SL chẵn</th>
                  <th className="border border-slate-200 px-3 py-2">SL lẻ</th>
                  <th className="border border-slate-200 px-3 py-2">NCC (tuỳ chọn)</th>
                  <th className="border border-slate-200 px-3 py-2">Giá vốn</th>
                  <th className="border border-slate-200 px-3 py-2">Ghi chú</th>
                  <th className="border border-slate-200 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.productId}>
                    <td className="border border-slate-200 px-3 py-2">
                      {row.product.name}
                      <div className="text-xs text-slate-400">{row.product.unit?.name}</div>
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <Input
                        type="number"
                        step="0.001"
                        min="0"
                        className="h-8 w-24"
                        value={row.wholeQuantity}
                        onChange={(e) => updateRow(row.productId, { wholeQuantity: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            step="0.001"
                            min="0"
                            className="h-8 w-24"
                            value={row.looseQuantity}
                            onChange={(e) => updateRow(row.productId, { looseQuantity: e.target.value })}
                          />
                          {row.product.recipeUnit?.name && <span className="text-xs text-slate-400">{row.product.recipeUnit.name}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <Select className="h-8 w-36" value={row.supplierId} onChange={(e) => setRowSupplier(row, e.target.value)}>
                        <option value="">Không chọn</option>
                        {suppliersForProduct(row.productId).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        className="h-8 w-24"
                        value={row.costPrice}
                        onChange={(e) => updateRow(row.productId, { costPrice: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <Input className="h-8 w-40" value={row.note} onChange={(e) => updateRow(row.productId, { note: e.target.value })} />
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => removeRow(row.productId)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Đồ thành phẩm điều chuyển</CardTitle>
        </CardHeader>
        <CardBody className="flex flex-col gap-3">
          <div className="relative w-72">
            <Input placeholder="Nhập mã/tên và chọn" value={finishedSearch} onChange={(e) => setFinishedSearch(e.target.value)} />
            {finishedSuggestions.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg">
                {finishedSuggestions.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => addFinishedRow(f)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="text-slate-700">{f.name}</span>
                    <span className="text-xs text-slate-400">{f.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {finishedRows.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có đồ thành phẩm nào được chọn</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-medium uppercase text-slate-500">
                  <th className="border border-slate-200 px-3 py-2">Đồ thành phẩm</th>
                  <th className="border border-slate-200 px-3 py-2">Đơn vị</th>
                  <th className="border border-slate-200 px-3 py-2">Số lượng</th>
                  <th className="border border-slate-200 px-3 py-2">Ghi chú</th>
                  <th className="border border-slate-200 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {finishedRows.map((row) => (
                  <tr key={row.finishedGoodItemId}>
                    <td className="border border-slate-200 px-3 py-2">
                      {row.item.name}
                      <div className="text-xs text-slate-400">{row.item.code}</div>
                    </td>
                    <td className="border border-slate-200 px-3 py-2">{row.item.unit?.name}</td>
                    <td className="border border-slate-200 px-3 py-2">
                      <Input
                        type="number"
                        step="0.001"
                        min="0"
                        className="h-8 w-28"
                        value={row.quantity}
                        onChange={(e) => updateFinishedRow(row.finishedGoodItemId, { quantity: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <Input
                        className="h-8 w-40"
                        value={row.note}
                        onChange={(e) => updateFinishedRow(row.finishedGoodItemId, { note: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-200 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => removeFinishedRow(row.finishedGoodItemId)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-slate-500">Chỉ đồ pha sẵn (nhóm Thành phẩm) trong menu của quán gửi.</p>
        </CardBody>
      </Card>

      {/* Gom lời nhắc cân cả vỏ thành MỘT dòng ở cuối phiếu thay vì lặp ở từng dòng hàng
          hoá có vỏ. Người nhập chỉ cần biết quy tắc chung, còn trừ bao nhiêu gam thì server tự
          xử lý (subtractTareWeight), không phải thứ họ cần nhớ lúc đang cân. */}
      <p className="text-sm text-amber-600">{isEdit ? "SL lẻ đang hiện đã trừ vỏ. Dòng nào sửa SL lẻ thì gõ số cân cả vỏ." : "Cân cả vỏ"}</p>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button onClick={handleSubmit} disabled={isPending}>
          {isPending ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Lưu phiếu điều chuyển"}
        </Button>
      </div>
    </div>
  );
}
