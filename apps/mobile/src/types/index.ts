export interface AuthUser {
  id: string;
  email: string;
  name: string;
  roleId: string;
  roleName: string;
  /** Vai trò hệ thống — bỏ qua mọi kiểm tra quyền. */
  isSystem: boolean;
  /** Mã quyền dạng "RESOURCE.ACTION". Kiểm bằng `can()` trong lib/permissions.ts. */
  permissions: string[];
  /** "ALL" = dữ liệu mọi quán, "SELF" = chỉ dữ liệu của chính mình. */
  scope: "ALL" | "SELF";
  /** Tài khoản này là một quán (Role.isShop) — KHÁC scope: kế toán cũng là SELF mà không có quán. */
  isShop: boolean;
  /** Là tiệm bánh (Role.isBakery). Tiệm bánh bật CẢ isShop lẫn cờ này. */
  isBakery: boolean;
}

export type PermissionAction =
  | "VIEW"
  | "ADD"
  | "EDIT"
  | "DELETE"
  | "APPROVE"
  | "ADVANCE"
  | "COMPLETE"
  | "PAY"
  | "DEDUCT"
  | "CONFIRM"
  | "PICKUP"
  | "RECEIVE"
  | "CANCEL";

export interface PermissionCatalog {
  resources: { resource: string; label: string; group: string; actions: PermissionAction[] }[];
  actionLabels: Record<PermissionAction, string>;
  scopeAll: { code: string; label: string };
}

export interface Role {
  id: string;
  name: string;
  isSystem: boolean;
  /** Tài khoản thuộc vai trò này hiện trong các ô chọn/lọc quán. */
  isShop: boolean;
  /** Vai trò tiệm bánh — bán cho quán và bán ngoài, không qua POS. */
  isBakery: boolean;
  permissions: string[];
  createdAt: string;
  _count: { users: number };
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  /** Quán sở hữu kho. Check Cost lấy cột "Nhận trong kỳ" từ phiếu nhập của kho có quán. */
  shopUserId?: string | null;
  shopUser?: { id: string; name: string } | null;
}

export interface ProductGroup {
  id: string;
  code: string;
  name: string;
}

export interface Unit {
  id: string;
  code: string;
  name: string;
}

export type ProductType = "NVL" | "NVL_TIEU_HAO" | "COC_TAKE" | "BANH" | "DO_AN_VAT" | "DUNG_CU" | "KHAC";

export interface Product {
  id: string;
  code: string;
  name: string;
  unitId: string;
  unit: Unit;
  productGroupId: string;
  productGroup: ProductGroup;
  costPrice: string | number;
  /** VAT theo PHẦN TRĂM (8 = 8%). null = chưa khai = Check Cost coi như 0%. */
  vatPercent?: string | number | null;
  note?: string | null;
  recipeUnitId?: string | null;
  recipeUnit?: Unit | null;
  recipeUnitsPerBaseUnit?: string | number | null;
  type: ProductType;
  tareWeight?: string | number | null;
  active?: boolean;
  /** Quán nào có hàng này. MẢNG RỖNG = chưa gán quán nào = MỌI quán đều thấy. */
  shops?: { shopUserId: string }[];
}

export interface ReorderThreshold {
  id: string;
  userId: string;
  productId: string;
  product: Product;
  minQuantity: string | number;
  maxQuantity: string | number;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  phone?: string | null;
  address?: string | null;
}

export interface ProductSupplierPrice {
  id: string;
  productId: string;
  product: Product;
  supplierId: string;
  supplier: Supplier;
  /** null khi người xem không có quyền "Giá theo NCC" (server tự xoá). */
  importPrice: string | number | null;
  exportPrice: string | number;
  /** Đơn vị gọi NCC (vd Thùng) khi khác đơn vị chính của hàng hoá — null nghĩa là gọi theo đơn vị chính. */
  purchaseUnitId?: string | null;
  purchaseUnit?: Unit | null;
  /** 1 đơn vị gọi = bao nhiêu đơn vị chính (vd 1 Thùng = 12 Hộp). */
  baseUnitsPerPurchaseUnit?: string | number | null;
  /** Số lượng đặt tối thiểu, tính theo đơn vị gọi. */
  minQuantity?: string | number | null;
  /** Thứ tự ưu tiên gọi NCC cho hàng hoá này: 1 = gọi trước. */
  priority?: number | null;
}

