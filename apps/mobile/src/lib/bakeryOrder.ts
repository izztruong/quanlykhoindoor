import type { BadgeTone } from "@/components/ui/Badge";
import type { BakeryOrder, BakeryOrderStatus } from "@/types";

/** Nhãn và màu trạng thái đơn bánh — giữ đúng bản web (lib/format.ts + BakeryOrderStatusBadge). */
export const BAKERY_ORDER_STATUS_LABEL: Record<BakeryOrderStatus, string> = {
  ORDERED: "Chờ tiệm bánh xác nhận",
  CONFIRMED: "Chờ vận chuyển lấy",
  IN_TRANSIT: "Đang giao",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
};

/**
 * Nhãn theo cả đơn: đơn KHÔNG vận chuyển nằm ở CONFIRMED nhưng là đang chờ quán nhận, không phải chờ VC
 * lấy. Giữ đúng bản web (BakeryOrderStatusBadge).
 */
export function bakeryOrderStatusLabel(order: { status: BakeryOrderStatus; needsDelivery?: boolean }): string {
  if (order.status === "CONFIRMED" && order.needsDelivery === false) return "Chờ quán nhận";
  return BAKERY_ORDER_STATUS_LABEL[order.status];
}

export const BAKERY_ORDER_STATUS_TONE: Record<BakeryOrderStatus, BadgeTone> = {
  ORDERED: "yellow",
  CONFIRMED: "blue",
  IN_TRANSIT: "blue",
  COMPLETED: "green",
  CANCELLED: "gray",
};

export const BAKERY_ORDER_STATUS_OPTIONS = (Object.keys(BAKERY_ORDER_STATUS_LABEL) as BakeryOrderStatus[]).map((value) => ({
  value,
  label: BAKERY_ORDER_STATUS_LABEL[value],
}));

/** Số lượng gõ tay: nhận cả dấu phẩy thập phân. Rỗng = NaN để nơi gọi báo lỗi. */
export function parseQty(value: string): number {
  return value.trim() === "" ? NaN : Number(value.replace(",", "."));
}

/** Đơn kèm SL đặt từng bánh (`?withItems=1`) — chép từ web hooks/useBakeryOrders.ts. */
export interface BakeryOrderWithItems extends Omit<BakeryOrder, "items"> {
  items: { productId: string; orderedQty: string; product: { id: string; code: string; name: string; unit?: { name: string } | null } }[];
}

export interface BakeryOrderSummaryRow {
  productId: string;
  code: string;
  name: string;
  unit: string;
  total: number;
  byShop: { shopName: string; qty: number }[];
}

// Cộng dồn số lẻ dễ ra đuôi 0,30000000000000004 — làm tròn 3 chữ số như cột DB.
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Cộng SL ĐẶT từng bánh của các đơn, chia theo quán. Đơn huỷ không cộng — trừ khi bộ lọc trạng thái
 * (chuỗi phẩy "ORDERED,CANCELLED") có "Đã huỷ": người dùng muốn xem chính những đơn ấy. Cùng luật với file
 * Excel tổng hợp bên web (BakeryOrderSummaryExport) — đổi một bên thì đổi bên kia.
 */
export function summarizeBakeryOrders(orders: BakeryOrderWithItems[], status?: string) {
  const includeCancelled = (status ?? "").split(",").includes("CANCELLED");
  const counted = orders.filter((o) => includeCancelled || o.status !== "CANCELLED");
  const rows = new Map<string, BakeryOrderSummaryRow & { shops: Map<string, number> }>();
  for (const order of counted) {
    const shopName = order.shopUser?.name ?? "—";
    for (const line of order.items) {
      const row = rows.get(line.productId) ?? {
        productId: line.productId,
        code: line.product.code,
        name: line.product.name,
        unit: line.product.unit?.name ?? "",
        total: 0,
        byShop: [],
        shops: new Map<string, number>(),
      };
      const qty = Number(line.orderedQty);
      row.total += qty;
      row.shops.set(shopName, (row.shops.get(shopName) ?? 0) + qty);
      rows.set(line.productId, row);
    }
  }
  const result: BakeryOrderSummaryRow[] = [...rows.values()]
    .map(({ shops, ...row }) => ({
      ...row,
      total: round3(row.total),
      byShop: [...shops]
        .map(([shopName, qty]) => ({ shopName, qty: round3(qty) }))
        .sort((a, b) => a.shopName.localeCompare(b.shopName, "vi")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return { orderCount: counted.length, rows: result };
}
