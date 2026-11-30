import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Text } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { DateTimeField } from "@/components/ui/DateTimeField";
import { Input } from "@/components/ui/Input";
import { ProductQuantityList, parseQuantityInput } from "@/components/ui/ProductQuantityList";
import { Screen } from "@/components/ui/Screen";
import { Select } from "@/components/ui/Select";
import { useBakeryOrderOptions, useCreateBakeryOrder } from "@/hooks/useBakeryOrders";
import { useUserOptions } from "@/hooks/useUsers";
import { dateOnlyToDate, dateToDateOnly } from "@/lib/dateOnly";
import { todayDateKey } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";

/** Đặt bánh — bản mobile của BakeryOrderFormClient bên web. */
export default function NewBakeryOrderScreen() {
  const router = useRouter();
  const { user, scopeAll } = useCan();
  const createOrder = useCreateBakeryOrder();

  // Tài khoản quán tự đặt cho mình; người có phạm vi mọi quán (admin) phải chọn quán đặt hộ.
  const ordersForSelf = Boolean(user?.isShop) && !scopeAll;
  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: !ordersForSelf });
  const [shopUserId, setShopUserId] = useState("");
  const effectiveShopId = ordersForSelf ? undefined : shopUserId;
  const { data: options, isLoading: optionsLoading } = useBakeryOrderOptions(
    effectiveShopId,
    ordersForSelf || Boolean(shopUserId),
  );

  const [supplierId, setSupplierId] = useState("");
  const [deliveryOn, setDeliveryOn] = useState(todayDateKey());
  const [note, setNote] = useState("");
  // SL và ghi chú theo productId — bày sẵn mọi bánh của tiệm, ô SL trống = không đặt.
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});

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

  function submit() {
    const fail = (message: string) => Alert.alert("Thiếu thông tin", message);
    if (!ordersForSelf && !shopUserId) return fail("Chọn quán đặt.");
    if (!supplierId) return fail("Chọn tiệm bánh.");

    const items: { productId: string; orderedQty: number; note?: string }[] = [];
    for (const p of filledProducts) {
      const qty = parseQuantityInput(quantities[p.id]);
      if (qty == null || !Number.isFinite(qty) || qty < 0) return fail(`Số lượng đặt của "${p.name}" không hợp lệ.`);
      if (qty > 0) items.push({ productId: p.id, orderedQty: qty, note: lineNotes[p.id]?.trim() || undefined });
    }
    if (items.length === 0) return fail("Cần ít nhất 1 loại bánh có số lượng lớn hơn 0.");

    createOrder.mutate(
      {
        shopUserId: effectiveShopId,
        supplierId,
        deliveryOn,
        note: note.trim() || undefined,
        items,
      },
      { onSuccess: (order) => router.replace(`/bakery-orders/${order.id}`) },
    );
  }

  const bakeryHint =
    options && options.bakeries.length === 0
      ? "Chưa có tiệm bánh nào. Admin cần nối NCC với tài khoản tiệm bánh ở Danh mục → Nhà cung cấp."
      : bakery && products.length === 0
        ? "Tiệm bánh này chưa có bánh nào quán đặt được (cần khai giá ở bảng giá NCC)."
        : null;

  return (
    <>
      <Stack.Screen options={{ title: "Đặt bánh" }} />
      <Screen>
        <Card>
          <CardBody style={styles.headerCard}>
            {!ordersForSelf ? (
              <Select
                label="Quán đặt"
                required
                value={shopUserId}
                onChange={changeShop}
                options={shops.map((s) => ({ value: s.id, label: s.name }))}
              />
            ) : null}
            <Select
              label="Tiệm bánh"
              required
              value={supplierId}
              onChange={changeBakery}
              disabled={!options}
              placeholder={
                optionsLoading ? "Đang tải..." : ordersForSelf || shopUserId ? "Chọn tiệm bánh" : "Chọn quán trước"
              }
              options={(options?.bakeries ?? []).map((b) => ({ value: b.supplierId, label: b.name }))}
              searchable={false}
            />
            {bakeryHint ? <Text style={styles.warn}>{bakeryHint}</Text> : null}
            <DateTimeField
              label="Ngày cần giao"
              required
              dateOnly
              value={dateOnlyToDate(deliveryOn)}
              onChange={(date) => setDeliveryOn(dateToDateOnly(date))}
            />
            <Input label="Ghi chú" value={note} onChangeText={setNote} placeholder="Không bắt buộc" multiline />
          </CardBody>
        </Card>

        {bakery && products.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Bánh đặt</CardTitle>
              <Text style={styles.muted}>
                {filledProducts.length > 0 ? `Đã nhập ${filledProducts.length}/${products.length}` : `${products.length} loại`}
              </Text>
            </CardHeader>
            {/* key theo tiệm bánh: đổi tiệm thì ô tìm cũng xoá theo. */}
            <ProductQuantityList
              key={bakery.supplierId}
              products={products}
              quantities={quantities}
              onQuantityChange={(id, value) => setQuantities((prev) => ({ ...prev, [id]: value }))}
              notes={lineNotes}
              onNoteChange={(id, value) => setLineNotes((prev) => ({ ...prev, [id]: value }))}
            />
          </Card>
        ) : null}

        {bakery ? <Text style={styles.summary}>Đã chọn {filledProducts.length} loại bánh</Text> : null}
        <Button title="Đặt bánh" fullWidth loading={createOrder.isPending} onPress={submit} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  headerCard: { gap: spacing.lg, paddingTop: spacing.lg },
  muted: { fontSize: fontSize.sm, color: colors.textMuted },
  summary: { fontSize: fontSize.sm, color: colors.textMuted, textAlign: "center" },
  warn: { fontSize: fontSize.xs, color: colors.warning },
});
