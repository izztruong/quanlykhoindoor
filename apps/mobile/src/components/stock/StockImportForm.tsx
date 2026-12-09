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
import { formOptions, typeOptions, withVat } from "./stockImport";

interface Row {
  product: Product;
  quantity: string;
  /** Chuỗi rỗng = không gửi giá: server lấy giá nhập theo NCC của phiếu, chưa có thì 0. */
  costPrice: string;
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
  // Giá nhập chỉ cho người có quyền "Giá theo NCC" — không có quyền thì form chỉ còn số lượng. Chép theo web.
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
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  // Phạm vi SELF chỉ nhập được vào kho của quán mình (server lọc theo warehouse.shopUserId).
  const warehouseOptions = (warehouses.data ?? [])
    .filter((w) => scopeAll || w.shopUserId === currentUser?.id)
    .map((w) => ({ value: w.id, label: w.name, sublabel: w.shopUser?.name }));
  if (!warehouseId && warehouseOptions.length === 1) setWarehouseId(warehouseOptions[0].value);

  const queries = [warehouses, suppliers, products];
  const lookupError = queries.find((q) => q.error)?.error;
  const loading = queries.some((q) => q.isLoading);
  const rowAmount = (row: Row) => (number(row.quantity) || 0) * (number(row.costPrice) || 0);
  const rowVat = (row: Row) => (row.vatPercent.trim() ? number(row.vatPercent) : null);
  const total = rows.reduce((sum, row) => sum + rowAmount(row), 0);
  const totalVat = rows.reduce((sum, row) => sum + withVat(rowAmount(row), rowVat(row)), 0);

  function patch(index: number, values: Partial<Row>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...values } : r)));
  }

  // Giá KHÔNG tự điền nữa: để trống thì server lấy giá nhập theo NCC lúc lưu (chưa có thì 0) — như bản web.
  function add(product: Product) {
    setRows((prev) =>
      prev.some((r) => r.product.id === product.id)
        ? prev
        : [
            ...prev,
            {
              product,
              quantity: "1",
              costPrice: "",
              vatPercent: product.vatPercent != null ? String(Number(product.vatPercent)) : "",
              note: "",
            },
          ],
    );
    setSearch("");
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
      if (seePrices && row.costPrice.trim() && (!Number.isFinite(number(row.costPrice)) || number(row.costPrice) < 0))
        return setError(`${row.product.name}: giá vốn phải là số không âm.`);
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
          // Trống (hoặc không có quyền xem giá) → không gửi, server tra giá NCC. Không có quyền thì cũng không gửi VAT.
          ...(seePrices && r.costPrice.trim() ? { costPrice: number(r.costPrice) } : {}),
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
            search={search}
            onSearch={setSearch}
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
                    {seePrices && (
                      <>
                        <Input
                          containerStyle={{ flex: 1 }}
                          label="Giá vốn"
                          keyboardType="decimal-pad"
                          placeholder="Trống = giá NCC"
                          value={row.costPrice}
                          onChangeText={(costPrice) => patch(i, { costPrice })}
                        />
                        <Input
                          containerStyle={{ width: 80 }}
                          label="VAT (%)"
                          keyboardType="decimal-pad"
                          placeholder="0"
                          value={row.vatPercent}
                          onChangeText={(vatPercent) => patch(i, { vatPercent })}
                        />
                      </>
                    )}
                  </View>
                  <Input label="Ghi chú hàng hoá" value={row.note} onChangeText={(note) => patch(i, { note })} />
                  {seePrices && row.costPrice.trim() ? (
                    <>
                      <InfoRow label="Giá VAT" value={formatCurrency(withVat(number(row.costPrice) || 0, rowVat(row)))} />
                      <InfoRow label="Tiền vốn" value={formatCurrency(rowAmount(row))} />
                      <InfoRow label="Tiền vốn VAT" value={formatCurrency(withVat(rowAmount(row), rowVat(row)))} />
                    </>
                  ) : null}
                  <Button title="Bỏ dòng" variant="ghost" size="sm" onPress={() => setRows((prev) => prev.filter((_, j) => j !== i))} />
                </CardBody>
              </Card>
            );
          })}
          {seePrices ? (
            <>
              <InfoRow label="Tổng tiền vốn" value={formatCurrency(total)} />
              <InfoRow label="Tổng tiền có VAT" value={formatCurrency(totalVat)} />
              {rows.some((r) => !r.costPrice.trim()) ? (
                <Text style={{ color: colors.textMuted }}>Dòng để trống giá sẽ lấy giá nhập theo NCC khi lưu (chưa có giá thì 0) — chưa tính vào tổng.</Text>
              ) : null}
            </>
          ) : (
            <Text style={{ color: colors.textMuted }}>Chỉ cần nhập số lượng — giá vốn tự lấy theo bảng giá NCC.</Text>
          )}
          {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
          <Button title="Lưu phiếu" loading={create.isPending} disabled={!!lookupError} onPress={submit} fullWidth />
        </Screen>
      )}
    </>
  );
}
