import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { DateTimeField } from "@/components/ui/DateTimeField";
import { InfoRow } from "@/components/ui/InfoRow";
import { Input } from "@/components/ui/Input";
import { ErrorState, LoadingState, Screen } from "@/components/ui/Screen";
import { useInternalOrder, useInternalOrderAction } from "@/hooks/useInternalOrders";
import { parseQty } from "@/lib/bakeryOrder";
import { formatCurrency, formatDateOnly, formatDateVN, formatNumber } from "@/lib/format";
import { INTERNAL_ORDER_STATUS_LABEL, INTERNAL_ORDER_STATUS_TONE } from "@/lib/internalOrder";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";
import type { AffectedCostCheck, InternalOrder, InternalOrderItem } from "@/types";

/** Dòng số lượng của từng bước SAU bước đặt, theo đúng thứ tự luồng. */
const STEP_LINES = [
  { key: "confirmedQty", label: "Quán bán XN" },
  { key: "receivedQty", label: "Quán mua nhận" },
] as const;
type StepKey = "orderedQty" | (typeof STEP_LINES)[number]["key"];

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));

/** Dòng hiện DẦN theo bước: chưa tới bước nào thì chưa hiện dòng đó, trừ dòng đang nhập. */
function visibleLines(order: InternalOrder, inputColumn: StepKey | undefined) {
  return STEP_LINES.filter(
    (line) =>
      line.key === inputColumn ||
      (line.key === "confirmedQty" && order.confirmedAt) ||
      (line.key === "receivedQty" && order.receivedAt),
  );
}

function previousQty(it: InternalOrderItem, key: StepKey) {
  if (key === "receivedQty") return it.confirmedQty ?? it.orderedQty;
  if (key === "confirmedQty") return it.orderedQty;
  return null;
}

function showAffected(list: AffectedCostCheck[]) {
  if (list.length === 0) return;
  Alert.alert(
    "Cần tạo lại phiếu Check Cost",
    `Thời gian nhận nằm trong kỳ của ${list.length} phiếu Check Cost đã chốt (${list.map((cc) => cc.code).join(", ")}) — ` +
      "có thể của cả quán mua lẫn quán bán. Hãy tạo lại những phiếu đó để số liệu khớp.",
  );
}

/**
 * Chi tiết order nội bộ — bản mobile của InternalOrderDetailClient bên web. Quán mua đặt → quán bán xác
 * nhận SL (chốt giá nội bộ) → quán mua nhận SL thực; nhận xong server tự sinh phiếu nhập kho cho kho
 * quán mua và đơn đi vào Check Cost của quán bán.
 */
