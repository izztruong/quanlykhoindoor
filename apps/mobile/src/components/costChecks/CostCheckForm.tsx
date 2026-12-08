import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { InfoRow } from "@/components/ui/InfoRow";
import { Input } from "@/components/ui/Input";
import { ErrorState, Screen } from "@/components/ui/Screen";
import { Select } from "@/components/ui/Select";
import { useCostCheckPosPreview, useCreateCostCheck } from "@/hooks/useCostChecks";
import { useStockChecks } from "@/hooks/useStockChecks";
import { useUserOptions } from "@/hooks/useUsers";
import { buildCostCheckInput } from "@/lib/costCheck";
import { ApiError } from "@/lib/apiClient";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, fontSize, spacing } from "@/lib/theme";

export function CostCheckForm() {
  const { can } = useCan();
  return <>
    <Stack.Screen options={{ title: "Tạo phiếu Check Cost" }} />
    {can("COST_CHECKS", "ADD") ? <FormContent /> : <ErrorState message="Bạn không có quyền tạo phiếu Check Cost." />}
  </>;
}

function FormContent() {
  const router = useRouter();
  const { user: currentUser, scopeAll } = useCan();
  const users = useUserOptions();
  const create = useCreateCostCheck();
  // Không có phạm vi mọi quán thì chỉ lập được phiếu cho quán mình — ô chọn còn một dòng, điền sẵn.
  const shopOptions = (users.data ?? [])
    .filter((u) => scopeAll || u.id === currentUser?.id)
    .map((u) => ({ value: u.id, label: u.name }));
  const [userId, setUserId] = useState("");
  if (!scopeAll && currentUser && !userId) setUserId(currentUser.id);
  const [openingStockCheckId, setOpeningStockCheckId] = useState("");
  const [closingStockCheckId, setClosingStockCheckId] = useState("");
  const [discountTra, setDiscountTra] = useState("");
  const [discountDav, setDiscountDav] = useState("");
  const [discountBanh, setDiscountBanh] = useState("");
  const [note, setNote] = useState("");
  // Mặc định TẮT: mọi phiếu từ trước tới nay đều tính theo giá chưa thuế.
  const [useVat, setUseVat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stockChecks = useStockChecks({ createdById: userId, pageSize: 500 }, { enabled: Boolean(userId) });
  const stockOptions = (stockChecks.data?.items ?? []).map((r) => ({
    value: r.id, label: `${r.code} — ${formatDateTime(r.checkedAt)}`,
  }));
  const loadError = users.error || (userId ? stockChecks.error : null);

  const periodReady = Boolean(userId && openingStockCheckId && closingStockCheckId && openingStockCheckId !== closingStockCheckId);
  const preview = useCostCheckPosPreview({
    userId: periodReady ? userId : "",
    openingStockCheckId: periodReady ? openingStockCheckId : "",
    closingStockCheckId: periodReady ? closingStockCheckId : "",
  });
  const previewError = preview.error instanceof ApiError ? preview.error.message : null;
  // Chỉ cần MỘT trong hai nguồn bán ra — server cũng chỉ chặn 409 khi cả POS lẫn order nội bộ đều rỗng.
  const hasSalesData = !!preview.data && (preview.data.cellCount > 0 || (preview.data.internal?.lineCount ?? 0) > 0);

  function submit() {
    if (create.isPending) return;
    setError(null);
    try {
      const data = buildCostCheckInput({
        userId, openingStockCheckId, closingStockCheckId, note, discountTra, discountDav, discountBanh, useVat,
      });
      create.mutate(data, {
        onSuccess: (created) => router.replace(`/cost-checks/${created.id}`),
        // Kỳ không có doanh số POS thì server trả 409 kèm hướng dẫn — hiện nguyên văn, đừng rút gọn.
        onError: (err) => setError(err instanceof Error ? err.message : "Tạo phiếu thất bại."),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vui lòng kiểm tra thông tin phiếu.");
    }
  }

  return <Screen>
    <Card>
      <CardHeader><CardTitle>Thông tin chung</CardTitle></CardHeader>
      <CardBody style={styles.fields}>
        <Select label="Quán" required value={userId} options={shopOptions}
          disabled={create.isPending || users.isLoading || !scopeAll} onChange={(value) => {
            setUserId(value); setOpeningStockCheckId(""); setClosingStockCheckId("");
          }} />
        <Select label="Phiếu kiểm kê đầu kỳ" required value={openingStockCheckId} options={stockOptions}
          disabled={!userId || stockChecks.isLoading || create.isPending} onChange={setOpeningStockCheckId} />
        <Select label="Phiếu kiểm kê cuối kỳ" required value={closingStockCheckId} options={stockOptions}
          disabled={!userId || stockChecks.isLoading || create.isPending} onChange={setClosingStockCheckId} />
        {userId && stockChecks.isSuccess && !stockOptions.length && <Text style={styles.muted}>Quán chưa có phiếu kiểm kê để chọn.</Text>}
        <Input label="Khuyến mãi Trà" keyboardType="decimal-pad" value={discountTra} onChangeText={setDiscountTra} editable={!create.isPending} />
        <Input label="Khuyến mãi ĐAV" keyboardType="decimal-pad" value={discountDav} onChangeText={setDiscountDav} editable={!create.isPending} />
        <Input label="Khuyến mãi bánh" keyboardType="decimal-pad" value={discountBanh} onChangeText={setDiscountBanh} editable={!create.isPending} />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Dùng VAT</Text>
          <Switch
            value={useVat}
            disabled={create.isPending}
            onValueChange={setUseVat}
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
          />
        </View>
        <Text style={styles.muted}>
          Bật thì giá vốn và giá bán được cộng VAT theo % khai ở từng hàng hoá và từng món (giá trong danh mục là giá
          trước thuế). Hàng chưa khai VAT giữ giá nguyên. Lựa chọn này chốt cứng vào phiếu.
        </Text>
        <Input label="Ghi chú" multiline value={note} onChangeText={setNote} editable={!create.isPending} />
      </CardBody>
    </Card>
    {loadError && <>
      <ErrorState message={loadError.message} />
      <Button title="Thử tải lại danh mục" variant="secondary" onPress={() => {
        void users.refetch(); if (userId) void stockChecks.refetch();
      }} />
    </>}
    <Card>
      <CardHeader><CardTitle>Doanh số POS trong kỳ</CardTitle></CardHeader>
      <CardBody style={styles.fields}>
        <Text style={styles.muted}>SL đã bán lấy tự động từ doanh số POS.</Text>
        {!periodReady ? (
          <Text style={styles.faint}>Chọn quán và 2 phiếu kiểm kê khác nhau để xem doanh số sẽ dùng.</Text>
        ) : preview.isLoading ? (
          <Text style={styles.faint}>Đang tải doanh số...</Text>
        ) : previewError ? (
          <Text style={styles.error}>{previewError}</Text>
        ) : !hasSalesData ? (
          <Text style={styles.error}>
            Kỳ này chưa có dữ liệu doanh số POS nào (cũng không có order nội bộ bán cho quán khác) nên không tạo được phiếu. Nhập trên web rồi quay lại. Nếu đã nhập mà
            vẫn báo thiếu thì kiểm tra Ánh xạ món POS — còn một tên chưa ánh xạ thì cả file không ghi dòng nào.
          </Text>
        ) : (
          <>
            {preview.data && (preview.data.internal?.lineCount ?? 0) > 0 ? (
              <InfoRow
                label="Bán nội bộ cho quán khác"
                value={`${formatNumber(preview.data.internal?.lineCount ?? 0)} dòng · ${formatCurrency(preview.data.internal?.amount ?? 0)}`}
              />
            ) : null}
            <InfoRow label="Tổng SL đã bán" value={formatNumber(preview.data.totalQuantity)} />
            <InfoRow label="Số món" value={formatNumber(preview.data.items.length)} />
            <InfoRow
              label="Ngày có dữ liệu"
              value={`${preview.data.coverage.daysWithData}/${preview.data.coverage.expectedDays}`}
            />
            {preview.data.coverage.missingDays.length > 0 ? (
              <Text style={styles.warning}>
                Thiếu dữ liệu POS {preview.data.coverage.missingDays.length}/{preview.data.coverage.expectedDays} ngày.
                Nếu quán có bán những ngày đó thì cột &quot;Theo công thức&quot; và doanh thu của phiếu sẽ bị thiếu.
              </Text>
            ) : null}
            {preview.data.coverage.skippedPreparedItems.length > 0 ? (
              <Text style={styles.warning}>
                Đã bỏ qua {preview.data.coverage.skippedPreparedItems.length} món đồ pha sẵn có trong doanh số POS:{" "}
                {preview.data.coverage.skippedPreparedItems.join(", ")} — nên sửa lại ánh xạ món POS.
              </Text>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
    {error && <Text style={styles.error}>{error}</Text>}
    <Button
      title="Tạo phiếu"
      loading={create.isPending}
      disabled={!hasSalesData}
      onPress={submit}
    />
  </Screen>;
}

const styles = StyleSheet.create({
  fields: { gap: spacing.md },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  switchLabel: { fontSize: fontSize.sm, fontWeight: "500", color: colors.textMuted },
  muted: { fontSize: fontSize.sm, color: colors.textMuted },
  faint: { fontSize: fontSize.sm, color: colors.textFaint },
  warning: { fontSize: fontSize.sm, color: colors.warning },
  error: { fontSize: fontSize.sm, color: colors.danger },
});
