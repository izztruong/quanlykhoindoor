"use client";

import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { ProductQuantityTable, parseQuantityInput } from "@/components/ui/ProductQuantityTable";
import { Select } from "@/components/ui/Select";
import { useBakeryOrderOptions, useCreateBakeryOrder } from "@/hooks/useBakeryOrders";
import { useUserOptions } from "@/hooks/useUsers";
import { ApiError } from "@/lib/api-client";
import { todayForDateInput } from "@/lib/dateRange";
import { useCan } from "@/lib/permissions";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function BakeryOrderFormClient() {
  const router = useRouter();
  const { user, scopeAll } = useCan();
  const createOrder = useCreateBakeryOrder();

  // Tài khoản quán tự đặt cho mình; người có phạm vi mọi quán (admin) phải chọn quán đặt hộ.
  const ordersForSelf = Boolean(user?.isShop) && !scopeAll;
  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: !ordersForSelf });
  const [shopUserId, setShopUserId] = useState("");
  const effectiveShopId = ordersForSelf ? undefined : shopUserId;
  const { data: options, isLoading: optionsLoading } = useBakeryOrderOptions(effectiveShopId, ordersForSelf || Boolean(shopUserId));

  const [supplierId, setSupplierId] = useState("");
  const [deliveryOn, setDeliveryOn] = useState(todayForDateInput());
  const [note, setNote] = useState("");
  // SL và ghi chú theo productId — bày sẵn mọi bánh của tiệm, ô SL trống = không đặt.
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const bakery = options?.bakeries.find((b) => b.supplierId === supplierId);
  const products = bakery?.products ?? [];
  const filledProducts = products.filter((p) => (quantities[p.id] ?? "").trim() !== "");

  function clearLines() {
    setQuantities({});
    setLineNotes({});
  }

  function changeShop(value: string) {
    // Danh sách bánh đặt được phụ thuộc quán, nên đổi quán là phải chọn lại từ đầu.
    setShopUserId(value);
    setSupplierId("");
    clearLines();
  }

  function changeBakery(value: string) {
    setSupplierId(value);
    clearLines();
  }

  function handleSubmit() {
    setError("");
    if (!ordersForSelf && !shopUserId) return setError("Chọn quán đặt");
    if (!supplierId) return setError("Chọn tiệm bánh");
    if (!deliveryOn) return setError("Chọn ngày cần giao");

    const items: { productId: string; orderedQty: number; note?: string }[] = [];
    for (const p of filledProducts) {
      const qty = parseQuantityInput(quantities[p.id]);
      if (qty == null || !Number.isFinite(qty) || qty < 0) return setError(`Số lượng đặt của "${p.name}" không hợp lệ`);
      if (qty > 0) items.push({ productId: p.id, orderedQty: qty, note: lineNotes[p.id]?.trim() || undefined });
    }
    if (items.length === 0) return setError("Cần ít nhất 1 loại bánh có số lượng lớn hơn 0");

    createOrder.mutate(
      {
        shopUserId: effectiveShopId,
        supplierId,
        deliveryOn,
        note: note || undefined,
        items,
      },
      {
        onSuccess: (order) => router.push(`/bakery-orders/${order.id}`),
        onError: (err) => setError(err instanceof ApiError ? err.message : "Đặt bánh thất bại"),
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/bakery-orders" className="self-start text-sm text-indigo-600 hover:underline">
        ← Danh sách order bánh
      </BackToListLink>
      <h1 className="text-xl font-semibold text-slate-800">Đặt bánh</h1>

      <Card>
        <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {!ordersForSelf && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Quán đặt</label>
              <Select value={shopUserId} onChange={(e) => changeShop(e.target.value)}>
                <option value="">Chọn quán</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Tiệm bánh</label>
            <Select value={supplierId} onChange={(e) => changeBakery(e.target.value)} disabled={!options}>
              <option value="">{optionsLoading ? "Đang tải..." : "Chọn tiệm bánh"}</option>
              {options?.bakeries.map((b) => (
                <option key={b.supplierId} value={b.supplierId}>
                  {b.name}
                </option>
              ))}
            </Select>
            {options && options.bakeries.length === 0 && (
              <p className="text-xs text-amber-600">
                Chưa có tiệm bánh nào. Admin cần nối NCC với tài khoản tiệm bánh ở Danh mục → Nhà cung cấp.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Ngày cần giao</label>
            <Input type="date" value={deliveryOn} onChange={(e) => setDeliveryOn(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1 md:col-span-3">
            <label className="text-sm font-medium text-slate-600">Ghi chú</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Không bắt buộc" />
          </div>
        </CardBody>
      </Card>

      {bakery ? (
        // key theo tiệm bánh: đổi tiệm thì ô tìm trong bảng cũng xoá theo.
        <ProductQuantityTable
          key={bakery.supplierId}
          title="Bánh đặt"
          products={products}
          quantities={quantities}
          onQuantityChange={(id, value) => setQuantities((prev) => ({ ...prev, [id]: value }))}
          notes={lineNotes}
          onNoteChange={(id, value) => setLineNotes((prev) => ({ ...prev, [id]: value }))}
          emptyMessage="Tiệm bánh này chưa có bánh nào quán đặt được (cần khai giá ở bảng giá NCC)."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Bánh đặt</CardTitle>
          </CardHeader>
          <CardBody>
            <p className="text-sm text-slate-400">Chọn tiệm bánh trước.</p>
          </CardBody>
        </Card>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center justify-end gap-2">
        {bakery && <span className="mr-1 text-sm text-slate-600">Đã chọn {filledProducts.length} loại bánh</span>}
        <BackToListLink href="/bakery-orders">
          <Button type="button" variant="secondary">
            Huỷ
          </Button>
        </BackToListLink>
        <Button type="button" onClick={handleSubmit} disabled={createOrder.isPending}>
          {createOrder.isPending ? "Đang lưu..." : "Đặt bánh"}
        </Button>
      </div>
    </div>
  );
}
