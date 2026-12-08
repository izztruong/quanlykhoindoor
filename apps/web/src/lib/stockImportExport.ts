/**
 * Giá xuất trên phiếu nhập kho = giá vốn HIỆN TẠI của hàng hoá trong danh mục (`Product.costPrice`).
 * Cố ý đọc lúc xem, KHÔNG chốt vào phiếu: đổi giá vốn ở danh mục thì giá xuất của mọi phiếu cũ đổi theo.
 * Server cộng dòng "Tổng tiền xuất (theo bộ lọc)" bằng đúng công thức này (`sumExportAmount` ở stockImports.routes.ts).
 */
type ExportLine = { quantity: string | number; product?: { costPrice?: string | number | null } | null };

export function exportPrice(line: ExportLine): number {
  return Number(line.product?.costPrice ?? 0);
}

export function exportAmount(line: ExportLine): number {
  return Number(line.quantity) * exportPrice(line);
}

export function totalExportAmount(lines: ExportLine[]): number {
  return lines.reduce((sum, line) => sum + exportAmount(line), 0);
}