export type TransactionForm = "CASH" | "BANK_TRANSFER" | "DEBT" | "OTHER";
export type TransactionStatus = "DRAFT" | "COMPLETED" | "CANCELLED";
/** Chỉ còn hai giá trị: CUSTOMER_RETURN bỏ cùng bảng Khách hàng, TRANSFER_IN bỏ vì Check Cost đã cộng hàng điều chuyển ở cột riêng. */
export type StockImportType = "PURCHASE" | "OTHER";

export interface StockImportLine {
  id: string;
  productId: string;
  product: Product;
  quantity: string | number;
  /** GIÁ NHẬP — server trả null khi người xem không có quyền "Giá theo NCC" (SUPPLIER_PRICES.VIEW). */
  costPrice: string | number | null;
  costAmount: string | number | null;
  /** GIÁ XUẤT chốt trên dòng — ai xem được phiếu cũng thấy. */
  exportPrice: string | number;
  /** VAT% chốt vào dòng lúc lập phiếu (8 = 8%). null = không VAT. */
  vatPercent?: string | number | null;
  note?: string | null;
}

/**
 * Phiếu nhập kho — đường ghi chính thức cho "hàng về quán", nguồn cột "Nhận trong kỳ" của Check Cost.
 * Không có khách hàng, mỗi phiếu một NCC trên đầu phiếu, và kho luôn kèm quán sở hữu.
 */
export interface StockImport {
  id: string;
  code: string;
  type: StockImportType;
  /** Có cả giờ — đây là mốc kỳ Check Cost dùng. */
  transactionAt: string;
  form: TransactionForm;
  status: TransactionStatus;
  note?: string | null;
  warehouse: Warehouse;
  supplier?: Supplier | null;
  createdBy?: { id: string; name: string } | null;
  items: StockImportLine[];
  /** Số ảnh chứng từ đã đính. App chưa có màn xem/đính ảnh — hiện chỉ web làm được. */
  imageCount: number;
}

/** Đơn hàng chỉ là ĐỀ XUẤT của quán: đặt rồi huỷ, không có "hoàn thành". */
export type SalesOrderStatus = "DRAFT" | "CANCELLED";

export interface SalesOrderItem {
  id: string;
  productId: string;
  product: Product;
  quantity: string | number;
}

/**
 * Đơn hàng không nói gì về hàng đã về: không kho xuất, không giá, không SL nhận, không ảnh chứng từ.
 * Hàng thực nhận ghi ở phiếu nhập kho của quán, và đó cũng là nguồn số của Check Cost.
 */
export interface SalesOrder {
  id: string;
  code: string;
  orderDate: string;
  status: SalesOrderStatus;
  note?: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string; email: string } | null;
  /** Lúc admin tích "Đã xử lý"; null = chưa xử lý. Không ảnh hưởng tồn kho hay Check Cost. */
  processedAt?: string | null;
  processedBy?: { id: string; name: string } | null;
  items: SalesOrderItem[];
  /** null = tạo trước khi có chức năng chấm hạn, hoặc chưa cấu hình lịch — hiện chấm xám. */
  dueAt?: string | null;
  isLate?: boolean;
}

/**
 * Một dòng trong bảng danh sách đơn hàng — CỐ TÌNH nhẹ hơn `SalesOrder`: không có `items`, đổi lại
 * có sẵn `totalQuantity` do server cộng trước. Tách kiểu riêng thay vì nới lỏng `SalesOrder` để các
 * trang chi tiết vẫn chắc chắn có đủ dữ liệu chúng cần.
 */
export interface SalesOrderListRow {
  id: string;
  code: string;
  orderDate: string;
  status: SalesOrderStatus;
  note?: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string; email: string } | null;
  processedAt?: string | null;
  dueAt?: string | null;
  isLate?: boolean;
  totalQuantity: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page?: number;
  pageSize?: number;
}

