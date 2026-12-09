import { HttpError } from "../../utils/httpError";

/**
 * Nguồn sự thật duy nhất của mã quyền. Mỗi mã có dạng `RESOURCE.ACTION`, lưu thẳng trong
 * `Role.permissions`. Web không chép lại danh sách này mà đọc qua GET /api/roles/catalog.
 *
 * Thêm một trang/nghiệp vụ mới:
 *   1. khai một dòng ở đây,
 *   2. gắn `requirePermission("TÊN")` cho MỌI route của nó (kể cả GET),
 *   3. gắn `permission` cho mục menu trong apps/web/src/components/layout/nav-config.ts.
 */
export const PERMISSION_ACTIONS = [
  "VIEW",
  "ADD",
  "EDIT",
  "DELETE",
  "APPROVE",
  "ADVANCE",
  "COMPLETE",
  "PAY",
  "DEDUCT",
  "CONFIRM",
  "PICKUP",
  "RECEIVE",
  "CANCEL",
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const ACTION_LABELS: Record<PermissionAction, string> = {
  VIEW: "Xem",
  ADD: "Thêm",
  EDIT: "Cập nhật",
  DELETE: "Xoá",
  APPROVE: "Duyệt đơn",
  ADVANCE: "Tạm ứng",
  COMPLETE: "Hoàn thành",
  PAY: "Đánh dấu đã chi",
  DEDUCT: "Chọn dòng trừ Check Cost",
  CONFIRM: "Xác nhận / từ chối (bên bán)",
  PICKUP: "Xác nhận lấy hàng (vận chuyển)",
  RECEIVE: "Xác nhận nhận hàng",
  CANCEL: "Huỷ đơn",
};

const CRUD: PermissionAction[] = ["VIEW", "ADD", "EDIT", "DELETE"];

export const PERMISSION_RESOURCES = [

  // EDIT/DELETE sửa/xoá phiếu còn Chờ duyệt · APPROVE = duyệt/từ chối (chỉ khi là người duyệt của phiếu, hoặc vai trò hệ thống) ·
  // ADVANCE = tạm ứng và tạm ứng thêm · COMPLETE = khai thực chi, bấm Hoàn thành, đính chứng từ.
  {
    resource: "EXPENSE_PROPOSALS",
    label: "Phiếu đề xuất chi & tạm ứng",
    group: "Tài chính",
    actions: ["VIEW", "ADD", "EDIT", "DELETE", "APPROVE", "ADVANCE", "COMPLETE"],
  },
  // PAY = đánh dấu và bỏ đánh dấu "Đã chi"; khoản đã đánh dấu thì khoá luôn, quán hết sửa/xoá.
  // KHÔNG dùng lại hằng CRUD ở đây: nó dùng chung với PRODUCTS, UNITS, USERS, ROLES… thêm PAY vào
  // đó là mọc ô "Đánh dấu đã chi" ở mọi danh mục. PAY chỉ có nghĩa khi đi kèm DATA.SCOPE_ALL —
  // thiếu phạm vi thì ownerWhere giấu hết khoản chi quán khác, chẳng còn gì để đánh dấu.
  {
    resource: "SHIFT_EXPENSES",
    label: "Chi chốt ca",
    group: "Tài chính",
    actions: ["VIEW", "ADD", "EDIT", "DELETE", "PAY"],
  },
  // Sổ chi ngoài: chỉ ghi lại giao dịch, không có bước duyệt hay đánh dấu đã chi nên CRUD là đủ.
  { resource: "OTHER_EXPENSES", label: "Chi ngoài", group: "Tài chính", actions: CRUD },

  // Đơn hàng chỉ là ĐỀ XUẤT của quán; hàng thực nhận ghi ở phiếu nhập kho (STOCK_IMPORTS).
  // ADD = tạo đơn, sửa & huỷ đơn của mình · APPROVE = tích "Đã xử lý", huỷ đơn của mọi quán.
  { resource: "ORDERS", label: "Đơn hàng", group: "Order", actions: ["VIEW", "ADD", "APPROVE"] },
  // Đơn bánh — mỗi bước của luồng một action, để chia đúng người: ADD = quán đặt · CONFIRM = tiệm
  // bánh xác nhận/từ chối · PICKUP = người vận chuyển xác nhận SL lấy · RECEIVE = quán xác nhận SL
  // nhận (tự sinh phiếu nhập kho) · CANCEL = huỷ đơn chưa được xác nhận · EDIT = sửa SL nhận và ngày
  // nhận của đơn ĐÃ HOÀN THÀNH (mặc định chỉ admin). Vai trò người vận chuyển cần thêm DATA.SCOPE_ALL
  // để thấy đơn của mọi quán — nó không có quyền ở module nào khác nên phạm vi đó không lộ gì thêm.
  {
    resource: "BAKERY_ORDERS",
    label: "Order bánh",
    group: "Order",
    actions: ["VIEW", "ADD", "CONFIRM", "PICKUP", "RECEIVE", "CANCEL", "EDIT"],
  },
  // Order nội bộ: quán đặt đồ thành phẩm của quán khác (vd sốt của bếp nóng). ADD = quán mua đặt ·
  // CONFIRM = quán bán xác nhận/từ chối (chốt giá) · RECEIVE = quán mua nhận (tự sinh phiếu nhập kho) ·
  // CANCEL = huỷ đơn chưa xác nhận · EDIT = sửa SL/giờ nhận của đơn ĐÃ HOÀN THÀNH (mặc định chỉ admin).
  // Không có bước vận chuyển nên không có PICKUP.
  {
    resource: "INTERNAL_ORDERS",
    label: "Order nội bộ",
    group: "Order",
    actions: ["VIEW", "ADD", "CONFIRM", "RECEIVE", "CANCEL", "EDIT"],
  },

  // Đường ghi chính thức cho "hàng về quán" và là nguồn cột "Nhận trong kỳ" của Check Cost, nên
  // cần đủ EDIT/DELETE: gõ sai mà không sửa được thì phải gõ phiếu bù trừ số âm, rối hơn nhiều.
  // Quán chỉ thấy/sửa phiếu của KHO MÌNH (lọc theo warehouse.shopUserId, không theo người tạo) —
  // vì vậy vai trò quán KHÔNG cần DATA.SCOPE_ALL.
  { resource: "STOCK_IMPORTS", label: "Phiếu nhập kho", group: "Kho", actions: CRUD },
  // DELETE xoá hẳn phiếu (khác EDIT = huỷ mềm). Phiếu Check Cost không là nguồn của số liệu nào khác
  // nên xoá không phải cảnh báo gì; chỉ mất dòng lịch sử, nên tách quyền để cấp riêng.
  { resource: "COST_CHECKS", label: "Phiếu Check Cost", group: "Kho", actions: ["VIEW", "ADD", "EDIT", "DELETE"] },
  // Luồng: quán GỬI lập (ADD) → quán NHẬN xác nhận SL thực nhận (RECEIVE) → hoàn thành. EDIT/DELETE = sửa/xoá
  // phiếu còn chờ nhận (quán gửi); phiếu ĐÃ HOÀN THÀNH chỉ tài khoản phạm vi ALL mới sửa SL nhận (EDIT) hoặc xoá
  // (DELETE). DELETE tách riêng: xoá là mất "Xuất"/"Nhận" của cả hai quán trong Check Cost — phải tick thêm.
  {
    resource: "MATERIAL_TRANSFERS",
    label: "Phiếu điều chuyển",
    group: "Kho",
    actions: ["VIEW", "ADD", "EDIT", "DELETE", "RECEIVE"],
  },

  // DELETE bị chặn khi phiếu còn là mốc đầu/cuối kỳ của một phiếu Check Cost (kể cả phiếu đã huỷ).
  { resource: "STOCK_CHECKS", label: "Phiếu kiểm kê quán", group: "Kiểm kê quán", actions: ["VIEW", "ADD", "EDIT", "DELETE"] },
  // DEDUCT: bỏ tích dòng huỷ để Check Cost không trừ phần đó (tính như hàng đã dùng).
  { resource: "MATERIAL_WASTE", label: "Phiếu huỷ nguyên liệu", group: "Kiểm kê quán", actions: ["VIEW", "ADD", "EDIT", "DELETE", "DEDUCT"] },

  { resource: "PRODUCTS", label: "Hàng hoá", group: "Danh mục", actions: CRUD },
  { resource: "PRODUCT_GROUPS", label: "Nhóm hàng hoá", group: "Danh mục", actions: CRUD },
  { resource: "UNITS", label: "Đơn vị tính", group: "Danh mục", actions: CRUD },
  { resource: "WAREHOUSES", label: "Kho hàng", group: "Danh mục", actions: CRUD },
  { resource: "SUPPLIERS", label: "Nhà cung cấp", group: "Danh mục", actions: CRUD },
  { resource: "FINISHED_GOODS", label: "Đồ thành phẩm & công thức", group: "Danh mục", actions: CRUD },

  { resource: "USERS", label: "Tài khoản người dùng", group: "Quản trị", actions: CRUD },
  { resource: "ROLES", label: "Vai trò & phân quyền", group: "Quản trị", actions: CRUD },
  // Token cho Claude trên web đọc dữ liệu qua /mcp. Quản lý token còn đòi DATA.SCOPE_ALL (xem
  // mcpTokens.routes) vì token đọc được mọi quán.
  { resource: "MCP_TOKENS", label: "Token MCP (Claude đọc dữ liệu)", group: "Quản trị", actions: CRUD },
  { resource: "REORDER_THRESHOLDS", label: "Định lượng Order nhanh", group: "Quản trị", actions: ["VIEW", "EDIT"] },
  // Cặp đồ thành phẩm bên bán ↔ hàng hoá bên mua của Order nội bộ. EDIT = thêm/xoá cặp.
  { resource: "INTERNAL_ORDER_PAIRS", label: "Cặp hàng order nội bộ", group: "Quản trị", actions: ["VIEW", "EDIT"] },
  { resource: "SUPPLIER_PRICES", label: "Giá theo Nhà cung cấp", group: "Quản trị", actions: ["VIEW", "EDIT"] },
  { resource: "PURCHASE_SUMMARY", label: "Tổng hợp đặt NCC", group: "Quản trị", actions: ["VIEW"] },
  { resource: "DEADLINES", label: "Hạn order & kiểm kê", group: "Quản trị", actions: ["VIEW", "EDIT"] },
  // Đối chiếu hoá đơn theo kỳ: tiền hàng NCC (từ phiếu nhập kho), HĐ KH các quán hộ kinh doanh đã xuất.
  { resource: "INVOICE_PROCESSING", label: "Invoice processing", group: "Quản trị", actions: CRUD },

  // ADD = nhập doanh số (nhập lại cùng ngày/ca là GHI ĐÈ, nên không cần EDIT riêng) ·
  // DELETE = xoá dữ liệu một ngày khi nhập sai nguồn.
  { resource: "POS_SALES", label: "Doanh số POS", group: "Quản trị", actions: ["VIEW", "ADD", "DELETE"] },
  { resource: "POS_ITEM_MAPPING", label: "Ánh xạ món POS", group: "Quản trị", actions: ["VIEW", "EDIT"] },
  { resource: "SHIFT_DEFINITIONS", label: "Khung giờ ca", group: "Quản trị", actions: ["VIEW", "EDIT"] },

  // Trục BÁN RA của tiệm bánh, tương đương POS_SALES của quán — nên cũng không có EDIT: nhập lại
  // cùng ô (ngày, người mua, bánh) là GHI ĐÈ.
  { resource: "BAKERY_SALES", label: "Bánh bán ra", group: "Quản trị", actions: ["VIEW", "ADD", "DELETE"] },
  { resource: "BAKERY_COST_CHECKS", label: "Check Cost tiệm bánh", group: "Kho", actions: ["VIEW", "ADD", "EDIT", "DELETE"] },
] as const satisfies readonly { resource: string; label: string; group: string; actions: readonly PermissionAction[] }[];

export type PermissionResource = (typeof PERMISSION_RESOURCES)[number]["resource"];

/**
 * Mã phạm vi — KHÔNG dùng để chặn route, chỉ để thu hẹp dữ liệu (đưa vào `where`). Có mã này thì
 * thấy và thao tác được dữ liệu của mọi quán; không có thì chỉ dữ liệu chính mình tạo ra. Dùng
 * chung một mã cho mọi module gắn với quán, để không có chuyện thấy đơn mà không thấy phiếu kiểm.
 */
export const SCOPE_ALL_CODE = "DATA.SCOPE_ALL";
export const SCOPE_ALL_LABEL = "Xem & thao tác dữ liệu của mọi quán";

export function allPermissionCodes(): string[] {
  return [...PERMISSION_RESOURCES.flatMap((r) => r.actions.map((a) => `${r.resource}.${a}`)), SCOPE_ALL_CODE];
}

/**
 * Chuẩn hoá danh sách mã sắp lưu cho một vai trò, đồng thời chặn leo quyền: người thao tác chỉ
 * được THÊM hoặc BỚT những mã chính họ đang có. Mã vai trò đã có sẵn mà người sửa không nắm thì
 * phải giữ nguyên — nhờ vậy người quản lý một phần vẫn sửa được vai trò rộng hơn mình ở những ô
 * mình nắm, nhưng không gỡ được quyền mình không nắm. Luật so với quyền của người cấp nên tự bao
 * cả các mã thêm về sau. Vượt quyền thì BÁO LỖI chứ không lọc im.
 */
export function sanitizePermissions(
  requested: string[],
  granter: { isSystem: boolean; permissions: string[] },
  current: string[] = [],
): string[] {
  const valid = new Set(allPermissionCodes());
  const unknown = requested.filter((c) => !valid.has(c));
  if (unknown.length > 0) throw new HttpError(400, `Mã quyền không hợp lệ: ${unknown.join(", ")}`);

  const clean = [...new Set(requested)];
  if (!granter.isSystem) {
    const grantable = new Set(granter.permissions);
    const before = new Set(current);
    const after = new Set(clean);
    const changed = [...clean.filter((c) => !before.has(c)), ...current.filter((c) => !after.has(c))];
    const beyond = changed.filter((c) => !grantable.has(c));
    if (beyond.length > 0) {
      throw new HttpError(403, `Bạn không thể cấp hoặc gỡ quyền mà chính bạn không có: ${beyond.join(", ")}`);
    }
  }
  return clean.sort();
}
