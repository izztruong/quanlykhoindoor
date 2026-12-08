"use client";

import { DataTable } from "@/components/data-table/DataTable";
import { Pagination } from "@/components/data-table/Pagination";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { useFinishedGoodItems, useProducts } from "@/hooks/useCatalog";
import { useClientPagination } from "@/hooks/useClientPagination";
import { useCreateInternalOrderPair, useDeleteInternalOrderPair, useInternalOrderPairs } from "@/hooks/useInternalOrders";
import { ApiError } from "@/lib/api-client";
import { formatCurrency, labels } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import type { InternalOrderPair } from "@/types";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

/** Loại hàng hoá đi vào Check Cost — khớp `PAIRABLE_PRODUCT_TYPES` bên server. */
const PAIRABLE_PRODUCT_TYPES = new Set(["NVL", "COC_TAKE", "DO_AN_VAT", "BANH"]);

export default function InternalOrderPairsPage() {
  const { can } = useCan();
  const canEdit = can("INTERNAL_ORDER_PAIRS", "EDIT");
  const { data: pairs = [], isLoading } = useInternalOrderPairs();
  const { page, pageSize, pageItems, total, setPage, onPageSizeChange } = useClientPagination(pairs);
  const deletePair = useDeleteInternalOrderPair();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const columns = useMemo<ColumnDef<InternalOrderPair>[]>(
    () => [
      {
        header: "Đồ thành phẩm (bên bán)",
        id: "fg",
        cell: ({ row }) => (
          <span>
            <span className="text-xs text-slate-500">{row.original.finishedGoodItem.code}</span> {row.original.finishedGoodItem.name}
          </span>
        ),
      },
      {
        header: "Hàng hoá (bên mua)",
        id: "product",
        cell: ({ row }) => (
          <span>
            <span className="text-xs text-slate-500">{row.original.product.code}</span> {row.original.product.name}
          </span>
        ),
      },
      { header: "Loại hàng", id: "type", cell: ({ row }) => labels.productType(row.original.product.type) },
      { header: "Đơn vị", id: "unit", cell: ({ row }) => row.original.product.unit.name },
      {
        header: "Giá nội bộ",
        id: "price",
        cell: ({ row }) => {
          const price = Number(row.original.product.costPrice);
          return (
            <span className={`block text-right ${price > 0 ? "" : "text-red-600"}`} title="Giá vốn của hàng hoá — sửa ở danh mục hàng hoá">
              {price > 0 ? formatCurrency(price) : "Chưa có giá vốn"}
            </span>
          );
        },
      },
      ...(canEdit
        ? [
            {
              header: "Xoá",
              id: "actions",
              cell: ({ row }) => (
                <span className="flex justify-center">
                  <button
                    type="button"
                    title="Xoá cặp"
                    disabled={deletePair.isPending}
                    onClick={() => {
                      const p = row.original;
                      if (!confirm(`Xoá cặp "${p.finishedGoodItem.name}" ↔ "${p.product.name}"? Order đã lập vẫn giữ nguyên.`)) return;
                      setError(null);
                      deletePair.mutate(p.id, {
                        onError: (err) => setError(err instanceof ApiError ? err.message : "Xoá cặp thất bại"),
                      });
                    }}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              ),
            } satisfies ColumnDef<InternalOrderPair>,
          ]
        : []),
    ],
    [canEdit, deletePair],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Cặp hàng order nội bộ</h1>
          <p className="text-sm text-slate-500">
            Mỗi cặp nối một đồ thành phẩm của quán bán với một hàng hoá của quán mua (cùng đơn vị). Quán mua chỉ đặt được hàng
            có cặp; khi quán mua bấm &quot;Đã nhận&quot;, phiếu nhập kho tự sinh theo hàng hoá trong cặp. Giá nội bộ = giá vốn của hàng
            hoá, chốt vào order lúc quán bán xác nhận.
          </p>
        </div>
        {canEdit && (
          <Button onClick={() => setAdding(true)} className="shrink-0">
            <Plus size={16} />
            Thêm cặp
          </Button>
        )}
      </div>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Danh sách cặp</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <DataTable columns={columns} data={pageItems} isLoading={isLoading} />
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={onPageSizeChange} />
        </CardBody>
      </Card>

      {adding && (
        <Modal title="Thêm cặp hàng order nội bộ" onClose={() => setAdding(false)}>
          <AddPairForm pairs={pairs} onDone={() => setAdding(false)} />
        </Modal>
      )}
    </div>
  );
}