/** Một dòng của trang Tổng hợp đặt NCC — xem getPurchaseSummary ở apps/server. */
export interface PurchaseSummaryRow {
  stt: number;
  supplier: Supplier | null;
  product: { id: string; code: string; name: string };
  productGroup: ProductGroup;
  unit: Unit;
  purchaseUnit: Unit | null;
  baseUnitsPerPurchaseUnit: number | null;
  /** Tổng số lượng các quán gọi, theo đơn vị chính. */
  orderedBaseQty: number;
  minQuantity: number | null;
  /** Số lượng phải đặt NCC, theo đơn vị gọi nếu có khai, ngược lại theo đơn vị chính. */
  purchaseQty: number;
  /** purchaseQty quy ngược về đơn vị chính, để đối chiếu và tính tiền. */
  finalBaseQty: number;
  roundedUpToPack: boolean;
  raisedToMinimum: boolean;
  importPrice: number | null;
  amount: number | null;
}

export type FinishedGoodCategory = "TRA" | "DAV" | "BANH" | "THANH_PHAM";

export interface FinishedGoodItem {
  id: string;
  code: string;
  name: string;
  unitId: string;
  unit: Unit;
  category?: FinishedGoodCategory | null;
  sellingPrice?: string | number | null;
  /** VAT theo PHẦN TRĂM (8 = 8%). null = chưa khai = Check Cost coi như 0%. */
  vatPercent?: string | number | null;
  /** false = ngừng bán — ẩn khỏi ô chọn món khi lập phiếu kiểm/huỷ mới. */
  active?: boolean;
  /**
   * Quán nào có món này. MẢNG RỖNG = chưa gán quán nào = MỌI quán đều thấy (quy ước ghi ở
   * utils/shopMenu.ts bên server). Chỉ có ở GET danh sách, không có ở GET chi tiết.
   */
  shops?: { shopUserId: string }[];
}

export interface StockCheckItemRow {
  id: string;
  productId: string;
  product: Product;
  wholeQuantity?: string | number | null;
  looseQuantity?: string | number | null;
  wholePrice?: string | number | null;
  loosePrice?: string | number | null;
  note?: string | null;
}

export interface StockCheckFinishedItemRow {
  id: string;
  finishedGoodItemId: string;
  finishedGoodItem: FinishedGoodItem;
  quantity: string | number;
  price?: string | number | null;
  note?: string | null;
}

export type StockCheckType = "WEEKLY" | "MONTHLY";

export interface StockCheck {
  id: string;
  code: string;
  createdAt: string;
  checkedAt: string;
  /** null với phiếu tạo trước khi có chức năng này. */
  type?: StockCheckType | null;
  note?: string | null;
  createdBy?: { id: string; name: string } | null;
  items?: StockCheckItemRow[];
  finishedItems?: StockCheckFinishedItemRow[];
  dueAt?: string | null;
  isLate?: boolean;
}

export type DeadlineKind = "SALES_ORDER" | "STOCK_CHECK_WEEKLY" | "STOCK_CHECK_MONTHLY";

export interface Deadline {
  id: string;
  kind: DeadlineKind;
  /** Thứ phải nộp. 1 = Thứ 2 … 7 = Chủ nhật. Chỉ dùng cho phiếu kiểm tuần. */
  weekday: number | null;
  /** Thứ quy định đi kiểm — mốc mở kỳ. Cũng chỉ dùng cho phiếu kiểm tuần. */
  periodWeekday: number | null;
  graceDays: number;
  hour: number;
  minute: number;
}

export interface FinishedGoodRecipeItem {
  id: string;
  productId: string;
  product: Product;
  quantityPerUnit: string | number;
}

/** Một mốc công thức. `effectiveFrom` là cột @db.Date nên đọc bằng formatDateOnly/toDateInput. */
export interface FinishedGoodRecipeVersion {
  id: string;
  effectiveFrom: string;
  note?: string | null;
  createdBy?: { id: string; name: string } | null;
  createdAt: string;
  items: FinishedGoodRecipeItem[];
}

