export function formatNumber(value: number | string) {
  return new Intl.NumberFormat("vi-VN").format(Number(value));
}

export function formatCurrency(value: number | string) {
  return new Intl.NumberFormat("vi-VN").format(Number(value)) + "đ";
}

export function formatPercent(value: number | string) {
  return new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(value) * 100) + "%";
}

/**
 * Như formatPercent nhưng số dương kèm dấu +, cho con số đọc là "chênh bao nhiêu" chứ không phải
 * tỷ lệ. Ghép dấu bằng tay thay vì signDisplay của Intl: Hermes hỗ trợ Intl không đầy đủ, tuỳ chọn
 * không nhận sẽ âm thầm bị bỏ qua và mobile hiện khác web.
 */
export function formatSignedPercent(value: number | string) {
  const n = Number(value);
  return (n > 0 ? "+" : "") + formatPercent(n);
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** Fixed-width dd/MM/yyyy HH:mm, matching the printed-invoice template format. */
export function formatDateVN(value: string) {
  const d = new Date(value);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const transactionFormLabel: Record<string, string> = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
  DEBT: "Công nợ",
  OTHER: "Khác",
};

const transactionStatusLabel: Record<string, string> = {
  DRAFT: "Nháp",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
};

// CUSTOMER_RETURN và TRANSFER_IN không còn tạo mới được (enum server chỉ còn PURCHASE/OTHER) nhưng
// vẫn phải có nhãn: phiếu cũ trong DB còn mang hai giá trị đó.
const stockImportTypeLabel: Record<string, string> = {
  PURCHASE: "Nhập mua",
  CUSTOMER_RETURN: "Khách trả hàng",
  TRANSFER_IN: "Chuyển kho đến",
  OTHER: "Khác",
};

// Đơn hàng là đề xuất của quán nên DRAFT đọc là "Đã đặt", không phải "Chưa xử lý" — đơn không
// chờ một trạng thái nào — xem SalesOrderStatus.
const salesOrderStatusLabel: Record<string, string> = {
  DRAFT: "Đã đặt",
  CANCELLED: "Đã huỷ",
};

const productTypeLabel: Record<string, string> = {
  NVL: "Nguyên vật liệu",
  NVL_TIEU_HAO: "Nguyên vật liệu tiêu hao",
  COC_TAKE: "Cốc & ống hút",
  BANH: "Bánh",
  DO_AN_VAT: "Đồ ăn vặt",
  DUNG_CU: "Dụng cụ",
  KHAC: "Khác",
};

const finishedGoodCategoryLabel: Record<string, string> = {
  TRA: "Trà",
  DAV: "Đồ ăn vặt",
  BANH: "Bánh",
  THANH_PHAM: "Đồ thành phẩm",
};

const shiftExpenseTypeLabel: Record<string, string> = {
  MATERIAL: "NVL",
  OTHER: "Khác",
};

/** Loại khoản Chi ngoài — chép từ web lib/format.ts, khớp enum OtherExpenseCategory ở server. */
const otherExpenseCategoryLabel: Record<string, string> = {
  MAT_BANG: "Mặt bằng",
  DIEN_NUOC_INTERNET: "Internet, điện nước",
  NVL_BANH_NGOT: "NVL bánh ngọt",
  NVL_TRA: "NVL trà",
  NVL_DAV: "NVL ĐAV",
  NVL_NHA_HANG: "NVL nhà hàng",
  DAU_TU: "Đầu tư",
  MARKETING: "Marketing",
  KHAC: "Khác",
};

export const labels = {
  transactionForm: (v: string) => transactionFormLabel[v] ?? v,
  transactionStatus: (v: string) => transactionStatusLabel[v] ?? v,
  stockImportType: (v: string) => stockImportTypeLabel[v] ?? v,
  salesOrderStatus: (v: string) => salesOrderStatusLabel[v] ?? v,
  productType: (v: string) => productTypeLabel[v] ?? v,
  finishedGoodCategory: (v: string) => finishedGoodCategoryLabel[v] ?? v,
  shiftExpenseType: (v: string) => shiftExpenseTypeLabel[v] ?? v,
  otherExpenseCategory: (v: string) => otherExpenseCategoryLabel[v] ?? v,
};

/** Derived from the label maps above so the dropdown/Excel option lists and display labels never drift apart. */
export const PRODUCT_TYPE_OPTIONS = Object.entries(productTypeLabel).map(([value, label]) => ({ value, label }));
export const FINISHED_GOOD_CATEGORY_OPTIONS = Object.entries(finishedGoodCategoryLabel).map(([value, label]) => ({ value, label }));
export const SHIFT_EXPENSE_TYPE_OPTIONS = Object.entries(shiftExpenseTypeLabel).map(([value, label]) => ({ value, label }));
export const OTHER_EXPENSE_CATEGORY_OPTIONS = Object.entries(otherExpenseCategoryLabel).map(([value, label]) => ({ value, label }));

/**
 * dd/MM/yyyy cho cột DATE (không có phần giờ). Đọc theo UTC chứ không phải giờ máy: chuỗi trả về
 * là "2026-09-01T00:00:00.000Z", lấy theo giờ địa phương ở múi giờ âm sẽ lùi mất một ngày.
 */
export function formatDateOnly(value: string) {
  const d = new Date(value);
  return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** Ngược lại formatDateOnly: chuỗi ISO -> "YYYY-MM-DD" để đổ vào <input type="date">. */
export function toDateInput(value: string) {
  const d = new Date(value);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Date do NGƯỜI DÙNG chọn trên lịch -> "YYYY-MM-DD".
 *
 * Đọc bằng trường ĐỊA PHƯƠNG, ngược hẳn với `toDateInput`: ô chọn ngày hiển thị lịch theo giờ máy,
 * nên ngày người dùng nhìn thấy nằm ở `getFullYear/getMonth/getDate`. Đọc bằng `getUTC*` ở múi UTC+7
 * sẽ lùi mất một ngày với mọi mốc trước 07:00.
 */
export function dateKeyFromLocal(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** "YYYY-MM-DD" -> Date ở 00:00 GIỜ MÁY, để đổ ngược vào ô chọn ngày mà không lệch ngày. */
export function dateKeyToLocalDate(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

/** Hôm nay theo lịch giờ máy, dạng "YYYY-MM-DD". */
export function todayDateKey() {
  return dateKeyFromLocal(new Date());
}
