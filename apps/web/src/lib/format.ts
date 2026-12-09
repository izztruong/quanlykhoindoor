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
 * tỷ lệ. Ghép dấu bằng tay thay vì signDisplay của Intl: Hermes bên React Native hỗ trợ Intl không
 * đầy đủ, tuỳ chọn không nhận sẽ âm thầm bị bỏ qua và web/mobile hiện khác nhau.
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

const stockImportTypeLabel: Record<string, string> = {
  PURCHASE: "Nhập mua",
  CUSTOMER_RETURN: "Khách trả hàng",
  TRANSFER_IN: "Chuyển kho đến",
  OTHER: "Khác",
};

// Đơn hàng là đề xuất của quán: chỉ đặt hoặc huỷ. Dấu "đã xử lý" là một cột riêng (processedAt),
// không phải một trạng thái — xem SalesOrder trong schema.prisma.
const salesOrderStatusLabel: Record<string, string> = {
  DRAFT: "Đã đặt",
  CANCELLED: "Đã huỷ",
};

const bakeryOrderStatusLabel: Record<string, string> = {
  ORDERED: "Chờ tiệm bánh xác nhận",
  CONFIRMED: "Chờ vận chuyển lấy",
  IN_TRANSIT: "Đang giao",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
};

const internalOrderStatusLabel: Record<string, string> = {
  ORDERED: "Chờ quán bán xác nhận",
  CONFIRMED: "Chờ quán mua nhận",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
};

const materialTransferStatusLabel: Record<string, string> = {
  PENDING: "Chờ quán nhận",
  COMPLETED: "Hoàn thành",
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

/** Loại khoản Chi ngoài — khớp enum OtherExpenseCategory ở server; thứ tự ở đây là thứ tự trong ô chọn. */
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
  bakeryOrderStatus: (v: string) => bakeryOrderStatusLabel[v] ?? v,
  internalOrderStatus: (v: string) => internalOrderStatusLabel[v] ?? v,
  materialTransferStatus: (v: string) => materialTransferStatusLabel[v] ?? v,
  productType: (v: string) => productTypeLabel[v] ?? v,
  finishedGoodCategory: (v: string) => finishedGoodCategoryLabel[v] ?? v,
  shiftExpenseType: (v: string) => shiftExpenseTypeLabel[v] ?? v,
  otherExpenseCategory: (v: string) => otherExpenseCategoryLabel[v] ?? v,
};

/** Derived from the label maps above so the dropdown/Excel option lists and display labels never drift apart. */
export const PRODUCT_TYPE_OPTIONS = Object.entries(productTypeLabel).map(([value, label]) => ({ value, label }));
export const FINISHED_GOOD_CATEGORY_OPTIONS = Object.entries(finishedGoodCategoryLabel).map(([value, label]) => ({ value, label }));
export const BAKERY_ORDER_STATUS_OPTIONS = Object.entries(bakeryOrderStatusLabel).map(([value, label]) => ({ value, label }));
export const INTERNAL_ORDER_STATUS_OPTIONS = Object.entries(internalOrderStatusLabel).map(([value, label]) => ({ value, label }));
export const MATERIAL_TRANSFER_STATUS_OPTIONS = Object.entries(materialTransferStatusLabel).map(([value, label]) => ({ value, label }));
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