/** Một mốc giá bán. Doanh thu Check Cost dùng mốc có hiệu lực tại từng ngày bán. */
export interface FinishedGoodPrice {
  id: string;
  effectiveFrom: string;
  sellingPrice: string | number;
  createdBy?: { id: string; name: string } | null;
  createdAt: string;
}

export interface MaterialWasteItemRow {
  id: string;
  productId: string;
  product: Product;
  wholeQuantity?: string | number | null;
  looseQuantity?: string | number | null;
  note?: string | null;
  /** false = Check Cost không trừ dòng huỷ này (tính như hàng đã dùng). */
  deductInCostCheck: boolean;
}

export interface MaterialWasteFinishedItemRow {
  id: string;
  finishedGoodItemId: string;
  finishedGoodItem: FinishedGoodItem;
  quantity: string | number;
  note?: string | null;
  deductInCostCheck: boolean;
}

/** Ảnh chứng minh hàng huỷ — url là URL ký có hạn 1 giờ. */
export interface MaterialWasteImage {
  id: string;
  url: string;
  contentType: string;
  size: number;
}

export interface MaterialWaste {
  id: string;
  code: string;
  note?: string | null;
  createdAt: string;
  wasteAt: string;
  createdBy?: { id: string; name: string } | null;
  items?: MaterialWasteItemRow[];
  finishedItems?: MaterialWasteFinishedItemRow[];
}

export interface CostCheckSoldItemRow {
  id: string;
  finishedGoodItemId: string;
  finishedGoodItem: FinishedGoodItem;
  quantitySold: string | number;
}

export interface CostCheckReportRow {
  productId: string;
  code: string;
  name: string;
  productType: ProductType;
  productGroupName: string;
  unitLabel: string;
  openingQty: number;
  receivedQty: number;
  transferOutQty: number;
  wastedQty: number;
  closingQty: number;
  actualUsed: number;
  theoretical: number;
  variance: number;
}

/**
 * Các trường `*Banh` chỉ có ở phiếu chốt SAU khi tách ĐAV/Bánh. Phiếu cũ không có chúng, và `*Dav`
 * của phiếu cũ mang nghĩa gộp (bánh + đồ ăn vặt) — hiện bố cục cũ, đừng điền 0 vào dòng Bánh.
 */
export interface CostCheckFinancialSummary {
  revenueTra: number;
  revenueDav: number;
  revenueBanh?: number;
  revenueTotal: number;
  discountTra: number;
  discountDav: number;
  discountBanh?: number;
  discountTotal: number;
  netRevenueTra: number;
  netRevenueDav: number;
  netRevenueBanh?: number;
  netRevenueTotal: number;
  expectedNvlTra: number;
  expectedNvlTraPct: number;
  expectedDav: number;
  expectedDavPct: number;
  expectedBanh?: number;
  expectedBanhPct?: number;
  actualNvlTra: number;
  actualNvlTraPct: number;
  actualDav: number;
  actualDavPct: number;
  actualBanh?: number;
  actualBanhPct?: number;
  cupsStraws: number;
  cupsStrawsPct: number;
  actualCostTraValue: number;
  actualCostTraPct: number;
  actualCostTotalValue: number;
  actualCostTotalPct: number;
  wasteNvlValue: number;
  wasteNvlPct: number;
  /** Phần doanh thu (đã nằm trong revenueTra/Dav/Banh) đến từ order nội bộ bán cho quán khác. Phiếu cũ không có. */
  revenueInternal?: number;
}

export type CostCheckStatus = "ACTIVE" | "CANCELLED";

export interface CostCheck {
  id: string;
  code: string;
  userId: string;
  user: { id: string; name: string };
  openingStockCheck: { id: string; code: string; checkedAt: string };
  closingStockCheck: { id: string; code: string; checkedAt: string };
  note?: string | null;
  discountTra?: string | number | null;
  discountDav?: string | number | null;
  discountBanh?: string | number | null;
  /** Phiếu lập với cờ "Dùng VAT": mọi số tiền trong financialSummary đã cộng VAT. Chốt lúc tạo. */
  useVat?: boolean;
  status: CostCheckStatus;
  createdBy?: { id: string; name: string } | null;
  createdAt: string;
  soldItems?: CostCheckSoldItemRow[];
  report?: CostCheckReportRow[];
  financialSummary?: CostCheckFinancialSummary;
  /** null với phiếu chốt trước khi có cảnh báo phủ dữ liệu POS. */
  posCoverage?: PosCoverage | null;
}

