import type { ExpenseProposalWithSpentItems } from "@/hooks/useExpenseProposals";
import { formatDateOnly } from "@/lib/format";

/**
 * Xuất Excel phiếu đề xuất chi: CHỈ bảng chi thực tế, mỗi dòng một hạng mục, kèm thông tin phiếu để lọc/
 * đối chiếu ngay trong Excel. Bảng chi dự kiến cố ý không xuất. Hàm thuần — tách khỏi component để kiểm
 * được bằng script mà không cần trình duyệt.
 */
export const SPENT_EXPORT_HEADER = [
  "Mã phiếu",
  "Ngày tạo phiếu",
  "Quán chi",
  "Người lập",
  "Người duyệt",
  "Mục đích sử dụng",
  "Ngày nộp hoá đơn",
  "Nội dung",
  "Đơn vị",
  "Số lượng",
  "Đơn giá",
  "Thành tiền",
  "Ghi chú",
];

export const SPENT_EXPORT_WIDTHS = [22, 14, 18, 18, 18, 36, 16, 36, 10, 10, 14, 16, 28];

/** Cột "Thành tiền" — dòng Tổng đặt số ở đây. */
const AMOUNT_COL = SPENT_EXPORT_HEADER.indexOf("Thành tiền");

type Cell = string | number | null | undefined;

export function spentExportRows(proposals: ExpenseProposalWithSpentItems[]): Cell[][] {
  const rows: Cell[][] = [];
  let total = 0;

  for (const p of proposals) {
    const head: Cell[] = [
      p.code,
      formatDateOnly(p.proposalDate),
      p.shop?.name ?? "",
      p.createdBy?.name ?? "",
      p.approver?.name ?? "",
      p.purpose,
      p.invoiceDate ? formatDateOnly(p.invoiceDate) : "",
    ];

    if (p.spentItems.length === 0) {
      // Phiếu hoàn thành từ trước khi có bảng chi thực tế: vẫn ra một dòng mang tổng thực chi (nếu có),
      // không thì tổng file lặng lẽ thiếu đúng khoản đó.
      const amount = p.spentAmount == null ? null : Number(p.spentAmount);
      if (amount !== null) total += amount;
      rows.push([...head, "(phiếu cũ — không có bảng chi thực tế)", "", "", "", amount ?? "", ""]);
      continue;
    }

    for (const item of p.spentItems) {
      const amount = Number(item.amount);
      total += amount;
      // Số để dạng số thật, không định dạng sẵn — Excel mới cộng/lọc được.
      rows.push([
        ...head,
        item.content,
        item.unit ?? "",
        Number(item.quantity),
        Number(item.unitPrice),
        amount,
        item.note ?? "",
      ]);
    }
  }

  const totalRow: Cell[] = SPENT_EXPORT_HEADER.map(() => "");
  totalRow[0] = "Tổng";
  // Làm tròn 2 số lẻ: cộng nhiều số thực có thể để lại đuôi sai số kiểu 0.30000000000000004.
  totalRow[AMOUNT_COL] = Math.round(total * 100) / 100;
  rows.push(totalRow);
  return rows;
}
