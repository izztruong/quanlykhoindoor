import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardTitle } from "@/components/ui/Card";
import { InfoRow } from "@/components/ui/InfoRow";
import { Input } from "@/components/ui/Input";
import { ErrorState, LoadingState, Screen } from "@/components/ui/Screen";
import {
  useDeleteMaterialTransfer,
  useMaterialTransfer,
  useSaveMaterialTransferReceived,
  type MaterialTransferReceiveInput,
} from "@/hooks/useMaterialTransfers";
import { ApiError } from "@/lib/apiClient";
import { formatCurrency, formatDateVN, formatNumber } from "@/lib/format";
import { MATERIAL_TRANSFER_STATUS_LABEL, MATERIAL_TRANSFER_STATUS_TONE } from "@/lib/materialTransfer";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";
import type { AffectedCostCheck, MaterialTransfer } from "@/types";

type Qty = string | number | null | undefined;

/** Rỗng → null; còn lại là số (nhận cả dấu phẩy). NaN = ô gõ sai. Chép theo web. */
function parseQty(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return Number(trimmed.replace(",", "."));
}
const toText = (v: Qty) => (v == null || v === "" ? "" : String(Number(v)));
const fmt = (v: Qty, unit?: string) => (v == null || v === "" ? "—" : `${formatNumber(v)}${unit ? ` ${unit}` : ""}`);
const differs = (a: Qty, b: Qty) => Math.round(Number(a ?? 0) * 1000) !== Math.round(Number(b ?? 0) * 1000);

/** Số nạp sẵn: khi nhận → số GỬI; khi admin sửa → số NHẬN cũ. */
function initialDraft(t: MaterialTransfer, from: "sent" | "received") {
  const items: Record<string, { whole: string; loose: string }> = {};
  for (const it of t.items ?? []) {
    items[it.id] =
      from === "sent"
        ? { whole: toText(it.wholeQuantity), loose: toText(it.looseQuantity) }
        : { whole: toText(it.receivedWholeQuantity), loose: toText(it.receivedLooseQuantity) };
  }
  const finished: Record<string, string> = {};
  for (const it of t.finishedItems ?? []) finished[it.id] = toText(from === "sent" ? it.quantity : it.receivedQuantity);
  return { items, finished };
}

function warnAffected(affected: AffectedCostCheck[], title: string) {
  if (affected.length === 0) return;
  Alert.alert(title, `Phiếu nằm trong kỳ của các phiếu Check Cost đã chốt: ${affected.map((cc) => cc.code).join(", ")}. Hãy tạo lại những phiếu đó.`);
}