/** Mức phủ dữ liệu POS của một kỳ — chốt vào phiếu lúc tạo, không tính lại. Phải giống bản web. */
export interface PosCoverage {
  expectedDays: number;
  daysWithData: number;
  missingDays: string[];
  skippedPreparedItems: string[];
}

/** Doanh số POS sẽ dùng cho một kỳ, xem trước khi bấm tạo phiếu Check Cost. */
export interface CostCheckPosPreview {
  cellCount: number;
  totalQuantity: number;
  coverage: PosCoverage;
  /** Order nội bộ quán này BÁN cho quán khác trong kỳ (giá chưa VAT). Server cũ không trả. */
  internal?: { lineCount: number; amount: number };
  items: {
    finishedGoodItem: { id: string; code: string; name: string; category?: FinishedGoodCategory | null; unit?: { name: string } | null } | null;
    quantity: number;
  }[];
}

export interface AffectedCostCheck {
  id: string;
  code: string;
}

export interface MaterialTransferItemRow {
  id: string;
  productId: string;
  product: Product;
  wholeQuantity?: string | number | null;
  looseQuantity?: string | number | null;
  supplierId?: string | null;
  supplier?: Supplier | null;
  costPrice?: string | number | null;
  note?: string | null;
  /** SL quán nhận xác nhận — null khi phiếu còn chờ nhận. Check Cost đọc số này, không đọc SL gửi. */
  receivedWholeQuantity?: string | number | null;
  receivedLooseQuantity?: string | number | null;
}

/** PENDING = quán gửi đã lập, chờ quán nhận xác nhận SL; COMPLETED = đã nhận, mới vào Check Cost. */
export type MaterialTransferStatus = "PENDING" | "COMPLETED";

export interface MaterialTransfer {
  id: string;
  code: string;
  fromUserId: string;
  fromUser: { id: string; name: string };
  toUserId: string;
  toUser: { id: string; name: string };
  transferAt: string;
  note?: string | null;
  status: MaterialTransferStatus;
  receivedAt?: string | null;
  receivedBy?: { id: string; name: string } | null;
  createdBy?: { id: string; name: string } | null;
  createdAt: string;
  items?: MaterialTransferItemRow[];
  /** Đồ thành phẩm (chỉ nhóm THANH_PHAM) — chỉ có ở payload chi tiết; server cũ không trả. */
  finishedItems?: MaterialTransferFinishedItemRow[];
}

export interface MaterialTransferFinishedItemRow {
  id: string;
  finishedGoodItemId: string;
  finishedGoodItem: FinishedGoodItem;
  quantity: string | number;
  receivedQuantity?: string | number | null;
  note?: string | null;
}

/** NVL = nguyên vật liệu, OTHER = khoản chi khác (ship, sửa chữa…). */
export type ShiftExpenseType = "MATERIAL" | "OTHER";

/** Một dòng trong sổ "Chi chốt ca" của quán — bản ghi phẳng, không phải phiếu nhiều dòng. */
export interface ShiftExpense {
  id: string;
  /** Chỉ có ngày (cột DATE ở server), phần giờ trong chuỗi ISO không mang ý nghĩa. */
  spentAt: string;
  type: ShiftExpenseType;
  content: string;
  unit?: string | null;
  quantity: string | number;
  unitPrice: string | number;
  /** Thành tiền server tính và lưu, không phải client gửi lên. */
  amount: string | number;
  note?: string | null;
  createdBy?: { id: string; name: string } | null;
  /** Mốc hệ thống đóng dấu lúc tạo bản ghi = "ngày lập phiếu". Khác spentAt (ngày quán khai đã
   *  chi tiền) và là DateTime thật, nên hiển thị phải qua formatDateTime — formatDateOnly đọc
   *  theo getUTC* sẽ lùi một ngày với khoản ghi sau 17h giờ VN. */
  createdAt: string;
  /** Mốc đánh dấu "đã chi". null = chưa chi. Cũng là DateTime thật, cùng lưu ý múi giờ như
   *  createdAt. Khác null thì quán hết sửa/xoá được khoản này. */
  paidAt?: string | null;
  paidBy?: { id: string; name: string } | null;
  /** Số ảnh chứng từ đã đính. Danh sách chỉ đếm; URL xem ảnh lấy riêng qua GET /:id/images. */
  imageCount?: number;
}

