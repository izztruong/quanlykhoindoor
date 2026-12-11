import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SearchBar } from "@/components/ui/SearchBar";
import { filterSuggestions } from "@/lib/searchSuggestions";
import { colors, fontSize, radius, spacing } from "@/lib/theme";

type Item = { id: string; code: string; name: string };

/**
 * Ô "thêm dòng" của các form nhiều dòng: bấm vào mở TẤM TRƯỢT có ô tìm, gợi ý nằm ngay dưới ô tìm.
 *
 * Không đặt ô tìm + danh sách gợi ý thẳng trong form nữa: ô tìm nằm giữa màn hình nên gợi ý hiện ra
 * BÊN DƯỚI nó, đúng chỗ bàn phím che — ScrollView của `Screen` không tự cuộn để lộ phần đó (iOS còn
 * không thu nhỏ màn hình khi bàn phím mở). `ui/Modal` đã tự né bàn phím ở cả hai nền tảng, nên trong
 * tấm trượt danh sách gợi ý luôn nằm phía trên bàn phím. Đừng bọc thêm KeyboardAvoidingView ở đây.
 *
 * Chọn xong tấm trượt VẪN MỞ và ô tìm được xoá — phiếu thường thêm nhiều hàng liền nhau; hàng đã thêm
 * tự rời khỏi gợi ý nhờ `selectedIds`.
 */
export function ItemAdder<T extends Item>({
  items,
  selectedIds,
  onAdd,
  placeholder,
  title,
  noun,
  subtitle,
}: {
  items: T[];
  selectedIds: Set<string>;
  onAdd: (item: T) => void;
  /** Chữ trên nút ở form, vd "Thêm hàng hoá: tìm mã hoặc tên". */
  placeholder: string;
  /** Tiêu đề tấm trượt. */
  title: string;
  /** Tên loại dòng trong câu thông báo, vd "hàng hoá". */
  noun: string;
  subtitle: (item: T) => string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const suggestions = filterSuggestions(items, selectedIds, search, 30);

  function close() {
    setOpen(false);
    setSearch("");
    setLastAdded(null);
  }

  function pick(item: T) {
    onAdd(item);
    setLastAdded(item.name);
    setSearch("");
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={placeholder}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Ionicons name="search" size={18} color={colors.textFaint} />
        <Text style={styles.triggerText} numberOfLines={1}>
          {placeholder}
        </Text>
        <Ionicons name="add-circle" size={20} color={colors.primary} />
      </Pressable>

      <Modal visible={open} title={title} onClose={close} footer={<Button title="Xong" onPress={close} fullWidth />}>
        <View style={styles.searchWrap}>
          <SearchBar value={search} onChange={setSearch} placeholder="Tìm mã hoặc tên" autoFocus />
          {lastAdded ? <Text style={styles.added}>Đã thêm: {lastAdded}</Text> : null}
        </View>
        <FlatList
          data={suggestions}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {search.trim() ? `Không có ${noun} phù hợp để thêm.` : `Gõ mã hoặc tên ${noun} để tìm.`}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Thêm ${item.name}`}
              onPress={() => pick(item)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{item.name}</Text>
                <Text style={styles.rowSub}>{subtitle(item)}</Text>
              </View>
              <Ionicons name="add" size={20} color={colors.primary} />
            </Pressable>
          )}
        />
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  triggerText: { flex: 1, fontSize: fontSize.md, color: colors.textFaint },
  pressed: { opacity: 0.7 },
  searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xs },
  added: { fontSize: fontSize.sm, color: colors.success },
  list: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowName: { fontSize: fontSize.md, fontWeight: "600", color: colors.text },
  rowSub: { fontSize: fontSize.sm, color: colors.textMuted },
  empty: { paddingVertical: spacing.lg, textAlign: "center", color: colors.textMuted, fontSize: fontSize.sm },
});
