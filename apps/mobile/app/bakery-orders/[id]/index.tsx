import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { DateTimeField } from "@/components/ui/DateTimeField";
import { InfoRow } from "@/components/ui/InfoRow";
import { Input } from "@/components/ui/Input";
import { ErrorState, LoadingState, Screen } from "@/components/ui/Screen";
import { useBakeryOrder, useBakeryOrderAction } from "@/hooks/useBakeryOrders";
import { BAKERY_ORDER_STATUS_TONE, bakeryOrderStatusLabel, parseQty } from "@/lib/bakeryOrder";
import { formatDateOnly, formatDateVN, formatNumber } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";
import type { AffectedCostCheck, BakeryOrder, BakeryOrderItem } from "@/types";

/** Dòng số lượng của từng bước SAU bước đặt, theo đúng thứ tự luồng. */
const STEP_LINES = [
  { key: "confirmedQty", label: "Tiệm bánh XN" },
  { key: "pickedUpQty", label: "VC nhận" },
  { key: "receivedQty", label: "Quán nhận" },
] as const;
type StepKey = "orderedQty" | (typeof STEP_LINES)[number]["key"];

/**
 * Dòng hiện DẦN theo bước, dưới dòng đầu (tên · SL đặt · ĐVT): tới bước vận chuyển thêm "VC nhận"; tới
 * bước quán nhận mới thêm "Quán nhận". "Tiệm bánh XN" chỉ hiện lúc tiệm bánh đang nhập, hoặc khi có dòng
 * xác nhận lệch số đặt — khớp hết thì nó chỉ lặp lại SL đặt.
 */
function stepLinesFor(order: BakeryOrder, confirming: boolean) {
  const confirmDiffers = (order.items ?? []).some(
    (it) => it.confirmedQty != null && Number(it.confirmedQty) !== Number(it.orderedQty),
  );
  const s = order.status;
  return STEP_LINES.filter((line) => {
    if (line.key === "confirmedQty") return confirming || confirmDiffers;
    if (line.key === "pickedUpQty") return order.needsDelivery && (s === "CONFIRMED" || s === "IN_TRANSIT" || s === "COMPLETED");
    return s === "IN_TRANSIT" || s === "COMPLETED" || (s === "CONFIRMED" && !order.needsDelivery);
  });
}

/** Số liền trước một dòng — để tô màu ô lệch. */
function previousQty(it: BakeryOrderItem, key: StepKey): string | number | null | undefined {
  if (key === "receivedQty") return it.pickedUpQty ?? it.confirmedQty ?? it.orderedQty;
  if (key === "pickedUpQty") return it.confirmedQty ?? it.orderedQty;
  if (key === "confirmedQty") return it.orderedQty;
  return null;
}

/**
 * Bước đang chờ nhập SL, và cột để điền sẵn. Tiệm bánh xác nhận SL làm được của TỪNG bánh, điền sẵn số
 * đặt. Đơn không vận chuyển chờ quán nhận ngay từ CONFIRMED — server chốt lại y như vậy.
 */
function activeStep(order: BakeryOrder): { column: StepKey; prefillFrom: StepKey } | undefined {
  if (order.status === "ORDERED") return { column: "confirmedQty", prefillFrom: "orderedQty" };
  if (order.status === "CONFIRMED") {
    return order.needsDelivery
      ? { column: "pickedUpQty", prefillFrom: "confirmedQty" }
      : { column: "receivedQty", prefillFrom: "confirmedQty" };
  }
  if (order.status === "IN_TRANSIT") return { column: "receivedQty", prefillFrom: "pickedUpQty" };
  return undefined;
}

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));

function showAffected(list: AffectedCostCheck[]) {
  if (list.length === 0) return;
  Alert.alert(
    "Cần tạo lại phiếu Check Cost",
    `Ngày nhận nằm trong kỳ của ${list.length} phiếu Check Cost đã chốt (${list.map((cc) => cc.code).join(", ")}). ` +
      "Hãy tạo lại những phiếu đó để số liệu khớp.",
  );
}

/**
 * Chi tiết đơn bánh. Quán đặt → tiệm bánh xác nhận → vận chuyển nhận → quán nhận; mỗi bước nhập lại số
 * lượng của MỌI dòng (điền sẵn bằng số của bước trước). Quán nhận xong thì server tự sinh phiếu nhập kho
 * cho kho quán.
 */