/** Ảnh chứng từ kèm URL đã ký, sống 1 giờ kể từ lúc gọi API. */
export interface ShiftExpenseImage {
  id: string;
  url: string;
  contentType: string;
  size: number;
}

/**
 * Một dòng trong sổ "Chi ngoài" — cùng hình dạng dòng sổ như ShiftExpense nhưng là sổ riêng:
 * không có loại chi và không có bước đánh dấu "đã chi" nên không bao giờ bị khoá.
 * Chép từ web (apps/web/src/types/index.ts) — đổi payload bên đó thì phải sửa cả đây.
 */
export interface OtherExpense {
  id: string;
  /** Chỉ có ngày (cột DATE ở server), phần giờ trong chuỗi ISO không mang ý nghĩa. */
  spentAt: string;
  /** Quán mà khoản chi thuộc về — khác createdBy (người gõ vào). null ở dòng ghi trước khi có trường này. */
  shop?: { id: string; name: string } | null;
  /** Mã loại chi — nhãn qua labels.otherExpenseCategory. Khoản ghi trước khi có trường này là KHAC. */
  category: string;
  content: string;
  unit?: string | null;
  quantity: string | number;
  unitPrice: string | number;
  /** Thành tiền server tính và lưu, không phải client gửi lên. */
  amount: string | number;
  note?: string | null;
  createdBy?: { id: string; name: string } | null;
  /** Mốc hệ thống đóng dấu lúc tạo bản ghi = "ngày lập phiếu". Khác spentAt và là DateTime thật,
   *  nên hiển thị phải qua formatDateTime — formatDateOnly đọc theo getUTC* sẽ lùi một ngày. */
  createdAt: string;
  /** Số ảnh chứng từ đã đính. Danh sách chỉ đếm; URL xem ảnh lấy riêng qua GET /:id/images. */
  imageCount?: number;
}

/** Ảnh chứng từ của khoản chi ngoài, URL đã ký và sống 1 giờ kể từ lúc gọi API. */
export interface OtherExpenseImage {
  id: string;
  url: string;
  contentType: string;
  size: number;
}

/** Ô "Huỷ hàng" ở trang chủ — tiền tính theo giá vốn hiện tại, không phải số chốt. */
export interface DashboardWasteSummary {
  value: number;
  slipCount: number;
  /** Số hàng hoá + đồ thành phẩm khác nhau bị huỷ. */
  itemCount: number;
  days: number;
}

/** Chi phí NVL của một tháng, cộng từ snapshot các phiếu Check Cost chốt kỳ trong tháng đó. */
export interface DashboardCostMonth {
  year: number;
  month: number;
  /** 0 = tháng không có phiếu Check Cost nào (không có số liệu), khác với chi phí bằng 0. */
  checkCount: number;
  cost: number;
  netRevenue: number;
  pct: number;
}

export interface DashboardCostSummary {
  year: number;
  months: DashboardCostMonth[];
  current: DashboardCostMonth;
  previousMonth: DashboardCostMonth;
  sameMonthLastYear: DashboardCostMonth;
}

/** SPENT hiển thị là "Hoàn thành". REAPPROVAL không còn dùng (bước duyệt bổ sung đã bỏ), giữ cho khớp enum DB. */
export type ExpenseProposalStatus = "PENDING" | "APPROVED" | "REJECTED" | "ADVANCED" | "REAPPROVAL" | "SPENT";

export interface ExpenseProposalItem {
  id: string;
  sortOrder: number;
  content: string;
  unitPrice: string | number;
  unit?: string | null;
  quantity: string | number;
  /** Thành tiền server tính và lưu. */
  amount: string | number;
  note?: string | null;
}

type UserRef = { id: string; name: string } | null;

