/**
 * Giá xuất CHỐT trên từng dòng phiếu nhập kho (`StockImportItem.exportPrice`): người lập phiếu gõ, để trống thì
 * server lấy giá hàng hoá lúc lập. Đổi giá ở danh mục về sau KHÔNG làm đổi phiếu đã lưu.
 * Server cộng dòng "Tổng tiền xuất (theo bộ lọc)" bằng đúng công thức này (`sumLineAmounts` ở stockImports.routes.ts).
 */
type ExportLine = { quantity: string | number; exportPrice: string | number };

export function exportPrice(line: ExportLine): number {
  return Number(line.exportPrice);
}

export function exportAmount(line: ExportLine): number {
  return Number(line.quantity) * exportPrice(line);
}

export function totalExportAmount(lines: ExportLine[]): number {
  return lines.reduce((sum, line) => sum + exportAmount(line), 0);
}