export default function InternalOrderDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = rawId ?? "";
  const router = useRouter();
  const { user, can, scopeAll } = useCan();
  const { data: order, isLoading, isRefetching, refetch } = useInternalOrder(id);
  const actions = useInternalOrderAction(id);

  // Ô nhập của bước đang chờ (hoặc của lần admin sửa SL nhận). null = chưa gõ gì, dùng số điền sẵn.
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [receivedAt, setReceivedAt] = useState<Date | null>(null);
  const [editingReceived, setEditingReceived] = useState(false);

  if (isLoading) {
    return (
      <>
        <Stack.Screen options={{ title: "Order nội bộ" }} />
        <LoadingState />
      </>
    );
  }
  if (!order) {
    return (
      <>
        <Stack.Screen options={{ title: "Order nội bộ" }} />
        <ErrorState message="Không tìm thấy order nội bộ" />
      </>
    );
  }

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
  const lines = visibleLines(order, inputColumn);
  const values: Record<string, string> =
    draft ??
    Object.fromEntries(items.map((it) => [it.productId, String(num(it[active?.prefillFrom ?? "orderedQty"]) ?? "")]));
  const showReceivedAt = inputColumn === "receivedQty";
  const effectiveReceivedAt =
    receivedAt ?? (editingReceived && order.receivedAt ? new Date(order.receivedAt) : new Date());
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

  const reset = () => {
    setDraft(null);
    setReceivedAt(null);
    setEditingReceived(false);
  };

  function collect() {
    const result = items.map((it) => ({ productId: it.productId, quantity: parseQty(values[it.productId] ?? "") }));
    if (result.some((r) => !Number.isFinite(r.quantity) || r.quantity < 0)) {
      Alert.alert("Số lượng chưa hợp lệ", "Mỗi dòng cần một số lượng từ 0 trở lên.");
      return null;
    }
    return result;
  }

  function submitStep() {
    const stepItems = collect();
    if (!stepItems) return;
    if (inputColumn === "confirmedQty") {
      Alert.alert("Xác nhận đơn", `Xác nhận đơn ${order!.code}? Giá nội bộ chốt theo giá vốn hiện tại của từng hàng.`, [
        { text: "Không", style: "cancel" },
        { text: "Xác nhận", onPress: () => actions.confirm.mutate(stepItems, { onSuccess: reset }) },
      ]);
      return;
    }
    const payload = { items: stepItems, receivedAt: effectiveReceivedAt.toISOString() };
    const afterReceive = {
      onSuccess: (result: InternalOrder & { affectedCostChecks: AffectedCostCheck[] }) => {
        reset();
        showAffected(result.affectedCostChecks);
      },
    };
    if (editingReceived) actions.editReceived.mutate(payload, afterReceive);
    else actions.receive.mutate(payload, afterReceive);
  }

  function confirmThen(title: string, message: string, label: string, run: () => void) {
    Alert.alert(title, message, [
      { text: "Không", style: "cancel" },
      { text: label, style: "destructive", onPress: run },
    ]);
  }

  const submitLabel =
    inputColumn === "confirmedQty" ? "Xác nhận đơn" : editingReceived ? "Lưu số lượng nhận" : "Xác nhận đã nhận hàng";

  /** Ô lệch với bước liền trước thì tô màu — lệch ở đâu là thấy ngay ở đó. */
  function differsFromPrevious(it: InternalOrderItem, key: StepKey) {
    const current = num(it[key]);
    const previous = num(previousQty(it, key));
    return current != null && previous != null && current !== previous;
  }

  return (
    <>
      <Stack.Screen options={{ title: order.code }} />
      <Screen refreshing={isRefetching} onRefresh={() => refetch()}>
        <Card>
          <CardBody style={styles.infoCard}>
            <View style={styles.titleRow}>
              <Text style={styles.code}>{order.code}</Text>
              <Badge tone={INTERNAL_ORDER_STATUS_TONE[order.status]}>{INTERNAL_ORDER_STATUS_LABEL[order.status]}</Badge>
            </View>
            <InfoRow label="Quán mua" value={order.buyerUser.name} />
            <InfoRow label="Quán bán" value={order.sellerUser.name} />
            <InfoRow label="Ngày giao" value={formatDateOnly(order.deliveryOn)} />
            {showPrice ? <InfoRow label="Thành tiền" value={formatCurrency(totalAmount)} /> : null}
            {order.note ? <InfoRow label="Ghi chú" value={order.note} /> : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Chi tiết đơn</CardTitle>
            <Text style={styles.muted}>{items.length} loại</Text>
          </CardHeader>
          {items.map((it) => {
            const unit = it.product.unit?.name ?? "";
            return (
              <View key={it.id} style={styles.itemRow}>
                {/* Dòng đầu: tên · SL đặt · ĐVT. */}
                <View style={styles.headRow}>
                  <View style={styles.headName}>
                    <Text style={styles.itemName} numberOfLines={2}>
                      {it.product.name}
                    </Text>
                    <Text style={styles.itemSub}>Bên bán: {it.finishedGoodItem.name}</Text>
                  </View>
                  <Text style={styles.headQty}>
                    {formatNumber(Number(it.orderedQty))} {unit}
                  </Text>
                </View>
                {lines.map((line) => (
                  <View key={line.key} style={styles.stepRow}>
                    <Text style={styles.stepLabel}>{line.label}</Text>
                    {line.key === inputColumn ? (
                      <View style={styles.stepInputWrap}>
                        <Input
                          containerStyle={styles.stepInput}
                          style={styles.stepInputText}
                          keyboardType="decimal-pad"
                          value={values[it.productId] ?? ""}
                          onChangeText={(text) => setDraft({ ...values, [it.productId]: text })}
                        />
                        {unit ? <Text style={styles.stepUnit}>{unit}</Text> : null}
                      </View>
                    ) : (
                      <Text style={[styles.stepValue, differsFromPrevious(it, line.key) && styles.stepDiff]}>
                        {num(it[line.key]) == null ? "—" : `${formatNumber(num(it[line.key])!)} ${unit}`}
                      </Text>
                    )}
                  </View>
                ))}
                {it.unitPrice != null ? (
                  <View style={styles.stepRow}>
                    <Text style={styles.stepLabel}>Đơn giá · Thành tiền</Text>
                    <Text style={styles.stepValue}>
                      {formatCurrency(Number(it.unitPrice))} · {formatCurrency(amountOf(it))}
                    </Text>
                  </View>
                ) : null}
                {it.note ? <Text style={styles.itemNote}>Ghi chú: {it.note}</Text> : null}
              </View>
            );
          })}
          {inputColumn === "confirmedQty" ? (
            <CardBody style={styles.notes}>
              <Text style={styles.muted}>
                Sửa ô nếu không đủ hàng cho số đặt (0 = không giao hàng đó). Giá nội bộ chốt theo giá vốn hàng hoá lúc bấm xác nhận.
              </Text>
            </CardBody>
          ) : null}
        </Card>

        {inputColumn ? (
          <Card>
            <CardBody style={styles.actionCard}>
              {showReceivedAt ? (
                <DateTimeField
                  label="Thời gian nhận"
                  required
                  value={effectiveReceivedAt}
                  onChange={setReceivedAt}
                  maximumDate={new Date()}
                />
              ) : null}
              <Button title={submitLabel} fullWidth loading={pending} onPress={submitStep} />
              {editingReceived || draft ? (
                <Button title="Bỏ sửa" variant="secondary" fullWidth disabled={pending} onPress={reset} />
              ) : null}
            </CardBody>
          </Card>
        ) : null}

        {canEditReceived && !editingReceived ? (
          <Button title="Sửa SL nhận / giờ nhận" variant="secondary" fullWidth onPress={() => setEditingReceived(true)} />
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Các bước</CardTitle>
          </CardHeader>
          <CardBody style={styles.infoCard}>
            <StepLine label="Quán mua đặt" who={order.createdBy?.name} at={order.createdAt} />
            <StepLine label="Quán bán xác nhận" who={order.confirmedBy?.name} at={order.confirmedAt} />
            <StepLine label="Quán mua nhận hàng" who={order.receivedBy?.name} at={order.receivedAt} />
            {order.status === "CANCELLED" ? (
              <StepLine label="Huỷ / từ chối" who={order.cancelledBy?.name} at={order.cancelledAt} />
            ) : null}
            {order.stockImport ? (
              <Pressable onPress={() => router.push(`/stock/imports/${order.stockImport!.id}`)} style={styles.stepLine}>
                <Text style={styles.muted}>Phiếu nhập kho tự sinh (quán mua)</Text>
                <Text style={styles.link}>{order.stockImport.code}</Text>
              </Pressable>
            ) : null}
            {order.status === "COMPLETED" ? (
              <Text style={styles.faint}>
                Đơn đã tính vào Check Cost của {order.sellerUser.name} (doanh thu + định mức nguyên liệu) theo thời gian nhận.
              </Text>
            ) : null}
          </CardBody>
        </Card>

        {canConfirm ? (
          <Button
            title="Từ chối đơn"
            variant="danger"
            fullWidth
            disabled={pending}
            onPress={() =>
              confirmThen("Từ chối đơn", `Từ chối đơn ${order.code}?`, "Từ chối", () =>
                actions.reject.mutate(undefined, { onSuccess: reset }),
              )
            }
          />
        ) : null}
        {canCancel ? (
          <Button
            title="Huỷ đơn"
            variant="danger"
            fullWidth
            disabled={pending}
            onPress={() =>
              confirmThen("Huỷ order nội bộ", `Huỷ đơn ${order.code}?`, "Huỷ đơn", () =>
                actions.cancel.mutate(undefined, { onSuccess: reset }),
              )
            }
          />
        ) : null}
      </Screen>
    </>
  );
}

function StepLine({ label, who, at }: { label: string; who?: string | null; at?: string | null }) {
  return (
    <View style={styles.stepLine}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={at ? styles.stepWho : styles.stepPending}>{at ? `${who ?? "—"} · ${formatDateVN(at)}` : "Chưa tới"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  infoCard: { paddingTop: spacing.lg, gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  code: { fontSize: fontSize.xl, fontWeight: "700", color: colors.text, flexShrink: 1 },
  muted: { fontSize: fontSize.sm, color: colors.textMuted },
  faint: { fontSize: fontSize.xs, color: colors.textFaint },
  itemRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  itemName: { fontSize: fontSize.md, fontWeight: "600", color: colors.text },
  itemSub: { fontSize: fontSize.xs, color: colors.textFaint },
  headName: { flex: 1, gap: 2 },
  itemNote: { fontSize: fontSize.xs, color: colors.textMuted },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  headQty: { fontSize: fontSize.md, fontWeight: "700", color: colors.text },
  stepRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  stepInputWrap: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  stepInput: { width: 96 },
  stepInputText: { textAlign: "right" },
  stepUnit: { fontSize: fontSize.sm, color: colors.textMuted },
  stepLabel: { fontSize: fontSize.sm, color: colors.textMuted },
  stepValue: { fontSize: fontSize.sm, color: colors.text, fontWeight: "600" },
  stepDiff: { color: colors.warning },
  notes: { gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.md },
  actionCard: { gap: spacing.md, paddingTop: spacing.lg },
  stepLine: { gap: 2 },
  stepWho: { fontSize: fontSize.sm, color: colors.text, fontWeight: "600" },
  stepPending: { fontSize: fontSize.sm, color: colors.textFaint },
  link: { fontSize: fontSize.sm, color: colors.primary, fontWeight: "600" },
});
