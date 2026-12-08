"use client";

import { Button } from "@/components/ui/Button";
import { type BakeryOrderFilter, fetchAllBakeryOrdersWithItems } from "@/hooks/useBakeryOrders";
import { ApiError } from "@/lib/api-client";
import { writeWorkbook } from "@/lib/excelExport";
import { Download } from "lucide-react";
import { useState } from "react";

type ExportFilter = Omit<BakeryOrderFilter, "page" | "pageSize">;

/**
 * Xuất Excel TỔNG HỢP order bánh theo bộ lọc đang áp: mỗi dòng một bánh, mỗi cột một quán đặt, ô = tổng
 * SL ĐẶT; cột "Tổng" bên phải và hàng "Tổng" dưới cùng. Đơn đã huỷ không tính — trừ khi bộ lọc trạng thái
 * có tick "Đã huỷ", lúc đó người dùng muốn xem chính những đơn ấy. Cùng luật với `summarizeBakeryOrders`
 * bên app (lib/bakeryOrder.ts) — đổi một bên thì đổi bên kia.
 */
export function BakeryOrderSummaryExport({ filter }: { filter: ExportFilter }) {
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const includeCancelled = (filter.status ?? "").split(",").includes("CANCELLED");
      const orders = (await fetchAllBakeryOrdersWithItems(filter)).filter(
        (o) => includeCancelled || o.status !== "CANCELLED",
      );
      if (orders.length === 0) {
        alert("Không có order bánh nào khớp bộ lọc để xuất.");
        return;
      }

      const shops = new Map<string, string>();
      const products = new Map<string, { code: string; name: string; unit: string }>();
      // productId → shopUserId → tổng SL đặt
      const qty = new Map<string, Map<string, number>>();
      for (const order of orders) {
        shops.set(order.shopUserId, order.shopUser?.name ?? "—");
        for (const line of order.items) {
          products.set(line.productId, { code: line.product.code, name: line.product.name, unit: line.product.unit?.name ?? "" });
          const byShop = qty.get(line.productId) ?? new Map<string, number>();
          byShop.set(order.shopUserId, (byShop.get(order.shopUserId) ?? 0) + Number(line.orderedQty));
          qty.set(line.productId, byShop);
        }
      }

      const shopList = [...shops].sort((a, b) => a[1].localeCompare(b[1], "vi"));
      const productList = [...products].sort((a, b) => a[1].name.localeCompare(b[1].name, "vi"));
      // Cộng dồn số thập phân (SL lẻ) dễ ra đuôi 0,30000000000000004 — làm tròn 3 chữ số như cột DB.
      const round = (n: number) => Math.round(n * 1000) / 1000;

      const rows = productList.map(([productId, p]) => {
        const byShop = qty.get(productId)!;
        const cells = shopList.map(([shopId]) => (byShop.has(shopId) ? round(byShop.get(shopId)!) : ""));
        const total = round([...byShop.values()].reduce((s, n) => s + n, 0));
        return [p.code, p.name, p.unit, ...cells, total];
      });
      const shopTotals = shopList.map(([shopId]) =>
        round(productList.reduce((s, [productId]) => s + (qty.get(productId)!.get(shopId) ?? 0), 0)),
      );
      rows.push(["", "Tổng", "", ...shopTotals, round(shopTotals.reduce((s, n) => s + n, 0))]);

      const range = filter.from || filter.to ? `_${filter.from || "dau"}_${filter.to || "nay"}` : "";
      await writeWorkbook(
        [
          {
            name: "Tổng hợp order bánh",
            header: ["Mã bánh", "Tên bánh", "ĐVT", ...shopList.map(([, name]) => name), "Tổng"],
            widths: [12, 30, 10, ...shopList.map(() => 16), 12],
            rows,
            boldLastRow: true,
          },
        ],
        `tong-hop-order-banh${range}.xlsx`,
      );
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Xuất Excel thất bại");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button type="button" variant="secondary" size="sm" onClick={handleExport} disabled={exporting}>
      <Download size={14} />
      {exporting ? "Đang xuất..." : "Xuất Excel tổng hợp"}
    </Button>
  );
}
