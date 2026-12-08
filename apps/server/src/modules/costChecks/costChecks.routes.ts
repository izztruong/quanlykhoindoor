import { Router } from "express";
import { prisma } from "../../config/db";
import { assertInScope, ownerWhere, requirePermission, type AuthUser } from "../../middleware/auth";
import type { Prisma } from "../../generated/prisma/client";
import { HttpError } from "../../utils/httpError";
import { parseDateRange, parsePagination } from "../../utils/pagination";
import {
  compareMaterialRows,
  costCheckDetailInclude,
  costCheckListInclude,
  createCostCheck,
  loadInternalSalesForPeriod,
  loadPosSalesForPeriod,
  type FinancialSummary,
  type MaterialRow,
  type PosCoverage,
} from "./costChecks.service";
import { costCheckCreateSchema, costCheckPosPreviewSchema, costCheckStatusSchema } from "./costChecks.schemas";

/**
 * Phạm vi quán neo theo `CostCheck.userId` (quán được check), KHÔNG theo `createdById`: admin lập hộ
 * là chuyện thường, lọc theo người tạo thì quán không thấy phiếu của chính mình — cùng lý do với
 * phiếu nhập kho lọc theo chủ kho. Một quán một kho nên hai cách neo chỉ ra cùng một quán.
 */
export const costChecksRouter = Router();

/** Lập phiếu (và xem trước POS) cho quán khác thì phải có phạm vi ALL. */
function assertCostCheckShopInScope(userId: string, user: AuthUser | undefined) {
  if (user?.scope !== "ALL" && userId !== user?.id) {
    throw new HttpError(403, "Bạn chỉ lập được phiếu Check Cost cho quán của mình");
  }
}