export default function BakeryOrderDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = rawId ?? "";
  const router = useRouter();
  const { user, can, scopeAll } = useCan();
  const { data: order, isLoading, isRefetching, refetch } = useBakeryOrder(id);
  const actions = useBakeryOrderAction(id);

  // Ô nhập của bước đang chờ (hoặc của lần admin sửa SL nhận). null = chưa gõ gì, dùng số điền sẵn.
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [receivedAt, setReceivedAt] = useState<Date | null>(null);
  const [editingReceived, setEditingReceived] = useState(false);
  // Ô "Cần vận chuyển" ở bước tiệm bánh xác nhận — mặc định bật, đúng luồng 4 bước cũ.
  const [needsDelivery, setNeedsDelivery] = useState(true);

  if (isLoading) {
    return (
      <>
        <Stack.Screen options={{ title: "Order bánh" }} />
        <LoadingState />
      </>
    );
  }
  if (!order) {
    return (
      <>
        <Stack.Screen options={{ title: "Order bánh" }} />
        <ErrorState message="Không tìm thấy order bánh" />
      </>
    );
  }

  const items = order.items ?? [];
  const isBakerySide = scopeAll || user?.id === order.supplier.bakeryUserId;
  const isShopSide = scopeAll || user?.id === order.shopUserId;
  const waitingStep = activeStep(order);

  // Ai được làm ở bước đang chờ. Server chốt lại y như vậy — đây chỉ để ẩn nút.
  const canConfirm = order.status === "ORDERED" && can("BAKERY_ORDERS", "CONFIRM") && isBakerySide;
  const canActNow =
    (waitingStep?.column === "pickedUpQty" && can("BAKERY_ORDERS", "PICKUP")) ||
    (waitingStep?.column === "receivedQty" && can("BAKERY_ORDERS", "RECEIVE") && isShopSide);
  const canCancel = order.status === "ORDERED" && can("BAKERY_ORDERS", "CANCEL") && isShopSide;
  const canReject = order.status === "ORDERED" && can("BAKERY_ORDERS", "CONFIRM") && isBakerySide;
  const canEditReceived = order.status === "COMPLETED" && can("BAKERY_ORDERS", "EDIT");

  const active = editingReceived
    ? { column: "receivedQty" as StepKey, prefillFrom: "receivedQty" as StepKey }
    : waitingStep;
  const inputColumn = canConfirm || canActNow || editingReceived ? active?.column : undefined;
  const lines = stepLinesFor(order, canConfirm);
  const values: Record<string, string> =
    draft ??
    Object.fromEntries(items.map((it) => [it.productId, String(num(it[active?.prefillFrom ?? "orderedQty"]) ?? "")]));
  const showReceivedAt = inputColumn === "receivedQty";
  const effectiveReceivedAt =
    receivedAt ?? (editingReceived && order.receivedAt ? new Date(order.receivedAt) : new Date());

  const pending =
    actions.confirm.isPending ||
    actions.reject.isPending ||
    actions.cancel.isPending ||
    actions.pickUp.isPending ||
    actions.receive.isPending ||
    actions.editReceived.isPending;

  const reset = () => {
    setDraft(null);
    setReceivedAt(null);
    setEditingReceived(false);
    setNeedsDelivery(true);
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
    const at = effectiveReceivedAt.toISOString();
    const afterReceive = {
      onSuccess: (result: BakeryOrder & { affectedCostChecks: AffectedCostCheck[] }) => {
        reset();
        showAffected(result.affectedCostChecks);
      },
    };
    if (editingReceived) actions.editReceived.mutate({ items: stepItems, receivedAt: at }, afterReceive);
    else if (active?.column === "pickedUpQty") actions.pickUp.mutate(stepItems, { onSuccess: reset });
    else if (active?.column === "receivedQty") actions.receive.mutate({ items: stepItems, receivedAt: at }, afterReceive);
  }

  function confirmThen(title: string, message: string, label: string, run: () => void) {
    Alert.alert(title, message, [
      { text: "Không", style: "cancel" },
      { text: label, style: "destructive", onPress: run },
    ]);
  }

  function confirmOrder() {
    const stepItems = collect();
    if (!stepItems) return;
    if (stepItems.every((r) => r.quantity === 0)) {
      Alert.alert("Số lượng chưa hợp lệ", "Mọi bánh đều bằng 0 — muốn không nhận đơn thì bấm Từ chối đơn.");
      return;
    }
    const how = needsDelivery ? "có vận chuyển" : "không cần vận chuyển — quán nhận trực tiếp";
    // stepItems cùng thứ tự với items (collect map thẳng từ items).
    const diffs = items.flatMap((it, i) =>
      stepItems[i].quantity === Number(it.orderedQty)
        ? []
        : [`• ${it.product.name}: đặt ${formatNumber(Number(it.orderedQty))}, xác nhận ${formatNumber(stepItems[i].quantity)}`],
    );
    const message =
      diffs.length === 0
        ? `Xác nhận đơn ${order!.code} đúng số lượng quán đặt, ${how}?`
        : `Xác nhận đơn ${order!.code}, ${how}?\n\n${diffs.length} bánh khác số quán đặt:\n${diffs.join("\n")}`;
    Alert.alert("Xác nhận đơn", message, [
      { text: "Không", style: "cancel" },
      { text: "Xác nhận", onPress: () => actions.confirm.mutate({ needsDelivery, items: stepItems }, { onSuccess: reset }) },
    ]);
  }

  const submitLabel = editingReceived
    ? "Lưu số lượng nhận"
    : active?.column === "pickedUpQty"
      ? "Xác nhận đã lấy hàng"
      : "Xác nhận đã nhận hàng";

  // Chỉ cộng dòng THIẾU: cộng cả dòng thừa thì hai bên bù trừ, mất luôn cảnh báo.
  const bakeryShort = items.reduce(
    (sum, it) => (it.confirmedQty == null ? sum : sum + Math.max(0, Number(it.orderedQty) - Number(it.confirmedQty))),
    0,
  );
  const transitLoss = items.reduce(
    (sum, it) =>
      it.pickedUpQty == null || it.receivedQty == null ? sum : sum + Number(it.pickedUpQty) - Number(it.receivedQty),
    0,
  );

  /** Ô lệch với bước liền trước thì tô màu — lệch ở đâu là thấy ngay ở đó. */
  function differsFromPrevious(it: BakeryOrderItem, key: StepKey) {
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
              <Badge tone={BAKERY_ORDER_STATUS_TONE[order.status]}>{bakeryOrderStatusLabel(order)}</Badge>
            </View>
            <InfoRow label="Quán" value={order.shopUser.name} />
            <InfoRow label="Tiệm bánh" value={order.supplier.name} />
            <InfoRow label="Ngày giao" value={formatDateOnly(order.deliveryOn)} />
            {order.note ? <InfoRow label="Ghi chú" value={order.note} /> : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Chi tiết đơn</CardTitle>
            <Text style={styles.muted}>{items.length} loại</Text>
          </CardHeader>
          {items.map((it) => {
            const loss =
              it.pickedUpQty != null && it.receivedQty != null ? Number(it.pickedUpQty) - Number(it.receivedQty) : null;
            const unit = it.product.unit?.name ?? "";
            return (
              <View key={it.id} style={styles.itemRow}>
                {/* Dòng đầu: tên · SL đặt · ĐVT trên một dòng. */}
                <View style={styles.headRow}>
                  <Text style={[styles.itemName, styles.headName]} numberOfLines={2}>
                    {it.product.name}
                  </Text>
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
                {loss != null ? (
                  <View style={styles.stepRow}>
                    <Text style={styles.stepLabel}>Hao hụt VC</Text>
                    <Text style={[styles.stepValue, loss > 0 && styles.lossText]}>{formatNumber(loss)}</Text>
                  </View>
                ) : null}
                {it.note ? <Text style={styles.itemNote}>Ghi chú: {it.note}</Text> : null}
              </View>
            );
          })}
          {bakeryShort > 0 || transitLoss > 0 ? (
            <CardBody style={styles.notes}>
              {bakeryShort > 0 ? (
                <Text style={styles.warnText}>Tiệm bánh xác nhận thiếu {formatNumber(bakeryShort)} so với số đặt.</Text>
              ) : null}
              {transitLoss > 0 ? (
                <Text style={styles.lossText}>
                  Hao hụt vận chuyển {formatNumber(transitLoss)}: vận chuyển lấy nhiều hơn số quán nhận. Tiệm bánh tự làm
                  việc với người vận chuyển.
                </Text>
              ) : null}
            </CardBody>
          ) : null}
        </Card>

        {canConfirm ? (
          <Card>
            <CardBody style={styles.actionCard}>
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.switchLabel}>Cần vận chuyển</Text>
                  <Text style={styles.muted}>
                    Tắt nếu quán tự qua lấy hoặc tiệm bánh tự giao — đơn bỏ qua bước vận chuyển, quán nhận hàng luôn.
                  </Text>
                </View>
                <Switch
                  value={needsDelivery}
                  disabled={pending}
                  onValueChange={setNeedsDelivery}
                  trackColor={{ true: colors.primary, false: colors.borderStrong }}
                />
              </View>
              <Button title="Xác nhận đơn" fullWidth loading={actions.confirm.isPending} disabled={pending} onPress={confirmOrder} />
            </CardBody>
          </Card>
        ) : null}

        {inputColumn && !canConfirm ? (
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
              {editingReceived ? (
                <Button title="Bỏ sửa" variant="secondary" fullWidth disabled={pending} onPress={reset} />
              ) : null}
            </CardBody>
          </Card>
        ) : null}

        {canEditReceived && !editingReceived ? (
          <Button
            title="Sửa SL nhận / ngày nhận"
            variant="secondary"
            fullWidth
            onPress={() => setEditingReceived(true)}
          />
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Các bước</CardTitle>
          </CardHeader>
          <CardBody style={styles.infoCard}>
            <StepLine label="Quán đặt" who={order.createdBy?.name} at={order.createdAt} />
            <StepLine label="Tiệm bánh xác nhận" who={order.confirmedBy?.name} at={order.confirmedAt} />
            {order.needsDelivery ? (
              <StepLine label="Vận chuyển lấy hàng" who={order.pickedUpBy?.name} at={order.pickedUpAt} />
            ) : (
              <View style={styles.stepLine}>
                <Text style={styles.muted}>Vận chuyển</Text>
                <Text style={styles.stepWho}>Không cần — quán nhận trực tiếp</Text>
              </View>
            )}
            <StepLine label="Quán nhận hàng" who={order.receivedBy?.name} at={order.receivedAt} />
            {order.status === "CANCELLED" ? (
              <StepLine label="Huỷ / từ chối" who={order.cancelledBy?.name} at={order.cancelledAt} />
            ) : null}
            {order.stockImport ? (
              <Pressable onPress={() => router.push(`/stock/imports/${order.stockImport!.id}`)} style={styles.stepLine}>
                <Text style={styles.muted}>Phiếu nhập kho tự sinh</Text>
                <Text style={styles.link}>{order.stockImport.code}</Text>
              </Pressable>
            ) : null}
          </CardBody>
        </Card>

        {canReject ? (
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
              confirmThen("Huỷ order bánh", `Huỷ đơn ${order.code}?`, "Huỷ đơn", () =>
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
  code: { fontSize: fontSize.xl, fontWeight: "700", color: colors.text },
  muted: { fontSize: fontSize.sm, color: colors.textMuted },
  itemRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  itemName: { fontSize: fontSize.md, fontWeight: "600", color: colors.text },
  headName: { flex: 1 },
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
  lossText: { fontSize: fontSize.sm, color: colors.danger, fontWeight: "600" },
  warnText: { fontSize: fontSize.sm, color: colors.warning },
  notes: { gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.md },
  actionCard: { gap: spacing.md, paddingTop: spacing.lg },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { fontSize: fontSize.md, fontWeight: "600", color: colors.text },
  stepLine: { gap: 2 },
  stepWho: { fontSize: fontSize.sm, color: colors.text, fontWeight: "600" },
  stepPending: { fontSize: fontSize.sm, color: colors.textFaint },
  link: { fontSize: fontSize.sm, color: colors.primary, fontWeight: "600" },
});
