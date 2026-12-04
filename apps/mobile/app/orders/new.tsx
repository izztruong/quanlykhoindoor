import { Stack, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, StyleSheet, Text } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { GroupSection } from "@/components/ui/GroupSection";
import { Input } from "@/components/ui/Input";
import { ProductQuantityList, parseQuantityInput } from "@/components/ui/ProductQuantityList";
import { Screen } from "@/components/ui/Screen";
import { useProducts } from "@/hooks/useCatalog";
import { useCreateSalesOrder } from "@/hooks/useSalesOrders";
import { colors, fontSize, spacing } from "@/lib/theme";
import type { Product, ProductType } from "@/types";

/** Cùng 6 loại và cùng thứ tự với phiếu kiểm quán. */
const PRODUCT_TYPE_GROUPS: { key: ProductType; label: string }[] = [
  { key: "NVL", label: "Nguyên vật liệu" },
  { key: "NVL_TIEU_HAO", label: "Nguyên vật liệu tiêu hao" },
  { key: "COC_TAKE", label: "Cốc & ống hút" },
  { key: "BANH", label: "Bánh" },
  { key: "DO_AN_VAT", label: "Đồ ăn vặt" },
  { key: "DUNG_CU", label: "Dụng cụ" },
  { key: "KHAC", label: "Khác" },
];

/** Tạo đơn hàng — bày sẵn mọi hàng theo loại như phiếu kiểm quán; ô SL trống = không đặt. */
export default function NewOrderScreen() {
  const router = useRouter();
  const { data: products = [], isLoading } = useProducts({ activeOnly: true });
  const createOrder = useCreateSalesOrder();

  const [note, setNote] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  // Một nhóm mở một lúc — mở hết thì hàng trăm ô nhập cùng mounted, cuộn giật.
  const [openGroup, setOpenGroup] = useState<ProductType | null>("NVL");

  // Nhóm hàng trước rồi tới tên — hàng cùng nhóm nằm liền nhau, giống phiếu kiểm quán.
  const productsByType = useMemo(() => {
    const map = new Map<ProductType, Product[]>();
    for (const p of products) {
      const list = map.get(p.type) ?? [];
      list.push(p);
      map.set(p.type, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.productGroup?.name ?? "").localeCompare(b.productGroup?.name ?? "") || a.name.localeCompare(b.name));
    }
    return map;
  }, [products]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const filledIds = Object.keys(quantities).filter((id) => productById.has(id) && (quantities[id] ?? "").trim() !== "");

  function setQuantity(productId: string, value: string) {
    setQuantities((prev) => ({ ...prev, [productId]: value }));
  }

  function filledCount(list: Product[]) {
    return list.filter((p) => (quantities[p.id] ?? "").trim() !== "").length;
  }

  function submit() {
    const items: { productId: string; quantity: number }[] = [];
    for (const id of filledIds) {
      const quantity = parseQuantityInput(quantities[id]);
      if (quantity == null || !Number.isFinite(quantity) || quantity < 0) {
        Alert.alert("Số lượng chưa hợp lệ", `Kiểm tra lại số lượng của "${productById.get(id)?.name}".`);
        return;
      }
      if (quantity > 0) items.push({ productId: id, quantity });
    }
    if (items.length === 0) {
      Alert.alert("Thiếu thông tin", "Cần ít nhất 1 hàng hoá có số lượng lớn hơn 0.");
      return;
    }

    // Đơn hàng chỉ là đề xuất nên không còn phép kiểm tồn nào để bỏ qua: payload chỉ có ghi chú và
    // danh sách hàng hoá.
    createOrder.mutate(
      { note: note || undefined, items },
      { onSuccess: (created) => router.replace(`/orders/${created.id}`) },
    );
  }

  const groups = PRODUCT_TYPE_GROUPS.filter((g) => (productsByType.get(g.key)?.length ?? 0) > 0);

  return (
    <>
      <Stack.Screen options={{ title: "Tạo đơn hàng" }} />
      <Screen>
        <Card>
          <CardBody style={styles.headerCard}>
            <Input label="Ghi chú" value={note} onChangeText={setNote} multiline />
            <Text style={styles.hint}>Mở từng nhóm, gõ số lượng vào hàng cần đặt — ô trống là không đặt.</Text>
          </CardBody>
        </Card>

        {groups.map((group) => {
          const list = productsByType.get(group.key) ?? [];
          return (
            <GroupSection
              key={group.key}
              label={group.label}
              count={list.length}
              filledCount={filledCount(list)}
              open={openGroup === group.key}
              onToggle={() => setOpenGroup(openGroup === group.key ? null : group.key)}
            >
              <ProductQuantityList products={list} quantities={quantities} onQuantityChange={setQuantity} />
            </GroupSection>
          );
        })}
        {products.length === 0 ? (
          <Text style={styles.hint}>{isLoading ? "Đang tải danh sách hàng hoá..." : "Chưa có hàng hoá nào đặt được."}</Text>
        ) : null}

        <Text style={styles.summary}>Đã chọn {filledIds.length} hàng</Text>
        <Button title="Tạo đơn hàng" fullWidth loading={createOrder.isPending} onPress={submit} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  headerCard: { gap: spacing.md, paddingTop: spacing.lg },
  hint: { fontSize: fontSize.xs, color: colors.textMuted },
  summary: { fontSize: fontSize.sm, color: colors.textMuted, textAlign: "center" },
});
