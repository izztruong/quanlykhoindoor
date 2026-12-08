"use client";

import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { ProductQuantityTable, parseQuantityInput } from "@/components/ui/ProductQuantityTable";
import { Select } from "@/components/ui/Select";
import { useCreateInternalOrder, useInternalOrderOptions } from "@/hooks/useInternalOrders";
import { useUserOptions } from "@/hooks/useUsers";
import { ApiError } from "@/lib/api-client";
import { todayForDateInput } from "@/lib/dateRange";
import { useCan } from "@/lib/permissions";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function InternalOrderFormClient() {
  const router = useRouter();
  const { user, scopeAll } = useCan();
  const createOrder = useCreateInternalOrder();

  // Tài khoản quán tự đặt cho mình; người có phạm vi mọi quán (admin) phải chọn quán đặt hộ.
  const ordersForSelf = Boolean(user?.isShop) && !scopeAll;
  const { data: shops = [] } = useUserOptions({ scope: "shop", enabled: !ordersForSelf });
  const [buyerUserId, setBuyerUserId] = useState("");
  const effectiveBuyerId = ordersForSelf ? undefined : buyerUserId;
  const { data: options, isLoading: optionsLoading } = useInternalOrderOptions(effectiveBuyerId, ordersForSelf || Boolean(buyerUserId));

  const [sellerUserId, setSellerUserId] = useState("");
  const [deliveryOn, setDeliveryOn] = useState(todayForDateInput());
  const [note, setNote] = useState("");
  // SL và ghi chú theo productId — bày sẵn mọi hàng của quán bán, ô SL trống = không đặt.
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const seller = options?.sellers.find((s) => s.sellerUserId === sellerUserId);
  const products = seller?.products ?? [];
  const filledProducts = products.filter((p) => (quantities[p.id] ?? "").trim() !== "");

  function clearLines() {
    setQuantities({});
    setLineNotes({});
  }

  function changeBuyer(value: string) {
    // Danh sách quán bán phụ thuộc quán mua (không tự bán cho mình), nên đổi quán là chọn lại từ đầu.
    setBuyerUserId(value);
    setSellerUserId("");
    clearLines();
  }

  function changeSeller(value: string) {
    setSellerUserId(value);
    clearLines();
  }

  function handleSubmit() {
    setError("");
    if (!ordersForSelf && !buyerUserId) return setError("Chọn quán đặt");
    if (!sellerUserId) return setError("Chọn quán bán");
    if (!deliveryOn) return setError("Chọn ngày cần giao");

    const items: { productId: string; orderedQty: number; note?: string }[] = [];
    for (const p of filledProducts) {
      const qty = parseQuantityInput(quantities[p.id]);
      if (qty == null || !Number.isFinite(qty) || qty < 0) return setError(`Số lượng đặt của "${p.name}" không hợp lệ`);
      if (qty > 0) items.push({ productId: p.id, orderedQty: qty, note: lineNotes[p.id]?.trim() || undefined });
    }
    if (items.length === 0) return setError("Cần ít nhất 1 hàng có số lượng lớn hơn 0");

    createOrder.mutate(
      { buyerUserId: effectiveBuyerId, sellerUserId, deliveryOn, note: note || undefined, items },
      {
        onSuccess: (order) => router.push(`/internal-orders/${order.id}`),
        onError: (err) => setError(err instanceof ApiError ? err.message : "Đặt hàng thất bại"),
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/internal-orders" className="self-start text-sm text-indigo-600 hover:underline">
        ← Danh sách order nội bộ
      </BackToListLink>
      <h1 className="text-xl font-semibold text-slate-800">Đặt hàng nội bộ</h1>

      <Card>
        <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {!ordersForSelf && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Quán đặt (mua)</label>
              <Select value={buyerUserId} onChange={(e) => changeBuyer(e.target.value)}>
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
            <label className="text-sm font-medium text-slate-600">Quán bán</label>
            <Select value={sellerUserId} onChange={(e) => changeSeller(e.target.value)} disabled={!options}>
              <option value="">{optionsLoading ? "Đang tải..." : "Chọn quán bán"}</option>
              {options?.sellers.map((s) => (
                <option key={s.sellerUserId} value={s.sellerUserId}>
                  {s.name}
                </option>
              ))}
            </Select>
            {options && options.sellers.length === 0 && (
              <p className="text-xs text-amber-600">
                Chưa có hàng nào đặt nội bộ được. Admin cần khai cặp ở Quản trị → Cặp hàng order nội bộ, và gán đồ thành phẩm vào menu
                quán bán.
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

      {seller ? (
        // key theo quán bán: đổi quán thì ô tìm trong bảng cũng xoá theo.
        <ProductQuantityTable
          key={seller.sellerUserId}
          title="Hàng đặt"
          products={products}
          quantities={quantities}
          onQuantityChange={(id, value) => setQuantities((prev) => ({ ...prev, [id]: value }))}
          notes={lineNotes}
          onNoteChange={(id, value) => setLineNotes((prev) => ({ ...prev, [id]: value }))}
          emptyMessage="Quán này chưa có hàng nào đặt nội bộ được."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Hàng đặt</CardTitle>
          </CardHeader>
          <CardBody>
            <p className="text-sm text-slate-400">Chọn quán bán trước.</p>
          </CardBody>
        </Card>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center justify-end gap-2">
        {seller && <span className="mr-1 text-sm text-slate-600">Đã chọn {filledProducts.length} hàng</span>}
        <BackToListLink href="/internal-orders">
          <Button type="button" variant="secondary">
            Huỷ
          </Button>
        </BackToListLink>
        <Button type="button" onClick={handleSubmit} disabled={createOrder.isPending}>
          {createOrder.isPending ? "Đang lưu..." : "Đặt hàng"}
        </Button>
      </div>
    </div>
  );
}
