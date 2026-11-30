import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Input } from "./Input";
import { SearchBar } from "./SearchBar";
import { fold, matchesAllTerms } from "@/lib/textSearch";
import { colors, fontSize, spacing } from "@/lib/theme";

export interface QuantityProduct {
  id: string;
  code: string;
  name: string;
  unit?: { name: string } | null;
}

interface ProductQuantityListProps {
  products: QuantityProduct[];
  /** SL đang gõ theo productId — chuỗi thô, để trống = không đặt. */
  quantities: Record<string, string>;
  onQuantityChange: (productId: string, value: string) => void;
  /** Có thì hiện ô "Ghi chú dòng" — chỉ ở hàng đã gõ SL, cho đỡ rối. */
  notes?: Record<string, string>;
  onNoteChange?: (productId: string, value: string) => void;
  emptyMessage?: string;
}

/**
 * Bày sẵn mọi hàng của một nhóm để gõ SL — bản mobile của ProductQuantityTable bên web. Ô tìm riêng
 * của nhóm, không dấu, theo từ. Thường đặt trong `GroupSection` để chỉ nhóm đang mở mới dựng ô nhập.
 */
export function ProductQuantityList({
  products,
  quantities,
  onQuantityChange,
  notes,
  onNoteChange,
  emptyMessage = "Không có hàng hoá nào trong nhóm này.",
}: ProductQuantityListProps) {
  const [query, setQuery] = useState("");
  const filtered = query.trim() ? products.filter((p) => matchesAllTerms(fold(`${p.name} ${p.code}`), query)) : products;

  if (products.length === 0) return <Text style={styles.emptyRow}>{emptyMessage}</Text>;

  return (
    <View>
      <View style={styles.search}>
        <SearchBar value={query} onChange={setQuery} placeholder="Tìm theo tên hoặc mã..." />
      </View>
      {filtered.length === 0 ? (
        <Text style={styles.emptyRow}>Không tìm thấy hàng hoá khớp ô tìm.</Text>
      ) : (
        filtered.map((product) => {
          const value = quantities[product.id] ?? "";
          const unit = product.unit?.name;
          return (
            <View key={product.id} style={[styles.itemRow, value.trim() !== "" && styles.itemFilled]}>
              <Text style={styles.itemName} numberOfLines={2}>
                {product.name}
              </Text>
              <Text style={styles.itemMeta}>
                {product.code}
                {unit ? ` · ${unit}` : ""}
              </Text>
              <Input
                label={unit ? `SL đặt (${unit})` : "SL đặt"}
                keyboardType="decimal-pad"
                value={value}
                onChangeText={(text) => onQuantityChange(product.id, text)}
              />
              {onNoteChange && value.trim() !== "" ? (
                <Input
                  label="Ghi chú dòng"
                  value={notes?.[product.id] ?? ""}
                  onChangeText={(text) => onNoteChange(product.id, text)}
                />
              ) : null}
            </View>
          );
        })
      )}
    </View>
  );
}

/** Đọc SL gõ tay: nhận cả "0,5". Trống = null (không đặt); gõ sai = NaN để form báo đúng hàng. */
export function parseQuantityInput(raw: string | undefined): number | null {
  const text = (raw ?? "").trim();
  if (text === "") return null;
  return Number(text.replace(",", "."));
}

const styles = StyleSheet.create({
  search: { padding: spacing.md },
  itemRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  itemFilled: { backgroundColor: colors.primarySoft },
  itemName: { fontSize: fontSize.md, fontWeight: "600", color: colors.text },
  itemMeta: { fontSize: fontSize.xs, color: colors.textFaint },
  emptyRow: { padding: spacing.lg, fontSize: fontSize.sm, color: colors.textFaint, textAlign: "center" },
});
