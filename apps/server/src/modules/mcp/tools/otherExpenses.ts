import { prisma } from "../../../config/db";
import type { OtherExpenseCategory, Prisma } from "../../../generated/prisma/client";
import { capRows, dateColumnRange, dateRangeInput, defineTool, EXPENSE_ROW_DOC, formatDateColumn, num, shopIdParam, type ExpenseRow } from "../shared";

/** Nhãn loại chi — chép từ lib/format.ts của web; claude.ai đọc nhãn dễ hơn mã enum. */
const CATEGORY_LABEL: Record<OtherExpenseCategory, string> = {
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

export const otherExpenses = defineTool({
  name: "other_expenses",
  title: "Chi ngoài",
  description:
    "Các khoản trong sổ Chi ngoài theo ngày chi. Quán = trường \"Quán chi\" của khoản chi " +
    "(có thể trống ở khoản cũ — khi lọc shopId thì khoản trống quán bị loại). " +
    `${EXPENSE_ROW_DOC} Thêm: category (loại chi: Mặt bằng, Internet điện nước, NVL bánh ngọt/trà/ĐAV/nhà hàng, ` +
    "Đầu tư, Marketing, Khác — khoản ghi trước khi có trường này đều là \"Khác\"), createdBy (người gõ vào sổ, có thể khác quán).",
  input: { ...dateRangeInput, shopId: shopIdParam },
  run: async ({ from, to, shopId }) => {
    const where: Prisma.OtherExpenseWhereInput = { spentAt: dateColumnRange(from, to), shopId };
    const items = await prisma.otherExpense.findMany({
      where,
      orderBy: [{ spentAt: "asc" }, { createdAt: "asc" }],
      include: { shop: { select: { name: true } }, createdBy: { select: { name: true } } },
    });
    const rows: (ExpenseRow & { category: string; createdBy: string | null })[] = items.map((it) => ({
      date: formatDateColumn(it.spentAt),
      name: it.content,
      unit: it.unit,
      quantity: num(it.quantity),
      unitPrice: num(it.unitPrice),
      amount: num(it.amount),
      source: "Chi ngoài",
      docCode: null,
      note: it.note,
      shop: it.shop?.name ?? null,
      category: CATEGORY_LABEL[it.category],
      createdBy: it.createdBy?.name ?? null,
    }));
    const sum = await prisma.otherExpense.aggregate({ where, _sum: { amount: true } });
    return { totalAmount: num(sum._sum.amount) ?? 0, ...capRows(rows) };
  },
});
