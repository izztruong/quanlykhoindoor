import { formatCurrency } from "@/lib/format";
import type { ExpenseProposal, ExpenseProposalStatus } from "@/types";

export const EXPENSE_PROPOSAL_STATUS_LABEL: Record<ExpenseProposalStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  ADVANCED: "Đã tạm ứng",
  REAPPROVAL: "Chờ duyệt bổ sung",
  SPENT: "Hoàn thành",
};

export const EXPENSE_PROPOSAL_STATUS_TONE: Record<ExpenseProposalStatus, "gray" | "green" | "red" | "yellow" | "blue"> = {
  PENDING: "yellow",
  APPROVED: "blue",
  REJECTED: "red",
  ADVANCED: "blue",
  REAPPROVAL: "yellow",
  SPENT: "green",
};

/**
 * Số hiện ở dòng "Tổng tiền" của danh sách: phiếu đã hoàn thành hiện THỰC CHI, còn lại hiện số dự kiến.
 * `spentAmount` chỉ được ghi ở bước Hoàn thành. Dải tổng theo bộ lọc do server cộng theo đúng luật này
 * (GET /expense-proposals) — đổi một bên phải đổi bên kia. Chép từ web, không tự đồng bộ.
 */
export function expenseProposalDisplayTotal(p: Pick<ExpenseProposal, "totalAmount" | "spentAmount">): number {
  return Number(p.spentAmount ?? p.totalAmount);
}

/**
 * Phiếu Chờ duyệt: ai có quyền Xoá cũng xoá được. Phiếu đã xử lý: chỉ vai trò hệ thống (Quản trị viên).
 * Server kiểm lại đúng luật này ở DELETE /expense-proposals/:id.
 */
export function canDeleteExpenseProposal(status: ExpenseProposalStatus, hasDelete: boolean, isSystem: boolean): boolean {
  return isSystem || (status === "PENDING" && hasDelete);
}

/** Câu hỏi xác nhận xoá — nêu rõ tiền đã ứng / đã chi và số ảnh sẽ mất theo phiếu. */
export function expenseProposalDeleteMessage(p: ExpenseProposal, advanced: number): string {
  const losses: string[] = [];
  if (advanced > 0) losses.push(`- Đã tạm ứng: ${formatCurrency(advanced)}`);
  if (p.spentAmount != null) losses.push(`- Đã chi thực tế: ${formatCurrency(p.spentAmount)}`);
  const images = p._count?.images ?? 0;
  if (images > 0) losses.push(`- ${images} ảnh chứng từ`);

  const head = `Xoá phiếu ${p.code} (${EXPENSE_PROPOSAL_STATUS_LABEL[p.status]})?`;
  if (losses.length === 0) return `${head} Không thể hoàn tác.`;
  return [head, "", "Sẽ xoá vĩnh viễn:", ...losses, "", "Không thể hoàn tác."].join("\n");
}

/** Khớp MAX_IMAGES_PER_PROPOSAL ở server — server vẫn là nơi chốt, đây chỉ để báo sớm. */
export const MAX_PROPOSAL_IMAGES = 10;

const roundMoney = (value: number) => Math.round(value * 100) / 100;

/**
 * Tính trước trên form để người dùng thấy số ngay khi gõ. Cùng công thức với toItemRows ở server
 * (apps/server/src/modules/expenseProposals/expenseProposals.service.ts) — số lưu thật vẫn do
 * server tính lại.
 */
export function computeExpenseTotals(rows: { unitPrice: number; quantity: number }[]) {
  const amounts = rows.map((row) => roundMoney(row.unitPrice * row.quantity));
  const total = roundMoney(amounts.reduce((sum, amount) => sum + amount, 0));
  return { amounts, total };
}

/** Ngày hôm nay theo giờ máy người dùng, dạng "YYYY-MM-DD" cho <input type="date">. Không cắt chuỗi ISO (là giờ UTC). */
export function todayForDateInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