/** Một lần tạm ứng — người lập chi có thể được ứng nhiều lần. */
export interface ExpenseProposalAdvance {
  id: string;
  amount: string | number;
  note?: string | null;
  createdBy?: UserRef;
  createdAt: string;
}

/** Dòng trong pendingItems (bảng dự kiến chờ duyệt bổ sung) — cùng dạng hạng mục nhưng chưa có id. */
export type ExpenseProposalPendingItem = Omit<ExpenseProposalItem, "id">;

export interface ExpenseProposalImage {
  id: string;
  url: string;
  contentType: string;
  size: number;
}

/** Phiếu đề xuất chi & tạm ứng. `items` và các người thao tác chỉ có ở API chi tiết. */
export interface ExpenseProposal {
  id: string;
  code: string;
  status: ExpenseProposalStatus;
  /** Chỉ có ngày (cột DATE), đọc bằng formatDateOnly. */
  proposalDate: string;
  /** Quán chi. Null ở phiếu cũ lưu tên quán dạng chữ không khớp tài khoản nào. */
  shopId: string | null;
  shop?: UserRef;
  /** Người duyệt (tài khoản không phải quán). Chỉ người này hoặc vai trò hệ thống mới duyệt/từ chối được. */
  approverId: string | null;
  approver?: UserRef;
  purpose: string;
  /** Tổng dự kiến đã duyệt. */
  totalAmount: string | number;
  /** Số tiền ĐỀ NGHỊ tạm ứng lần đầu (chỉ người lập chi). Tiền ứng thật nằm ở `advances`. */
  advanceAmount?: string | number | null;
  /** Ngày trả hoá đơn dự kiến (cột DATE). */
  invoiceDueDate?: string | null;
  /** Ngày nộp hoá đơn thực tế, khai lúc Hoàn thành (cột DATE). */
  invoiceDate?: string | null;
  /** Tổng thực chi, có khi đã Hoàn thành. */
  spentAmount?: string | number | null;
  /** Cột lịch sử của bước duyệt bổ sung đã bỏ — không đường nào ghi nữa. */
  pendingItems?: ExpenseProposalPendingItem[] | null;
  pendingTotal?: string | number | null;
  revisionRejectReason?: string | null;
  revisionDecidedBy?: UserRef;
  revisionDecidedAt?: string | null;
  rejectReason?: string | null;
  createdBy?: UserRef;
  approvedBy?: UserRef;
  approvedAt?: string | null;
  spentBy?: UserRef;
  spentAt?: string | null;
  createdAt: string;
  items?: ExpenseProposalItem[];
  advances?: ExpenseProposalAdvance[];
  /** Hạng mục thực chi, khai lúc Hoàn thành. */
  spentItems?: ExpenseProposalItem[];
  _count?: { images: number };
}

// --- Thông báo (chỉ app mobile dùng) ---

export type NotificationType =
  | "ORDER_CREATED"
  | "ORDER_COMPLETED"
  | "ORDER_CANCELLED"
  | "EXPENSE_PROPOSAL_CREATED"
  | "EXPENSE_PROPOSAL_DECIDED"
  | "EXPENSE_PROPOSAL_PAID"
  | "BAKERY_ORDER_CREATED"
  | "BAKERY_ORDER_RESPONDED"
  | "BAKERY_ORDER_DELIVERY"
  | "BAKERY_ORDER_FINISHED"
  | "INTERNAL_ORDER_CREATED"
  | "INTERNAL_ORDER_RESPONDED"
  | "INTERNAL_ORDER_FINISHED";

/** Tên `AppNotification` để khỏi đụng kiểu `Notification` toàn cục của DOM/expo-notifications. */
export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Đường dẫn trong app, vd "/orders/abc". */
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreference {
  type: NotificationType;
  group: string;
  label: string;
  description: string;
  enabled: boolean;
}

/** Đơn bánh — chép từ web (apps/web/src/types/index.ts). Đổi payload bên đó phải sửa cả đây. */
/** Chép từ apps/web/src/types/index.ts (Order nội bộ) — đổi một bên phải đổi bên kia. */
export type InternalOrderStatus = "ORDERED" | "CONFIRMED" | "COMPLETED" | "CANCELLED";

