import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, fontSize, radius, spacing } from "@/lib/theme";
import { Button } from "./Button";
import { Field, inputStyles } from "./Input";
import { Modal } from "./Modal";
import type { SelectOption } from "./Select";

interface MultiSelectProps {
  /** Các id đã tích, nối bằng dấu phẩy (`"a,b"`) — đúng dạng tham số API, xem server `utils/idList.ts`. */
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label?: string;
  /** Nhãn khi chưa tích gì, cũng là dòng đầu để bỏ chọn hết (vd "Tất cả quán"). */
  emptyLabel: string;
  /** Đơn vị khi tích từ 3 mục trở lên: "3 quán", "4 kho". */
  unit?: string;
  style?: StyleProp<ViewStyle>;
}

const SEARCH_THRESHOLD = 8;

export function splitIds(raw: string | null | undefined): string[] {
  return (raw ?? "").split(",").filter(Boolean);
}

/**
 * Chữ tóm tắt lựa chọn: một/hai tên thì ghi tên, nhiều hơn thì "3 quán". Dùng cho ô và cho dòng tóm
 * tắt bộ lọc trên màn danh sách. Không tích gì thì trả `undefined`.
 */
export function selectedIdsLabel(options: { id: string; name: string }[] | undefined, raw: string, unit = "quán") {
  const ids = new Set(splitIds(raw));
  const names = (options ?? []).filter((o) => ids.has(o.id)).map((o) => o.name);
  if (names.length === 0) return undefined;
  return names.length <= 2 ? names.join(", ") : `${names.length} ${unit}`;
}

/**
 * Ô lọc chọn NHIỀU giá trị: trông như `Select`, mở tấm trượt có ô tích bên phải mỗi dòng. Tích/bỏ
 * tích không đóng tấm trượt; bấm "Xong" hoặc nền mờ để đóng. Không tích gì = tất cả.
 */
export function MultiSelect({ value, options, onChange, label, emptyLabel, unit = "quán", style }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selected = new Set(splitIds(value));
  const showSearch = options.length >= SEARCH_THRESHOLD;
  const displayText =
    selectedIdsLabel(
      options.map((o) => ({ id: o.value, name: o.label })),
      value,
      unit,
    ) ?? emptyLabel;

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(term) || o.sublabel?.toLowerCase().includes(term),
    );
  }, [options, search]);

  function close() {
    setOpen(false);
    setSearch("");
  }

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    // Giữ thứ tự theo danh sách để chuỗi gửi đi không đổi chỉ vì tích theo thứ tự khác.
    onChange(options.filter((o) => next.has(o.value)).map((o) => o.value).join(","));
  }

  return (
    <Field label={label} style={style}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [inputStyles.control, styles.control, pressed && styles.pressed]}
      >
        <Text numberOfLines={1} style={[styles.value, selected.size > 0 && styles.valueActive]}>
          {displayText}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.textFaint} />
      </Pressable>

      <Modal
        visible={open}
        title={label ?? "Chọn"}
        onClose={close}
        footer={<Button title={selected.size > 0 ? `Xong (${selected.size})` : "Xong"} onPress={close} fullWidth />}
      >
        {showSearch ? (
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={18} color={colors.textFaint} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Tìm kiếm"
              placeholderTextColor={colors.textFaint}
              style={styles.searchInput}
              autoCorrect={false}
            />
          </View>
        ) : null}
        <FlatList
          data={visible}
          keyExtractor={(item) => item.value}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            search.trim() ? null : (
              <Row label={emptyLabel} checked={selected.size === 0} onPress={() => onChange("")} muted />
            )
          }
          ListEmptyComponent={<Text style={styles.empty}>Không tìm thấy</Text>}
          renderItem={({ item }) => (
            <Row
              label={item.label}
              sublabel={item.sublabel}
              checked={selected.has(item.value)}
              onPress={() => toggle(item.value)}
            />
          )}
        />
      </Modal>
    </Field>
  );
}

function Row({
  label,
  sublabel,
  checked,
  onPress,
  muted,
}: {
  label: string;
  sublabel?: string;
  checked: boolean;
  onPress: () => void;
  muted?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, muted && styles.rowLabelMuted]} numberOfLines={1}>
          {label}
        </Text>
        {sublabel ? (
          <Text style={styles.rowSublabel} numberOfLines={1}>
            {sublabel}
          </Text>
        ) : null}
      </View>
      <Ionicons
        name={checked ? "checkbox" : "square-outline"}
        size={22}
        color={checked ? colors.primary : colors.borderStrong}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  control: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  pressed: { opacity: 0.7 },
  value: { flex: 1, fontSize: fontSize.md, color: colors.text },
  valueActive: { color: colors.primary, fontWeight: "600" },

  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.subtle,
  },
  searchInput: { flex: 1, fontSize: fontSize.md, color: colors.text },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowPressed: { backgroundColor: colors.subtle },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: fontSize.md, color: colors.text },
  rowLabelMuted: { color: colors.textMuted },
  rowSublabel: { fontSize: fontSize.xs, color: colors.textFaint },
  empty: { textAlign: "center", color: colors.textFaint, paddingVertical: spacing.xxl, fontSize: fontSize.sm },
});
