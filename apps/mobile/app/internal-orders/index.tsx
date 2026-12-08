import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { DateRangeFilter, currentMonthRange, formatRangeLabel } from "@/components/filters/DateRangeFilter";
import { FilterBar } from "@/components/filters/FilterBar";
import { FilterSheet } from "@/components/filters/FilterSheet";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataList } from "@/components/ui/DataList";
import { ListRowCard } from "@/components/ui/ListRowCard";
import { Select } from "@/components/ui/Select";
import { useFilterSheet } from "@/hooks/useFilterSheet";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { useUserOptions } from "@/hooks/useUsers";
import { INTERNAL_ORDER_STATUS_LABEL, INTERNAL_ORDER_STATUS_OPTIONS, INTERNAL_ORDER_STATUS_TONE } from "@/lib/internalOrder";
import { formatDateOnly, formatDateVN } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, radius, spacing } from "@/lib/theme";
import type { InternalOrder, InternalOrderStatus } from "@/types";

/** Bật/tắt một trạng thái, giữ thứ tự theo danh sách trạng thái — useFilterSheet so bằng JSON nên thứ tự phải ổn định. */
function toggleStatus(current: InternalOrderStatus[], status: InternalOrderStatus): InternalOrderStatus[] {
  const next = current.includes(status) ? current.filter((s) => s !== status) : [...current, status];
  return INTERNAL_ORDER_STATUS_OPTIONS.map((o) => o.value).filter((v) => next.includes(v));
}

/** Danh sách order nội bộ — bản mobile của trang /internal-orders bên web. Quán thấy đơn mình mua lẫn đơn mình bán. */
export default function InternalOrdersScreen() {
  const router = useRouter();
  const { can, scopeAll } = useCan();
  // Lọc ngày lập mặc định TẮT, như Order bánh: lọc theo tháng sẽ làm khuất đơn dở dang từ tháng trước.
  const filter = useFilterSheet(() => ({
    statuses: [] as InternalOrderStatus[],
    buyerUserId: "",
    sellerUserId: "",
    byDate: false,
    range: currentMonthRange(),
  }));
  const { applied, draft } = filter;

  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: scopeAll });
  const list = useInfiniteList<InternalOrder>(["internal-orders"], "/internal-orders", {
    // Nhiều trạng thái gửi dạng "ORDERED,CONFIRMED"; không chọn gì = mọi trạng thái.
    status: applied.statuses.length > 0 ? applied.statuses.join(",") : undefined,
    buyerUserId: applied.buyerUserId || undefined,
    sellerUserId: applied.sellerUserId || undefined,
    from: applied.byDate ? applied.range.from : undefined,
    to: applied.byDate ? applied.range.to : undefined,
  });

  const summary: string[] = [];
  if (applied.byDate) summary.push(`Lập ${formatRangeLabel(applied.range)}`);
  if (applied.statuses.length > 2) summary.push(`${applied.statuses.length} trạng thái`);
  else summary.push(...applied.statuses.map((s) => INTERNAL_ORDER_STATUS_LABEL[s]));
  const buyerName = shops.find((s) => s.id === applied.buyerUserId)?.name;
  if (buyerName) summary.push(`Mua: ${buyerName}`);
  const sellerName = shops.find((s) => s.id === applied.sellerUserId)?.name;
  if (sellerName) summary.push(`Bán: ${sellerName}`);
  if (summary.length === 0) summary.push("Tất cả đơn");

  const header = (
    <View style={styles.header}>
      <FilterBar summary={summary} activeCount={filter.activeCount} onOpen={filter.openSheet} />
      <View style={styles.summaryRow}>
        <Text style={styles.summary}>Tổng {list.total} đơn</Text>
        {can("INTERNAL_ORDERS", "ADD") ? (
          <Button
            title="Đặt hàng"
            size="sm"
            icon={<Ionicons name="add" size={16} color={colors.onPrimary} />}
            onPress={() => router.push("/internal-orders/new")}
          />
        ) : null}
      </View>
    </View>
  );

  const shopOptions = shops.map((s) => ({ value: s.id, label: s.name }));

  return (
    <>
      <Stack.Screen options={{ title: "Order nội bộ" }} />
      <View style={styles.root}>
        <DataList
          data={list.items}
          header={header}
          keyExtractor={(item) => item.id}
          isLoading={list.isLoading}
          isRefetching={list.isRefetching}
          onRefresh={() => list.refetch()}
          onEndReached={list.loadMore}
          isFetchingMore={list.isFetchingNextPage}
          emptyMessage="Không có order nội bộ nào khớp bộ lọc."
          renderItem={(item) => (
            <ListRowCard
              title={item.code}
              subtitle={`${item.buyerUser?.name ?? "—"} đặt của ${item.sellerUser?.name ?? "—"}`}
              badge={<Badge tone={INTERNAL_ORDER_STATUS_TONE[item.status]}>{INTERNAL_ORDER_STATUS_LABEL[item.status]}</Badge>}
              onPress={() => router.push(`/internal-orders/${item.id}`)}
              meta={[
                { label: "Ngày lập", value: formatDateVN(item.createdAt) },
                { label: "Ngày giao", value: formatDateOnly(item.deliveryOn) },
                { label: "Số loại hàng", value: String(item._count?.items ?? 0) },
              ]}
            />
          )}
        />
      </View>

      <FilterSheet visible={filter.open} onClose={filter.close} onApply={filter.apply} onClear={filter.clear}>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Lọc theo ngày lập</Text>
          <Switch
            value={draft.byDate}
            onValueChange={(byDate) => filter.patchDraft({ byDate })}
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
          />
        </View>
        {draft.byDate ? (
          <DateRangeFilter value={draft.range} onChange={(range) => filter.patchDraft({ range })} label="Ngày lập" />
        ) : null}
        <View style={styles.statusField}>
          <Text style={styles.switchLabel}>Trạng thái</Text>
          <View style={styles.chips}>
            {INTERNAL_ORDER_STATUS_OPTIONS.map((opt) => {
              const active = draft.statuses.includes(opt.value);
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  onPress={() => filter.patchDraft({ statuses: toggleStatus(draft.statuses, opt.value) })}
                  style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>Không chọn trạng thái nào = tất cả.</Text>
        </View>
        {scopeAll ? (
          <>
            <Select
              label="Quán mua"
              value={draft.buyerUserId}
              onChange={(buyerUserId) => filter.patchDraft({ buyerUserId })}
              emptyLabel="Tất cả quán"
              options={shopOptions}
            />
            <Select
              label="Quán bán"
              value={draft.sellerUserId}
              onChange={(sellerUserId) => filter.patchDraft({ sellerUserId })}
              emptyLabel="Tất cả quán"
              options={shopOptions}
            />
          </>
        ) : null}
      </FilterSheet>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: spacing.md, marginBottom: spacing.xs },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  summary: { fontSize: fontSize.sm, color: colors.textMuted },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  switchLabel: { fontSize: fontSize.sm, fontWeight: "600", color: colors.textMuted },
  statusField: { gap: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipText: { fontSize: fontSize.sm, color: colors.text },
  chipTextActive: { color: colors.primary, fontWeight: "600" },
  pressed: { opacity: 0.7 },
  hint: { fontSize: fontSize.xs, color: colors.textFaint },
});
