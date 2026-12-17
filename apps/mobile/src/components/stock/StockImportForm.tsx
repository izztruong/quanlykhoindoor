import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardTitle } from "@/components/ui/Card";
import { DateTimeField } from "@/components/ui/DateTimeField";
import { InfoRow } from "@/components/ui/InfoRow";
import { Input } from "@/components/ui/Input";
import { ErrorState, LoadingState, Screen } from "@/components/ui/Screen";
import { Select } from "@/components/ui/Select";
import { useProducts, useSuppliers, useWarehouses } from "@/hooks/useCatalog";
import { useCreateStockImport } from "@/hooks/useStockImports";
import { formatCurrency } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { colors, spacing } from "@/lib/theme";
import type { Product } from "@/types";
import { ProductAdder } from "./ProductAdder";
import { formOptions, typeOptions } from "./stockImport";

interface Row {
  product: Product;
  quantity: string;
  /** GIÁ XUẤT, gợi ý theo giá hàng hoá. Chuỗi rỗng = không gửi: server lấy giá hàng hoá. */
  exportPrice: string;
  /** Chuỗi rỗng = không VAT (gửi `null`). Điền sẵn theo VAT danh mục khi thêm hàng. */
  vatPercent: string;
  note: string;
}
const number = (value: string) => (value.trim() ? Number(value.replace(",", ".")) : NaN);

/**
 * Tạo phiếu nhập kho. Khác bản cũ (dùng chung với phiếu xuất) ở ba chỗ, đều do server chốt:
 * NCC **bắt buộc**, không có ô Khách hàng, và không có ô Trạng thái — phiếu luôn COMPLETED, vì phiếu
 * nháp sẽ không được Check Cost tính mà chẳng có dấu hiệu gì.
 *
 * Thời gian phải có GIỜ: đó là mốc kỳ Check Cost, ngày trần 00:00 làm hàng nhập cùng ngày với phiếu
 * kiểm đầu kỳ rơi ra ngoài kỳ.
 */
