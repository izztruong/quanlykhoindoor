import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DataList } from "@/components/ui/DataList";
import { ListRowCard } from "@/components/ui/ListRowCard";
import { Screen, ErrorState } from "@/components/ui/Screen";
import { FilterBar } from "@/components/filters/FilterBar";
import { FilterSheet } from "@/components/filters/FilterSheet";
import { currentMonthRange, DateRangeFilter, formatRangeLabel } from "@/components/filters/DateRangeFilter";
import { useFilterSheet } from "@/hooks/useFilterSheet";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import type { MaterialTransferListRow } from "@/hooks/useMaterialTransfers";
import { formatDateVN } from "@/lib/format";
import { MATERIAL_TRANSFER_STATUS_LABEL, MATERIAL_TRANSFER_STATUS_OPTIONS, MATERIAL_TRANSFER_STATUS_TONE } from "@/lib/materialTransfer";
import { useCan } from "@/lib/permissions";
import { spacing } from "@/lib/theme";

export default function MaterialTransfersScreen() {
  const { can } = useCan();
  const router = useRouter();
  const filter = useFilterSheet(() => ({ range: currentMonthRange(), status: "" }));
  const list = useInfiniteList<MaterialTransferListRow>(
    ["material-transfers"],
    "/material-transfers",
    { ...filter.applied.range, status: filter.applied.status || undefined },
    { enabled: can("MATERIAL_TRANSFERS") },
  );
  const summary = [formatRangeLabel(filter.applied.range)];
  if (filter.applied.status) summary.push(MATERIAL_TRANSFER_STATUS_LABEL[filter.applied.status as keyof typeof MATERIAL_TRANSFER_STATUS_LABEL]);
  return <><Stack.Screen options={{ title: "Phiếu điều chuyển" }} />
    <Screen scroll={false}>
      {!can("MATERIAL_TRANSFERS") ? <ErrorState message="Bạn không có quyền xem phiếu điều chuyển." /> : <>
        <View style={{ padding: spacing.lg, gap: spacing.md }}>
          <FilterBar activeCount={filter.activeCount} summary={summary} onOpen={filter.openSheet} />
          {can("MATERIAL_TRANSFERS", "ADD") && <Button title="Tạo phiếu" onPress={() => router.push("/material-transfers/new")} />}
        </View>
        {list.error && <ErrorState message={list.error.message} />}
        <DataList data={list.items} keyExtractor={(r) => r.id} isLoading={list.isLoading} isRefetching={list.isRefetching}
          onRefresh={() => list.refetch()} onEndReached={list.loadMore} isFetchingMore={list.isFetchingNextPage}
          renderItem={(r) => <ListRowCard title={r.code} subtitle={`${r.fromUser.name} → ${r.toUser.name}`} onPress={() => router.push(`/material-transfers/${r.id}`)}
            badge={r.status ? <Badge tone={MATERIAL_TRANSFER_STATUS_TONE[r.status]}>{MATERIAL_TRANSFER_STATUS_LABEL[r.status]}</Badge> : undefined}
            meta={[{ label: "Thời gian", value: formatDateVN(r.transferAt) }, { label: "Số dòng", value: r._count ? String(r._count.items) : "—" },
              { label: "Người tạo", value: r.createdBy?.name ?? "—" }, { label: "Ghi chú", value: r.note || "—" }]} />} />
        <FilterSheet visible={filter.open} onClose={filter.close} onApply={filter.apply} onClear={filter.clear}>
          <DateRangeFilter value={filter.draft.range} onChange={(range) => filter.patchDraft({ range })} />
          <Select label="Trạng thái" emptyLabel="Tất cả" value={filter.draft.status} options={MATERIAL_TRANSFER_STATUS_OPTIONS}
            onChange={(status) => filter.patchDraft({ status })} />
        </FilterSheet>
      </>}
    </Screen>
  </>;
}