function AddPairForm({ pairs, onDone }: { pairs: InternalOrderPair[]; onDone: () => void }) {
  const { data: finishedGoods = [] } = useFinishedGoodItems();
  const { data: products = [] } = useProducts({ activeOnly: true });
  const createPair = useCreateInternalOrderPair();
  const [finishedGoodItemId, setFinishedGoodItemId] = useState("");
  const [productId, setProductId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const pairedFg = useMemo(() => new Set(pairs.map((p) => p.finishedGoodItemId)), [pairs]);
  const pairedProduct = useMemo(() => new Set(pairs.map((p) => p.productId)), [pairs]);

  const fgOptions = useMemo(
    () =>
      finishedGoods
        .filter((fg) => fg.category === "THANH_PHAM" && fg.active !== false && !pairedFg.has(fg.id))
        .map((fg) => ({ value: fg.id, label: fg.name, sublabel: `${fg.code} · ${fg.unit.name}`, keywords: fg.code })),
    [finishedGoods, pairedFg],
  );
  const selectedFg = finishedGoods.find((fg) => fg.id === finishedGoodItemId);

  // Chọn đồ thành phẩm trước thì chỉ hiện hàng hoá cùng đơn vị — server cũng chặn khác đơn vị.
  const productOptions = useMemo(
    () =>
      products
        .filter((p) => PAIRABLE_PRODUCT_TYPES.has(p.type) && !pairedProduct.has(p.id))
        .filter((p) => !selectedFg || p.unitId === selectedFg.unitId)
        .map((p) => ({
          value: p.id,
          label: p.name,
          sublabel: `${p.code} · ${labels.productType(p.type)} · ${p.unit.name} · ${formatCurrency(Number(p.costPrice))}`,
          keywords: p.code,
        })),
    [products, pairedProduct, selectedFg],
  );

  function submit() {
    setError(null);
    if (!finishedGoodItemId || !productId) {
      setError("Chọn đủ đồ thành phẩm và hàng hoá");
      return;
    }
    createPair.mutate(
      { finishedGoodItemId, productId },
      {
        onSuccess: onDone,
        onError: (err) => setError(err instanceof ApiError ? err.message : "Thêm cặp thất bại"),
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-slate-700">Đồ thành phẩm (bên bán)</label>
        <SearchSelect
          options={fgOptions}
          value={finishedGoodItemId}
          onChange={(v) => {
            setFinishedGoodItemId(v);
            setProductId("");
          }}
          placeholder="Chọn đồ thành phẩm nhóm Thành phẩm…"
          emptyText="Không còn đồ thành phẩm nào chưa có cặp"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-slate-700">Hàng hoá (bên mua)</label>
        <SearchSelect
          options={productOptions}
          value={productId}
          onChange={setProductId}
          placeholder="Chọn hàng hoá…"
          emptyText={selectedFg ? `Không có hàng hoá đơn vị "${selectedFg.unit.name}" chưa có cặp` : "Không có hàng hoá khớp"}
        />
        <p className="text-xs text-slate-500">
          Chỉ hàng loại NVL, Cốc take, Đồ ăn vặt, Bánh. Giá vốn của hàng hoá là giá nội bộ — loại hàng quyết định doanh thu bên bán
          vào nhóm nào trong Check Cost.
        </p>
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Huỷ
        </Button>
        <Button onClick={submit} disabled={createPair.isPending}>
          {createPair.isPending ? "Đang lưu…" : "Thêm cặp"}
        </Button>
      </div>
    </div>
  );
}
