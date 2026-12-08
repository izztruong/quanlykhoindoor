import type { LucideIcon } from "lucide-react";
import { Boxes, ClipboardList, ShieldCheck, ShoppingCart, Wallet, Warehouse } from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  /**
   * Mã quyền "RESOURCE.ACTION" cần để thấy mục này. Cũng dùng để chặn trang: app/(app)/layout.tsx
   * lấy mục có href là tiền tố dài nhất của đường dẫn hiện tại rồi kiểm mã này.
   */
  permission: string;
}

export interface NavSection {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const navSections: NavSection[] = [
  {
    label: "Tài chính",
    icon: Wallet,
    items: [
      { label: "Phiếu đề xuất chi", href: "/expense-proposals", permission: "EXPENSE_PROPOSALS.VIEW" },
      { label: "Chi chốt ca", href: "/shift-expenses", permission: "SHIFT_EXPENSES.VIEW" },
      { label: "Chi ngoài", href: "/other-expenses", permission: "OTHER_EXPENSES.VIEW" },
    ],
  },
  {
    label: "Order",
    icon: ShoppingCart,
    items: [
      { label: "Danh sách đơn hàng", href: "/orders", permission: "ORDERS.VIEW" },
      { label: "Tạo đơn hàng", href: "/orders/new", permission: "ORDERS.ADD" },
      { label: "Order nhanh", href: "/orders/quick", permission: "ORDERS.ADD" },
      { label: "Order bánh", href: "/bakery-orders", permission: "BAKERY_ORDERS.VIEW" },
      { label: "Order nội bộ", href: "/internal-orders", permission: "INTERNAL_ORDERS.VIEW" },
    ],
  },
  {
    label: "Kho",
    icon: Warehouse,
    items: [
      { label: "Phiếu nhập kho", href: "/stock/imports", permission: "STOCK_IMPORTS.VIEW" },
      { label: "Phiếu Check Cost", href: "/cost-checks", permission: "COST_CHECKS.VIEW" },
      { label: "Check Cost tiệm bánh", href: "/bakery-cost-checks", permission: "BAKERY_COST_CHECKS.VIEW" },
      { label: "Phiếu điều chuyển", href: "/material-transfers", permission: "MATERIAL_TRANSFERS.VIEW" },
    ],
  },
  {
    label: "Kiểm kê quán",
    icon: ClipboardList,
    items: [
      { label: "Phiếu kiểm kê", href: "/stock-checks", permission: "STOCK_CHECKS.VIEW" },
      { label: "Phiếu huỷ nguyên liệu", href: "/material-waste", permission: "MATERIAL_WASTE.VIEW" },
    ],
  },
  {
    label: "Danh mục",
    icon: Boxes,
    items: [
      { label: "Hàng hoá", href: "/catalog/products", permission: "PRODUCTS.VIEW" },
      { label: "Nhóm hàng hoá", href: "/catalog/product-groups", permission: "PRODUCT_GROUPS.VIEW" },
      { label: "Đơn vị tính", href: "/catalog/units", permission: "UNITS.VIEW" },
      { label: "Kho hàng", href: "/catalog/warehouses", permission: "WAREHOUSES.VIEW" },
      { label: "Nhà cung cấp", href: "/catalog/suppliers", permission: "SUPPLIERS.VIEW" },
      { label: "Đồ thành phẩm", href: "/catalog/finished-goods", permission: "FINISHED_GOODS.VIEW" },
      { label: "Menu & nguyên liệu theo quán", href: "/admin/finished-good-menus", permission: "FINISHED_GOODS.VIEW" },
    ],
  },
  {
    label: "Quản trị",
    icon: ShieldCheck,
    items: [
      { label: "Tài khoản người dùng", href: "/admin/users", permission: "USERS.VIEW" },
      { label: "Vai trò & phân quyền", href: "/admin/roles", permission: "ROLES.VIEW" },
      { label: "Token MCP", href: "/admin/mcp-tokens", permission: "MCP_TOKENS.VIEW" },
      { label: "Định lượng Order nhanh", href: "/admin/reorder-thresholds", permission: "REORDER_THRESHOLDS.VIEW" },
      { label: "Giá theo Nhà cung cấp", href: "/admin/product-supplier-prices", permission: "SUPPLIER_PRICES.VIEW" },
      { label: "Tổng hợp đặt NCC", href: "/admin/purchase-summary", permission: "PURCHASE_SUMMARY.VIEW" },
      { label: "Invoice processing", href: "/admin/invoice-processing", permission: "INVOICE_PROCESSING.VIEW" },
      { label: "Hạn order & kiểm kê", href: "/admin/deadlines", permission: "DEADLINES.VIEW" },
      { label: "Khung giờ ca", href: "/admin/shift-definitions", permission: "SHIFT_DEFINITIONS.VIEW" },
      { label: "Doanh số POS", href: "/admin/pos-sales", permission: "POS_SALES.VIEW" },
      { label: "Bánh bán ra", href: "/admin/bakery-sales", permission: "BAKERY_SALES.VIEW" },
      { label: "Ánh xạ món POS", href: "/admin/pos-item-mapping", permission: "POS_ITEM_MAPPING.VIEW" },
      { label: "Cặp hàng order nội bộ", href: "/admin/internal-order-pairs", permission: "INTERNAL_ORDER_PAIRS.VIEW" },
    ],
  },
];

/**
 * Các trang con mà quyền khác trang cha trong menu (vd /stock/imports/new cần ADD chứ không chỉ
 * VIEW). Khớp theo tiền tố dài nhất như mục menu; `[id]` khớp một đoạn đường dẫn bất kỳ.
 */
const extraPageRules: { pattern: RegExp; permission: string }[] = [
  { pattern: /^\/stock\/imports\/new(\/|$)/, permission: "STOCK_IMPORTS.ADD" },
  { pattern: /^\/stock\/imports\/[^/]+\/edit(\/|$)/, permission: "STOCK_IMPORTS.EDIT" },
  { pattern: /^\/cost-checks\/new(\/|$)/, permission: "COST_CHECKS.ADD" },
  { pattern: /^\/bakery-orders\/new(\/|$)/, permission: "BAKERY_ORDERS.ADD" },
  { pattern: /^\/internal-orders\/new(\/|$)/, permission: "INTERNAL_ORDERS.ADD" },
  { pattern: /^\/material-transfers\/new(\/|$)/, permission: "MATERIAL_TRANSFERS.ADD" },
  { pattern: /^\/material-transfers\/[^/]+\/edit(\/|$)/, permission: "MATERIAL_TRANSFERS.EDIT" },
  { pattern: /^\/stock-checks\/new(\/|$)/, permission: "STOCK_CHECKS.ADD" },
  { pattern: /^\/stock-checks\/[^/]+\/edit(\/|$)/, permission: "STOCK_CHECKS.EDIT" },
  { pattern: /^\/material-waste\/new(\/|$)/, permission: "MATERIAL_WASTE.ADD" },
  { pattern: /^\/material-waste\/[^/]+\/edit(\/|$)/, permission: "MATERIAL_WASTE.EDIT" },
  { pattern: /^\/expense-proposals\/new(\/|$)/, permission: "EXPENSE_PROPOSALS.ADD" },
  { pattern: /^\/expense-proposals\/[^/]+\/edit(\/|$)/, permission: "EXPENSE_PROPOSALS.EDIT" },
];

/** Mã quyền cần để mở một đường dẫn, hoặc null nếu trang không bị giới hạn (vd /profile). */
export function requiredPermissionFor(pathname: string): string | null {
  const extra = extraPageRules.find((rule) => rule.pattern.test(pathname));
  if (extra) return extra.permission;

  let best: NavItem | null = null;
  for (const item of navSections.flatMap((section) => section.items)) {
    const matches = pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (matches && (!best || item.href.length > best.href.length)) best = item;
  }
  return best?.permission ?? null;
}