export function StockImportForm() {
  const router = useRouter();
  const { can, user: currentUser, scopeAll } = useCan();
  // VAT đi với giá nhập nên chỉ hiện cho người có quyền "Giá theo NCC". Giá xuất thì ai lập phiếu cũng gõ được. Chép theo web.
  const seePrices = can("SUPPLIER_PRICES", "VIEW");
  const create = useCreateStockImport();
  const warehouses = useWarehouses();
  const suppliers = useSuppliers();
  const products = useProducts({ activeOnly: true });

  const [type, setType] = useState("PURCHASE");
  const [warehouseId, setWarehouseId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [form, setForm] = useState("CASH");
  const [transactionAt, setTransactionAt] = useState(() => new Date());
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");

  // Phạm vi SELF chỉ nhập được vào kho của quán mình (server lọc theo warehouse.shopUserId).
  const warehouseOptions = (warehouses.data ?? [])
    .filter((w) => scopeAll || w.shopUserId === currentUser?.id)
    .map((w) => ({ value: w.id, label: w.name, sublabel: w.shopUser?.name }));
  if (!warehouseId && warehouseOptions.length === 1) setWarehouseId(warehouseOptions[0].value);

  const queries = [warehouses, suppliers, products];
  const lookupError = queries.find((q) => q.error)?.error;
  const loading = queries.some((q) => q.isLoading);
  const rowAmount = (row: Row) => (number(row.quantity) || 0) * (number(row.exportPrice) || 0);
  const rowVat = (row: Row) => (row.vatPercent.trim() ? number(row.vatPercent) : null);
  // Chỉ có tổng tiền XUẤT: giá nhập server mới biết (giá NCC, không có thì bằng giá xuất).
  const totalExport = rows.reduce((sum, row) => sum + rowAmount(row), 0);

  function patch(index: number, values: Partial<Row>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...values } : r)));
  }

  // Gợi ý giá xuất và VAT theo danh mục, cả hai vẫn sửa tay được — như bản web.
  function add(product: Product) {
    setRows((prev) =>
      prev.some((r) => r.product.id === product.id)
        ? prev
        : [
            ...prev,
            {
              product,
              quantity: "1",
              exportPrice: String(Number(product.costPrice)),
              vatPercent: product.vatPercent != null ? String(Number(product.vatPercent)) : "",
              note: "",
            },
          ],
    );
  }

  function submit() {
    if (create.isPending || !can("STOCK_IMPORTS", "ADD")) return;
    setError("");
    if (!warehouseId) return setError("Vui lòng chọn kho hàng.");
    if (!supplierId) return setError("Vui lòng chọn nhà cung cấp.");
    if (!rows.length) return setError("Cần ít nhất 1 hàng hoá.");
    for (const row of rows) {
      if (!Number.isFinite(number(row.quantity)) || number(row.quantity) <= 0)
        return setError(`${row.product.name}: số lượng phải lớn hơn 0.`);
      if (row.exportPrice.trim() && (!Number.isFinite(number(row.exportPrice)) || number(row.exportPrice) < 0))
        return setError(`${row.product.name}: giá xuất phải là số không âm.`);
      const vat = rowVat(row);
      if (vat != null && (!Number.isFinite(vat) || vat < 0 || vat > 100))
        return setError(`${row.product.name}: VAT phải là số từ 0 đến 100.`);
    }
    create.mutate(
      {
        type,
        warehouseId,
        supplierId,
        form,
        transactionAt: transactionAt.toISOString(),
        note: note || undefined,
        items: rows.map((r) => ({
          productId: r.product.id,
          quantity: number(r.quantity),
          // Giá xuất trống → không gửi, server lấy giá hàng hoá. Không thấy ô VAT thì không gửi VAT.
          ...(r.exportPrice.trim() ? { exportPrice: number(r.exportPrice) } : {}),
          ...(seePrices ? { vatPercent: rowVat(r) } : {}),
          note: r.note || undefined,
        })),
      },
      { onSuccess: (created) => router.replace(`/stock/imports/${created.id}`) },
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: "Tạo phiếu nhập kho" }} />
      {!can("STOCK_IMPORTS", "ADD") ? (
        <ErrorState message="Bạn không có quyền tạo phiếu này." />
      ) : loading ? (
        <LoadingState />
      ) : (
        <Screen>
          {lookupError && (
            <>
              <ErrorState message={lookupError.message} />
              <Button title="Tải lại danh mục" onPress={() => queries.forEach((q) => q.refetch())} />
            </>
          )}
          <Card>
            <CardBody style={{ paddingTop: spacing.lg, gap: spacing.lg }}>
              <Select label="Loại phiếu" value={type} options={typeOptions} onChange={setType} />
              <Select
                label="Kho hàng"
                required
                value={warehouseId}
                options={warehouseOptions}
                onChange={setWarehouseId}
              />
              <DateTimeField label="Thời gian" value={transactionAt} onChange={setTransactionAt} />
              <Select
                label="Nhà cung cấp"
                required
                value={supplierId}
                options={(suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
                onChange={setSupplierId}
              />
              <Select label="Hình thức" value={form} options={formOptions} onChange={setForm} />
              <Input label="Ghi chú" value={note} onChangeText={setNote} multiline />
            </CardBody>
          </Card>
          <ProductAdder
            products={products.data ?? []}
            selectedIds={new Set(rows.map((r) => r.product.id))}
            onAdd={add}
          />
          {rows.map((row, i) => {
            return (
              <Card key={row.product.id}>
                <CardBody style={{ paddingTop: spacing.lg, gap: spacing.md }}>
                  <CardTitle>{row.product.name}</CardTitle>
                  <Text style={{ color: colors.textMuted }}>
                    {row.product.code} · {row.product.unit.name}
                  </Text>
                  <View style={{ flexDirection: "row", gap: spacing.md }}>
                    <Input
                      containerStyle={{ flex: 1 }}
                      label="Số lượng"
                      required
                      keyboardType="decimal-pad"
                      value={row.quantity}
                      onChangeText={(quantity) => patch(i, { quantity })}
                    />
                    <Input
                      containerStyle={{ flex: 1 }}
                      label="Giá xuất"
                      keyboardType="decimal-pad"
                      placeholder="Trống = giá hàng hoá"
                      value={row.exportPrice}
                      onChangeText={(exportPrice) => patch(i, { exportPrice })}
                    />
                    {seePrices && (
                      <Input
                        containerStyle={{ width: 80 }}
                        label="VAT (%)"
                        keyboardType="decimal-pad"
                        placeholder="0"
                        value={row.vatPercent}
                        onChangeText={(vatPercent) => patch(i, { vatPercent })}
                      />
                    )}
                  </View>
                  <Input label="Ghi chú hàng hoá" value={row.note} onChangeText={(note) => patch(i, { note })} />
                  {row.exportPrice.trim() ? <InfoRow label="Thành tiền xuất" value={formatCurrency(rowAmount(row))} /> : null}
                  <Button title="Bỏ dòng" variant="ghost" size="sm" onPress={() => setRows((prev) => prev.filter((_, j) => j !== i))} />
                </CardBody>
              </Card>
            );
          })}
          <InfoRow label="Tổng tiền xuất" value={formatCurrency(totalExport)} />
          {rows.some((r) => !r.exportPrice.trim()) ? (
            <Text style={{ color: colors.textMuted }}>Dòng để trống giá xuất sẽ lấy giá hàng hoá khi lưu — chưa tính vào tổng.</Text>
          ) : null}
          {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
          <Button title="Lưu phiếu" loading={create.isPending} disabled={!!lookupError} onPress={submit} fullWidth />
        </Screen>
      )}
    </>
  );
}