costChecksRouter.get("/", requirePermission("COST_CHECKS"), async (req, res) => {
  const { from, to } = parseDateRange(req);
  const { userId } = req.query as Record<string, string>;
  const { skip, take, page, pageSize } = parsePagination(req, 20);
  const where = {
    createdAt: from || to ? { gte: from, lte: to } : undefined,
    userId: ownerWhere(req.user, userId),
    // Phiếu của TIỆM BÁNH cũng là một dòng CostCheck nhưng thuộc danh sách riêng
    // (/api/bakery-cost-checks): khối tổng hợp tài chính của nó khác hẳn, lẫn vào đây là người dùng
    // mở ra thấy số liệu không khớp nhãn.
    user: { role: { isBakery: false } },
  };

  const [items, total] = await Promise.all([
    prisma.costCheck.findMany({
      where, orderBy: { createdAt: "desc" }, skip, take,
      include: costCheckListInclude,
      omit: { reportSnapshot: true },
    }),
    prisma.costCheck.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});

/**
 * Xem trước doanh số POS sẽ dùng cho một kỳ, trước khi bấm tạo phiếu.
 *
 * Đặt trong module này chứ KHÔNG gọi `/pos-sales/*` từ web: phép cắt kỳ nhờ vậy chỉ tồn tại ở một chỗ
 * (`loadPosSalesForPeriod`), nên form xem trước và lúc tạo phiếu không thể lệch nhau.
 */
costChecksRouter.get("/pos-preview", requirePermission("COST_CHECKS"), async (req, res) => {
  const query = costCheckPosPreviewSchema.parse(req.query);
  assertCostCheckShopInScope(query.userId, req.user);

  const [opening, closing] = await Promise.all([
    prisma.stockCheck.findUnique({ where: { id: query.openingStockCheckId }, select: { checkedAt: true, createdById: true } }),
    prisma.stockCheck.findUnique({ where: { id: query.closingStockCheckId }, select: { checkedAt: true, createdById: true } }),
  ]);
  if (!opening || !closing) throw new HttpError(404, "Không tìm thấy phiếu kiểm kê đầu/cuối kỳ");
  if (opening.createdById !== query.userId || closing.createdById !== query.userId) {
    throw new HttpError(400, "Phiếu kiểm kê đầu/cuối kỳ phải cùng thuộc quán được chọn");
  }
  if (opening.checkedAt >= closing.checkedAt) {
    throw new HttpError(400, "Phiếu kiểm kê đầu kỳ phải có thời gian trước phiếu cuối kỳ");
  }

  const sales = await loadPosSalesForPeriod(query.userId, opening, closing);
  // Cùng bộ nạp với lúc tạo phiếu, để con số xem trước khớp con số chốt.
  const internalSales = await loadInternalSalesForPeriod(query.userId, opening, closing);
  const finishedGoods = await prisma.finishedGoodItem.findMany({
    where: { id: { in: [...sales.byItem.keys()] } },
    select: { id: true, code: true, name: true, category: true, unit: { select: { name: true } } },
  });
  const byId = new Map(finishedGoods.map((f) => [f.id, f]));

  res.json({
    cellCount: sales.cells.length,
    totalQuantity: [...sales.byItem.values()].reduce((sum, q) => sum + q, 0),
    coverage: sales.coverage,
    items: [...sales.byItem]
      .map(([finishedGoodItemId, quantity]) => ({ finishedGoodItem: byId.get(finishedGoodItemId) ?? null, quantity }))
      .sort((a, b) => (a.finishedGoodItem?.name ?? "").localeCompare(b.finishedGoodItem?.name ?? "")),
    // Order nội bộ quán này đã bán trong kỳ — Check Cost cộng thêm vào doanh thu + định mức.
    internal: {
      lineCount: internalSales.length,
      amount: internalSales.reduce((sum, it) => sum + it.amount, 0),
    },
  });
});

costChecksRouter.get("/:id", requirePermission("COST_CHECKS"), async (req, res) => {
  const item = await prisma.costCheck.findUnique({ where: { id: req.params.id }, include: costCheckDetailInclude });
  if (!item) throw new HttpError(404, "Không tìm thấy phiếu Check Cost");
  // Chốt phạm vi TRƯỚC đoạn bổ sung nhãn phân loại bên dưới: đoạn đó ghi lại snapshot, không để
  // người ngoài phạm vi chạm vào bản ghi của quán khác dù chỉ là ghi thêm khoá.
  assertInScope([item.userId], req.user, "Không tìm thấy phiếu Check Cost");

  let snapshot = item.reportSnapshot as unknown as
    | { rows: MaterialRow[]; summary: FinancialSummary; posCoverage?: PosCoverage }
    | null;
  if (!snapshot) {
    // KHÔNG tính lại phiếu chưa có snapshot nữa. Trước đây đường này tính một lần rồi lưu, nhưng từ
    // khi cột "Nhận trong kỳ" đổi nguồn (SL nhận trên đơn → phiếu nhập kho), tính lại một phiếu cũ
    // là tính bằng nguồn MỚI cho kỳ mà người dùng đã chốt bằng nguồn CŨ — và ghi vĩnh viễn, chỉ vì
    // ai đó mở trang. Chốt `looksEmpty` cũ chỉ chặn được ca `theoretical` toàn 0, không chặn ca này.
    throw new HttpError(
      409,
      "Phiếu này được chốt từ trước khi số liệu đổi nguồn nên không tính lại được. Hãy tạo lại phiếu Check Cost cho cùng kỳ.",
    );
  } else if (snapshot.rows.some((row) => row.productType == null || row.productGroupName == null)) {
    // Snapshot chốt trước khi báo cáo gộp theo Loại/Nhóm hàng hoá — bổ sung hai nhãn phân loại rồi
    // lưu lại để lần xem sau không phải tra nữa. CHỈ thêm khoá phân loại và sắp xếp lại thứ tự
    // dòng: mọi con số đã chốt giữ nguyên, nên phiếu cũ không bị số liệu đổi theo danh mục hiện tại.
    const products = await prisma.product.findMany({
      where: { id: { in: snapshot.rows.map((row) => row.productId) } },
      select: { id: true, type: true, productGroup: { select: { name: true } } },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    const rows = snapshot.rows
      .map((row) => {
        const product = productById.get(row.productId);
        return {
          ...row,
          // Hàng hoá đã bị xoá khỏi danh mục thì không còn biết loại/nhóm — dồn về nhóm cuối bảng.
          productType: row.productType ?? product?.type ?? "KHAC",
          productGroupName: row.productGroupName ?? product?.productGroup.name ?? "Chưa phân nhóm",
        };
      })
      .sort(compareMaterialRows);

    // Spread cả snapshot cũ rồi mới ghi đè `rows`: liệt kê tay từng khoá là mỗi khoá thêm về sau
    // (vd `useVat`) bị XOÁ LẶNG LẼ khỏi phiếu ngay lần đầu ai đó mở một phiếu cũ.
    snapshot = { ...snapshot, rows };
    await prisma.costCheck.update({
      where: { id: item.id },
      data: { reportSnapshot: snapshot as unknown as Prisma.InputJsonValue },
    });
  }

  const { reportSnapshot: _reportSnapshot, ...rest } = item;
  res.json({
    ...rest,
    report: snapshot.rows,
    financialSummary: snapshot.summary,
    // Phiếu chốt trước khi có cảnh báo phủ dữ liệu POS thì không có khoá này — client hiện gì cũng không.
    posCoverage: snapshot.posCoverage ?? null,
  });
});

costChecksRouter.post("/", requirePermission("COST_CHECKS"), async (req, res) => {
  const data = costCheckCreateSchema.parse(req.body);
  assertCostCheckShopInScope(data.userId, req.user);
  const item = await createCostCheck(data, req.user);
  res.status(201).json(item);
});

// Huỷ mềm — giữ lại lịch sử thay vì xoá hẳn (cần COST_CHECKS.EDIT).
costChecksRouter.patch("/:id/status", requirePermission("COST_CHECKS"), async (req, res) => {
  const { status } = costCheckStatusSchema.parse(req.body);
  const existing = await prisma.costCheck.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, "Không tìm thấy phiếu Check Cost");
  assertInScope([existing.userId], req.user, "Không tìm thấy phiếu Check Cost");

  const item = await prisma.costCheck.update({
    where: { id: req.params.id },
    data: { status },
    include: costCheckListInclude,
    omit: { reportSnapshot: true },
  });
  res.json(item);
});

/**
 * Xoá hẳn (cần COST_CHECKS.DELETE) — khác PATCH /status là huỷ mềm. Dòng `CostCheckSoldItem` xoá theo
 * cascade; không bảng nào khác trỏ tới `CostCheck`, nên không có phiếu nào phải cảnh báo lập lại.
 *
 * Chặn phiếu TIỆM BÁNH ở đây (404) dù nó cùng bảng: quyền COST_CHECKS không được với sang loại phiếu
 * mà vai trò đó có thể không được xem — đường xoá của tiệm bánh nằm ở /bakery-cost-checks/:id.
 */
costChecksRouter.delete("/:id", requirePermission("COST_CHECKS"), async (req, res) => {
  const existing = await prisma.costCheck.findFirst({
    where: { id: req.params.id, user: { role: { isBakery: false } } },
    select: { id: true, userId: true },
  });
  if (!existing) throw new HttpError(404, "Không tìm thấy phiếu Check Cost");
  assertInScope([existing.userId], req.user, "Không tìm thấy phiếu Check Cost");

  await prisma.costCheck.delete({ where: { id: existing.id } });
  res.status(204).end();
});