export default function TransferDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { can, user, scopeAll } = useCan();
  const query = useMaterialTransfer(can("MATERIAL_TRANSFERS") ? id ?? "" : "");
  const r = query.data;
  const deleteTransfer = useDeleteMaterialTransfer();
  const saveReceived = useSaveMaterialTransferReceived(id ?? "");
  const [editingReceived, setEditingReceived] = useState(false);
  const [draft, setDraft] = useState<ReturnType<typeof initialDraft> | null>(null);

  const isPending = r?.status === "PENDING";
  // Cùng luật với server (materialTransfers.routes.ts) — ở đây chỉ để ẩn nút.
  const canReceive = !!r && isPending && can("MATERIAL_TRANSFERS", "RECEIVE") && (r.toUserId === user?.id || scopeAll);
  const canEditReceived = !!r && !isPending && scopeAll && can("MATERIAL_TRANSFERS", "RECEIVE");
  const canEdit = !!r && isPending && can("MATERIAL_TRANSFERS", "EDIT") && (r.fromUserId === user?.id || scopeAll);
  const canDelete = !!r && can("MATERIAL_TRANSFERS", "DELETE") && (isPending ? r.fromUserId === user?.id || scopeAll : scopeAll);
  const inputMode: "receive" | "edit" | null = canReceive ? "receive" : editingReceived ? "edit" : null;
  const values = r && (draft ?? (inputMode ? initialDraft(r, inputMode === "receive" ? "sent" : "received") : null));
  const showReceived = !isPending || inputMode !== null;

  function handleDelete(transfer: MaterialTransfer) {
    const warning = transfer.status === "COMPLETED" ? " Số liệu Check Cost của kỳ liên quan ở cả hai quán sẽ phải tạo lại." : "";
    Alert.alert("Xoá phiếu điều chuyển", `Xoá phiếu ${transfer.code}?${warning}`, [
      { text: "Không", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: () =>
          deleteTransfer.mutate(transfer.id, {
            onSuccess: (result) => {
              router.replace("/material-transfers");
              warnAffected(result.affectedCostChecks, "Đã xoá phiếu");
            },
            onError: (err) => Alert.alert("Lỗi", err instanceof ApiError ? err.message : "Xoá phiếu thất bại"),
          }),
      },
    ]);
  }

  function submitReceived() {
    if (!r || !values || !inputMode) return;
    const payload: MaterialTransferReceiveInput = { items: [], finishedItems: [] };
    for (const it of r.items ?? []) {
      const v = values.items[it.id] ?? { whole: "", loose: "" };
      const whole = parseQty(v.whole);
      const loose = parseQty(v.loose);
      if ([whole, loose].some((n) => n != null && (Number.isNaN(n) || n < 0))) {
        Alert.alert("Lỗi", `Số nhận của "${it.product.name}" không hợp lệ`);
        return;
      }
      payload.items.push({ id: it.id, receivedWholeQuantity: whole, receivedLooseQuantity: loose });
    }
    for (const it of r.finishedItems ?? []) {
      const q = parseQty(values.finished[it.id] ?? "");
      if (q != null && (Number.isNaN(q) || q < 0)) {
        Alert.alert("Lỗi", `Số nhận của "${it.finishedGoodItem.name}" không hợp lệ`);
        return;
      }
      payload.finishedItems.push({ id: it.id, receivedQuantity: q ?? 0 });
    }
    const run = () =>
      saveReceived.mutate(
        { mode: inputMode, data: payload },
        {
          onSuccess: (result) => {
            setDraft(null);
            setEditingReceived(false);
            warnAffected(result.affectedCostChecks, inputMode === "receive" ? "Đã xác nhận nhận hàng" : "Đã lưu số nhận");
          },
          onError: (err) => Alert.alert("Lỗi", err instanceof ApiError ? err.message : "Lưu số nhận thất bại"),
        },
      );
    if (inputMode === "edit") return run();
    Alert.alert("Xác nhận đã nhận", "Xác nhận đã nhận đúng các số lượng này? Sau khi xác nhận, phiếu bị khoá.", [
      { text: "Không", style: "cancel" },
      { text: "Xác nhận", onPress: run },
    ]);
  }

  const setItem = (lineId: string, key: "whole" | "loose", text: string) =>
    values && setDraft({ ...values, items: { ...values.items, [lineId]: { ...values.items[lineId]!, [key]: text } } });
  const setFinished = (lineId: string, text: string) => values && setDraft({ ...values, finished: { ...values.finished, [lineId]: text } });

  return (
    <>
      <Stack.Screen options={{ title: r?.code ?? "Phiếu điều chuyển" }} />
      {!can("MATERIAL_TRANSFERS") ? (
        <ErrorState message="Bạn không có quyền xem phiếu này." />
      ) : query.isLoading ? (
        <LoadingState />
      ) : !r ? (
        <ErrorState message={query.error?.message ?? "Không tìm thấy phiếu."} />
      ) : (
        <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
          <Card>
            <CardBody style={{ paddingTop: spacing.lg, gap: spacing.sm }}>
              <View style={styles.titleRow}>
                <Text style={styles.code}>{r.code}</Text>
                <Badge tone={MATERIAL_TRANSFER_STATUS_TONE[r.status]}>{MATERIAL_TRANSFER_STATUS_LABEL[r.status]}</Badge>
              </View>
              <InfoRow label="Quán gửi" value={r.fromUser.name} />
              <InfoRow label="Quán nhận" value={r.toUser.name} />
              <InfoRow label="Thời gian" value={formatDateVN(r.transferAt)} />
              {r.receivedAt ? <InfoRow label="Xác nhận nhận" value={`${r.receivedBy?.name ?? "—"} · ${formatDateVN(r.receivedAt)}`} /> : null}
              <InfoRow label="Người tạo" value={r.createdBy?.name ?? "—"} />
              <InfoRow label="Ghi chú" value={r.note || "—"} />
            </CardBody>
          </Card>

          {isPending && !canReceive ? (
            <Text style={styles.notice}>
              Phiếu đang chờ {r.toUser.name} xác nhận số lượng nhận. Chỉ khi quán nhận xác nhận, phiếu mới được tính vào Check Cost.
            </Text>
          ) : null}
          {canEdit && <Button title="Sửa phiếu" variant="secondary" onPress={() => router.push(`/material-transfers/${r.id}/edit`)} />}
          {canEditReceived && !editingReceived && <Button title="Sửa số nhận" variant="secondary" onPress={() => setEditingReceived(true)} />}

          {(r.items ?? []).map((item) => {
            const looseUnit = item.product.recipeUnit?.name;
            return (
              <Card key={item.id}>
                <CardBody style={{ paddingTop: spacing.lg, gap: spacing.sm }}>
                  <CardTitle>{item.product.name}</CardTitle>
                  <InfoRow label="Mã · ĐVT" value={`${item.product.code} · ${item.product.unit.name}`} />
                  <InfoRow label="Gửi chẵn" value={fmt(item.wholeQuantity)} />
                  <InfoRow label="Gửi lẻ (đã trừ vỏ)" value={fmt(item.looseQuantity, looseUnit)} />
                  {showReceived &&
                    (inputMode && values ? (
                      <>
                        <QtyInput label="Nhận chẵn" unit={item.product.unit.name} value={values.items[item.id]?.whole ?? ""} onChange={(t) => setItem(item.id, "whole", t)} />
                        <QtyInput label="Nhận lẻ" unit={looseUnit} value={values.items[item.id]?.loose ?? ""} onChange={(t) => setItem(item.id, "loose", t)} />
                      </>
                    ) : (
                      <>
                        <DiffRow label="Nhận chẵn" value={fmt(item.receivedWholeQuantity)} diff={differs(item.wholeQuantity, item.receivedWholeQuantity)} />
                        <DiffRow label="Nhận lẻ" value={fmt(item.receivedLooseQuantity, looseUnit)} diff={differs(item.looseQuantity, item.receivedLooseQuantity)} />
                      </>
                    ))}
                  <InfoRow label="Nhà cung cấp" value={item.supplier?.name ?? "—"} />
                  <InfoRow label="Giá vốn" value={item.costPrice == null ? "—" : formatCurrency(item.costPrice)} />
                  <InfoRow label="Ghi chú" value={item.note || "—"} />
                </CardBody>
              </Card>
            );
          })}
          {(r.finishedItems ?? []).map((item) => (
            <Card key={item.id}>
              <CardBody style={{ paddingTop: spacing.lg, gap: spacing.sm }}>
                <CardTitle>{item.finishedGoodItem.name}</CardTitle>
                <InfoRow label="Loại" value="Đồ thành phẩm" />
                <InfoRow label="Mã · ĐVT" value={`${item.finishedGoodItem.code} · ${item.finishedGoodItem.unit?.name ?? "—"}`} />
                <InfoRow label="SL gửi" value={fmt(item.quantity)} />
                {showReceived &&
                  (inputMode && values ? (
                    <QtyInput label="SL nhận" unit={item.finishedGoodItem.unit?.name} value={values.finished[item.id] ?? ""} onChange={(t) => setFinished(item.id, t)} />
                  ) : (
                    <DiffRow label="SL nhận" value={fmt(item.receivedQuantity)} diff={differs(item.quantity, item.receivedQuantity)} />
                  ))}
                <InfoRow label="Ghi chú" value={item.note || "—"} />
              </CardBody>
            </Card>
          ))}

          {inputMode ? (
            <Card>
              <CardBody style={{ paddingTop: spacing.lg, gap: spacing.md }}>
                <Text style={styles.muted}>
                  {inputMode === "receive"
                    ? "Ô nhận đã điền sẵn số gửi — sửa những dòng nhận thiếu/thừa rồi bấm xác nhận. Để trống = không nhận được."
                    : "Sửa số nhận của phiếu đã hoàn thành. Check Cost của cả hai quán sẽ phải tạo lại nếu đã chốt kỳ này."}{" "}
                  SL lẻ nếu cân lại thì nhập số cân cả vỏ, hệ thống tự trừ vỏ; giữ nguyên số điền sẵn thì không trừ.
                </Text>
                <Button
                  title={inputMode === "receive" ? "Xác nhận đã nhận" : "Lưu số nhận"}
                  fullWidth
                  loading={saveReceived.isPending}
                  onPress={submitReceived}
                />
                {inputMode === "edit" && (
                  <Button
                    title="Huỷ"
                    variant="secondary"
                    fullWidth
                    onPress={() => {
                      setEditingReceived(false);
                      setDraft(null);
                    }}
                  />
                )}
              </CardBody>
            </Card>
          ) : null}

          {canDelete && <Button title="Xoá phiếu" variant="danger" fullWidth loading={deleteTransfer.isPending} onPress={() => handleDelete(r)} />}
        </Screen>
      )}
    </>
  );
}

function QtyInput({ label, unit, value, onChange }: { label: string; unit?: string; value: string; onChange: (text: string) => void }) {
  return (
    <View style={styles.qtyRow}>
      <Text style={styles.muted}>{label}</Text>
      <View style={styles.qtyInputWrap}>
        <Input containerStyle={styles.qtyInput} style={styles.qtyInputText} keyboardType="decimal-pad" value={value} onChangeText={onChange} />
        {unit ? <Text style={styles.muted}>{unit}</Text> : null}
      </View>
    </View>
  );
}

function DiffRow({ label, value, diff }: { label: string; value: string; diff: boolean }) {
  return (
    <View style={styles.qtyRow}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[styles.qtyValue, diff && styles.qtyDiff]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  code: { fontSize: fontSize.xl, fontWeight: "700", color: colors.text, flexShrink: 1 },
  muted: { fontSize: fontSize.sm, color: colors.textMuted },
  notice: { fontSize: fontSize.sm, color: colors.warning },
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  qtyInputWrap: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  qtyInput: { width: 96 },
  qtyInputText: { textAlign: "right" },
  qtyValue: { fontSize: fontSize.sm, color: colors.text, fontWeight: "600" },
  qtyDiff: { color: colors.warning },
});