export interface InternalOrderItem {
  id: string;
  productId: string;
  /** Hàng hoá bên mua nhận. */
  product: { id: string; code: string; name: string; type: string; unit?: { name: string } | null };
  /** Đồ thành phẩm bên bán — chụp từ cặp lúc đặt. */
  finishedGoodItemId: string;
  finishedGoodItem: { id: string; code: string; name: string };
  orderedQty: string | number;
  /** null = bước đó chưa tới. */
  confirmedQty: string | number | null;
  receivedQty: string | number | null;
  /** Giá nội bộ, chốt lúc bên bán xác nhận. */
  unitPrice: string | number | null;
  note?: string | null;
}

export interface InternalOrder {
  id: string;
  code: string;
  status: InternalOrderStatus;
  buyerUserId: string;
  buyerUser: { id: string; name: string };
  sellerUserId: string;
  sellerUser: { id: string; name: string };
  /** Ngày trần "YYYY-MM-DD…" — đọc bằng formatDateOnly. */
  deliveryOn: string;
  note?: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string } | null;
  confirmedBy?: { id: string; name: string } | null;
  confirmedAt?: string | null;
  receivedBy?: { id: string; name: string } | null;
  /** Có cả giờ — mốc kỳ Check Cost của CẢ HAI bên. */
  receivedAt?: string | null;
  cancelledBy?: { id: string; name: string } | null;
  cancelledAt?: string | null;
  /** Chỉ có ở chi tiết. */
  items?: InternalOrderItem[];
  stockImport?: { id: string; code: string } | null;
  /** Chỉ có ở danh sách. */
  _count?: { items: number };
}

export type BakeryOrderStatus = "ORDERED" | "CONFIRMED" | "IN_TRANSIT" | "COMPLETED" | "CANCELLED";

export interface BakeryOrderItem {
  id: string;
  productId: string;
  product: { id: string; code: string; name: string; unit?: { name: string } | null };
  orderedQty: string | number;
  /** null = bước đó chưa tới. */
  confirmedQty: string | number | null;
  pickedUpQty: string | number | null;
  receivedQty: string | number | null;
  /** Chốt lúc tiệm bánh xác nhận. */
  unitPrice: string | number | null;
  note?: string | null;
}

export interface BakeryOrder {
  id: string;
  code: string;
  status: BakeryOrderStatus;
  shopUserId: string;
  shopUser: { id: string; name: string };
  supplierId: string;
  supplier: { id: string; code: string; name: string; bakeryUserId?: string | null };
  /** Ngày trần "YYYY-MM-DD…" — đọc bằng formatDateOnly, không đổi múi giờ. */
  deliveryOn: string;
  /** Tiệm bánh chọn lúc xác nhận. false = bỏ bước vận chuyển, quán nhận thẳng từ CONFIRMED. */
  needsDelivery: boolean;
  note?: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string } | null;
  confirmedBy?: { id: string; name: string } | null;
  confirmedAt?: string | null;
  pickedUpBy?: { id: string; name: string } | null;
  pickedUpAt?: string | null;
  receivedBy?: { id: string; name: string } | null;
  /** Có cả giờ — thành mốc kỳ Check Cost của phiếu nhập tự sinh. */
  receivedAt?: string | null;
  cancelledBy?: { id: string; name: string } | null;
  cancelledAt?: string | null;
  /** Chỉ có ở chi tiết. */
  items?: BakeryOrderItem[];
  stockImport?: { id: string; code: string } | null;
  /** Chỉ có ở danh sách. */
  _count?: { items: number };
}

/** Khoá một ô bánh bán ra. `shopUserId = null` nghĩa là BÁN NGOÀI. */
export interface BakerySaleRowKey {
  shopUserId: string | null;
  /** "YYYY-MM-DD" */
  soldOn: string;
  finishedGoodItemId: string;
}

export interface BakerySaleRowItem extends BakerySaleRowKey {
  id: string;
  quantity: string | number;
  shopUser?: { id: string; name: string } | null;
  finishedGoodItem: { id: string; code: string; name: string; unit?: { name: string } | null };
}
