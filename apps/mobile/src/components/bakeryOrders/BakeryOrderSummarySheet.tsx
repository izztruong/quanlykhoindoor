import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { Modal } from "@/components/ui/Modal";
import { type BakeryOrderSummaryFilter, useBakeryOrderSummary } from "@/hooks/useBakeryOrders";
import { formatNumber } from "@/lib/format";
import { colors, fontSize, spacing } from "@/lib/theme";

/**
 * Tổng SL đặt từng bánh của mọi đơn đang khớp bộ lọc màn danh sách — để tiệm bánh khỏi cộng tay khi chuẩn
 * bị nguyên liệu. Chỉ tải khi tấm đang mở.
 */
export function BakeryOrderSummarySheet({
  visible,
  onClose,
  filter,
  filterLabel,
}: {
  visible: boolean;
  onClose: () => void;
  filter: BakeryOrderSummaryFilter;
  /** Tóm tắt bộ lọc đang áp, y như dòng trên FilterBar, để người xem biết tổng này là của những đơn nào. */
  filterLabel: string;
}) {
  const { data, isLoading, isError, refetch } = useBakeryOrderSummary(filter, visible);
  const rows = data?.rows ?? [];

  // Tổng cộng chỉ có nghĩa khi mọi bánh cùng đơn vị — cộng 5 Hộp với 10 Túi ra một con số vô nghĩa.
  const units = new Set(rows.map((r) => r.unit));
  const grandTotal = units.size === 1 ? rows.reduce((s, r) => s + r.total, 0) : null;

  return (
    <Modal visible={visible} title="Tổng hợp đơn" onClose={onClose}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.filter}>{filterLabel}</Text>
        {isLoading ? (
          <ActivityIndicator style={styles.state} color={colors.primary} />
        ) : isError ? (
          <Text style={[styles.state, styles.error]} onPress={() => refetch()}>
            Chưa tải được dữ liệu. Chạm để thử lại.
          </Text>
        ) : rows.length === 0 ? (
          <Text style={styles.state}>Không có đơn nào khớp bộ lọc.</Text>
        ) : (
          <>
            <Text style={styles.count}>
              {data!.orderCount} đơn · {rows.length} loại bánh
            </Text>
            {rows.map((row) => (
              <View key={row.productId} style={styles.row}>
                <View style={styles.headRow}>
                  <Text style={styles.name} numberOfLines={2}>
                    {row.name}
                  </Text>
                  <Text style={styles.total}>
                    {formatNumber(row.total)} {row.unit}
                  </Text>
                </View>
                {row.byShop.length > 0 ? (
                  <Text style={styles.shops}>{row.byShop.map((s) => `${s.shopName} ${formatNumber(s.qty)}`).join(" · ")}</Text>
                ) : null}
              </View>
            ))}
            {grandTotal != null ? (
              <View style={[styles.headRow, styles.grand]}>
                <Text style={styles.grandLabel}>Tổng cộng</Text>
                <Text style={styles.total}>
                  {formatNumber(Math.round(grandTotal * 1000) / 1000)} {rows[0].unit}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm },
  filter: { fontSize: fontSize.sm, color: colors.textMuted },
  count: { fontSize: fontSize.sm, fontWeight: "600", color: colors.text, marginTop: spacing.xs },
  state: { paddingVertical: spacing.xl, textAlign: "center", fontSize: fontSize.sm, color: colors.textFaint },
  error: { color: colors.danger },
  row: {
    paddingVertical: spacing.md,
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  name: { flex: 1, fontSize: fontSize.md, fontWeight: "600", color: colors.text },
  total: { fontSize: fontSize.md, fontWeight: "700", color: colors.text },
  shops: { fontSize: fontSize.xs, color: colors.textMuted },
  grand: {
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderStrong,
  },
  grandLabel: { flex: 1, fontSize: fontSize.md, fontWeight: "700", color: colors.text },
});
