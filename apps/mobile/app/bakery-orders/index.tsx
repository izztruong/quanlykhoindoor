import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { BakeryOrderSummarySheet } from "@/components/bakeryOrders/BakeryOrderSummarySheet";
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
import {
  BAKERY_ORDER_STATUS_LABEL,
  BAKERY_ORDER_STATUS_OPTIONS,
  BAKERY_ORDER_STATUS_TONE,
  bakeryOrderStatusLabel,
} from "@/lib/bakeryOrder";
import { formatDateOnly, formatDateVN } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";
import type { AuthUser, BakeryOrder, BakeryOrderStatus } from "@/types";

/**
 * Mỗi vai trò mở danh sách ra là thấy ngay việc của mình — y như bản web: tiệm bánh thấy đơn chờ xác
 * nhận, người vận chuyển thấy đơn chờ lấy. Quán và admin thấy hết.
 */
function defaultStatus(user: AuthUser | null | undefined): BakeryOrderStatus | "" {
  if (!user || user.isSystem) return "";
  if (user.isBakery) return "ORDERED";
  if (!user.isShop && user.permissions.includes("BAKERY_ORDERS.PICKUP")) return "CONFIRMED";
  return "";
}

export default function BakeryOrdersScreen() {
  const router = useRouter();
  const { user, can, scopeAll } = useCan();
  // Lọc ngày lập mặc định TẮT: luôn lọc theo tháng sẽ làm khuất đơn còn dở đặt từ tháng trước (vd đơn
  // chờ tiệm bánh xác nhận qua ranh tháng). Bật công tắc mới gửi from/to.
  const filter = useFilterSheet(() => ({
    status: defaultStatus(user) as string,
    shopUserId: "",
    byDate: false,
    range: currentMonthRange(),
  }));
  const { applied, draft } = filter;

  const { data: shops = [] } = useUserOptions({ scope: "shopOnly", enabled: scopeAll });
  // Một bộ tham số dùng chung cho danh sách và tấm "Tổng hợp đơn" — để tổng luôn khớp đúng các đơn đang thấy.
  const listParams = {
    status: applied.status || undefined,
    shopUserId: applied.shopUserId || undefined,
    from: applied.byDate ? applied.range.from : undefined,
    to: applied.byDate ? applied.range.to : undefined,
  };
  const list = useInfiniteList<BakeryOrder>(["bakery-orders"], "/bakery-orders", listParams);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const summary: string[] = [];
  if (applied.byDate) summary.push(`Lập ${formatRangeLabel(applied.range)}`);
  if (applied.status) summary.push(BAKERY_ORDER_STATUS_LABEL[applied.status as BakeryOrderStatus]);
  const shopName = shops.find((s) => s.id === applied.shopUserId)?.name;
  if (shopName) summary.push(shopName);
  if (summary.length === 0) summary.push("Tất cả đơn");

  const header = (
    <View style={styles.header}>
      <FilterBar summary={summary} activeCount={filter.activeCount} onOpen={filter.openSheet} />
      <View style={styles.summaryRow}>
        <Text style={styles.summary}>Tổng {list.total} đơn</Text>
        <View style={styles.actions}>
          <Button
            title="Tổng hợp đơn"
            size="sm"
            variant="secondary"
            icon={<Ionicons name="calculator-outline" size={16} color={colors.text} />}
            onPress={() => setSummaryOpen(true)}
          />
          {can("BAKERY_ORDERS", "ADD") ? (
            <Button
              title="Đặt bánh"
              size="sm"
              icon={<Ionicons name="add" size={16} color={colors.onPrimary} />}
              onPress={() => router.push("/bakery-orders/new")}
            />
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: "Order bánh" }} />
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
          emptyMessage="Không có order bánh nào khớp bộ lọc."
          renderItem={(item) => (
            <ListRowCard
              title={item.code}
              subtitle={`${item.shopUser?.name ?? "—"} · ${item.supplier?.name ?? "—"}`}
              badge={<Badge tone={BAKERY_ORDER_STATUS_TONE[item.status]}>{bakeryOrderStatusLabel(item)}</Badge>}
              onPress={() => router.push(`/bakery-orders/${item.id}`)}
              meta={[
                { label: "Ngày lập", value: formatDateVN(item.createdAt) },
                { label: "Ngày giao", value: formatDateOnly(item.deliveryOn) },
                { label: "Số loại bánh", value: String(item._count?.items ?? 0) },
                ...(item.needsDelivery ? [] : [{ label: "Vận chuyển", value: "Không cần" }]),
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
        <Select
          label="Trạng thái"
          value={draft.status}
          onChange={(status) => filter.patchDraft({ status })}
          emptyLabel="Tất cả trạng thái"
          options={BAKERY_ORDER_STATUS_OPTIONS}
          searchable={false}
        />
        {scopeAll ? (
          <Select
            label="Quán"
            value={draft.shopUserId}
            onChange={(shopUserId) => filter.patchDraft({ shopUserId })}
            emptyLabel="Tất cả quán"
            options={shops.map((s) => ({ value: s.id, label: s.name }))}
          />
        ) : null}
      </FilterSheet>

      <BakeryOrderSummarySheet
        visible={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        filter={listParams}
        filterLabel={summary.join(" · ")}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { gap: spacing.md, marginBottom: spacing.xs },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  summary: { fontSize: fontSize.sm, color: colors.textMuted },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  switchLabel: { fontSize: fontSize.sm, fontWeight: "600", color: colors.textMuted },
});
