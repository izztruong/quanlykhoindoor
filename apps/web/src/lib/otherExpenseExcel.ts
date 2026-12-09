import { headerMatches } from "./excelParse";
import { OTHER_EXPENSE_CATEGORY_OPTIONS } from "./format";

// Phần đọc ngày/số dùng chung với Chi chốt ca nằm ở lib/excelParse.ts.
export { parseNumber, parseSpentAt } from "./excelParse";

/**
 * Bố cục file Excel của "Chi ngoài", tách khỏi component để phần đọc/ghi file kiểm chứng được mà
 * không cần dựng React.
 */
export const TEMPLATE_HEADER = [
  "Ngày*",
  "Quán chi*",
  "Nội dung chi*",
  "Đơn vị tính",
  "Số lượng*",
  "Đơn giá*",
  "Ghi chú",
  // Thêm vào CUỐI (cột 8) chứ không chen giữa: 7 cột cũ giữ nguyên vị trí. File mẫu cũ 7 cột bị kiểm
  // tiêu đề từ chối — đúng ý, vì cột này bắt buộc.
  "Loại chi*",
];

/** Chỉ số cột (1-based), gom một chỗ để mẫu/xuất/nhập không bao giờ lệch nhau. */
export const COL = { spentAt: 1, shop: 2, content: 3, unit: 4, quantity: 5, unitPrice: 6, note: 7, category: 8 } as const;

/** Bỏ dấu, hoa/thường, dấu câu và khoảng trắng thừa — "Internet, điện nước" = "internet dien nuoc". */
function normalizeCategoryText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Ô "Loại chi" → mã loại. Nhận nhãn (có hoặc không dấu) hoặc chính mã (NVL_TRA); không khớp → null. */
export function matchCategory(text: string): string | null {
  const wanted = normalizeCategoryText(text);
  if (!wanted) return null;
  const hit = OTHER_EXPENSE_CATEGORY_OPTIONS.find(
    (opt) => normalizeCategoryText(opt.label) === wanted || normalizeCategoryText(opt.value) === wanted,
  );
  return hit?.value ?? null;
}

/** So khớp hàng tiêu đề với file mẫu (bỏ qua dấu *, khoảng trắng và hoa/thường). */
export function headerMatchesTemplate(actual: (string | null | undefined)[]): boolean {
  return headerMatches(actual, TEMPLATE_HEADER);
}

// `matchShopByName` chuyển sang lib/excelParse.ts khi phiếu điều chuyển cần dùng lại (hai ô quán mỗi
// phiếu). Re-export để Chi ngoài không phải sửa gì.
export { matchShopByName, type ShopMatch } from "./excelParse";
