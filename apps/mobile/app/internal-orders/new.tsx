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
import { useCreateInternalOrder, useInternalOrderOptions } from "@/hooks/useInternalOrders";
import { useUserOptions } from "@/hooks/useUsers";
import { dateOnlyToDate, dateToDateOnly } from "@/lib/dateOnly";
import { todayDateKey } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";

/** Đặt hàng nội bộ — bản mobile của InternalOrderFormClient bên web. */
export default function NewInternalOrderScreen() {
  const router = useRouter();
  const { user, scopeAll } = useCan();
  const createOrder = useCreateInternalOrder();

  // Tài khoản quán tự đặt cho mình; người có phạm vi mọi quán (admin) phải chọn quán đặt hộ.
  const ordersForSelf = Boolean(user?.isShop) && !scopeAll;
  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: !ordersForSelf });
  const [buyerUserId, setBuyerUserId] = useState("");
  const effectiveBuyerId = ordersForSelf ? undefined : buyerUserId;
  const { data: options, isLoading: optionsLoading } = useInternalOrderOptions(
    effectiveBuyerId,
    ordersForSelf || Boolean(buyerUserId),
  );

  const [sellerUserId, setSellerUserId] = useState("");
  const [deliveryOn, setDeliveryOn] = useState(todayDateKey());
  const [note, setNote] = useState("");
  // SL và ghi chú theo productId — bày sẵn mọi hàng của quán bán, ô SL trống = không đặt.
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});

  const seller = options?.sellers.find((s) => s.sellerUserId === sellerUserId);
  const products = seller?.products ?? [];
  const filledProducts = products.filter((p) => (quantities[p.id] ?? "").trim() !== "");

  function clearLines() {
    setQuantities({});
    setLineNotes({});
  }

  function changeBuyer(value: string) {
    // Quán bán đặt được phụ thuộc quán mua (không tự bán cho mình), nên đổi quán là chọn lại từ đầu.
    setBuyerUserId(value);
    setSellerUserId("");
    clearLines();
  }

  function changeSeller(value: string) {
    setSellerUserId(value);
    clearLines();
  }

  function submit() {
    const fail = (message: string) => Alert.alert("Thiếu thông tin", message);
    if (!ordersForSelf && !buyerUserId) return fail("Chọn quán đặt.");
    if (!sellerUserId) return fail("Chọn quán bán.");

    const items: { productId: string; orderedQty: number; note?: string }[] = [];
    for (const p of filledProducts) {
      const qty = parseQuantityInput(quantities[p.id]);
      if (qty == null || !Number.isFinite(qty) || qty < 0) return fail(`Số lượng đặt của "${p.name}" không hợp lệ.`);
      if (qty > 0) items.push({ productId: p.id, orderedQty: qty, note: lineNotes[p.id]?.trim() || undefined });
    }
    if (items.length === 0) return fail("Cần ít nhất 1 hàng có số lượng lớn hơn 0.");

    createOrder.mutate(
      { buyerUserId: effectiveBuyerId, sellerUserId, deliveryOn, note: note.trim() || undefined, items },
      { onSuccess: (order) => router.replace(`/internal-orders/${order.id}`) },
    );
  }

  const sellerHint =
    options && options.sellers.length === 0
      ? "Chưa có hàng nào đặt nội bộ được. Admin cần khai cặp ở Quản trị → Cặp hàng order nội bộ (trên web), và gán đồ thành phẩm vào menu quán bán."
      : null;

  return (
    <>
      <Stack.Screen options={{ title: "Đặt hàng nội bộ" }} />
      <Screen>
        <Card>
          <CardBody style={styles.headerCard}>
            {!ordersForSelf ? (
              <Select
                label="Quán đặt (mua)"
                required
                value={buyerUserId}
                onChange={changeBuyer}
                options={shops.map((s) => ({ value: s.id, label: s.name }))}
              />
            ) : null}
            <Select
              label="Quán bán"
              required
              value={sellerUserId}
              onChange={changeSeller}
              disabled={!options}
              placeholder={optionsLoading ? "Đang tải..." : ordersForSelf || buyerUserId ? "Chọn quán bán" : "Chọn quán đặt trước"}
              options={(options?.sellers ?? []).map((s) => ({ value: s.sellerUserId, label: s.name }))}
              searchable={false}
            />
            {sellerHint ? <Text style={styles.warn}>{sellerHint}</Text> : null}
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

        {seller && products.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Hàng đặt</CardTitle>
              <Text style={styles.muted}>
                {filledProducts.length > 0 ? `Đã nhập ${filledProducts.length}/${products.length}` : `${products.length} loại`}
              </Text>
            </CardHeader>
            {/* key theo quán bán: đổi quán thì ô tìm cũng xoá theo. */}
            <ProductQuantityList
              key={seller.sellerUserId}
              products={products}
              quantities={quantities}
              onQuantityChange={(id, value) => setQuantities((prev) => ({ ...prev, [id]: value }))}
              notes={lineNotes}
              onNoteChange={(id, value) => setLineNotes((prev) => ({ ...prev, [id]: value }))}
            />
          </Card>
        ) : null}

        {seller ? <Text style={styles.summary}>Đã chọn {filledProducts.length} hàng</Text> : null}
        <Button title="Đặt hàng" fullWidth loading={createOrder.isPending} onPress={submit} />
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
