"use client";

import { BackToListLink } from "@/components/ui/BackToListLink";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { CostCheckSourcesModal, SourceQtyButton, type CostCheckSourceTab } from "@/components/costChecks/CostCheckSourcesModal";
import { useCostCheck, useDeleteCostCheck, useUpdateCostCheckStatus } from "@/hooks/useCostChecks";
import { rememberedListUrl } from "@/hooks/useListUrlState";
import { useCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api-client";
import { formatDateOnly } from "@/lib/dateRange";
import { sanitizeExcelRow } from "@/lib/excelExport";
import { formatCurrency, formatDateTime, formatNumber, formatPercent, formatSignedPercent, labels } from "@/lib/format";
import type { CostCheck, CostCheckFinancialSummary, CostCheckReportRow, ProductType } from "@/types";
import ExcelJS from "exceljs";
import { Ban, FileSpreadsheet, RotateCcw, Trash2 } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

interface CostRatioRow {
  label: string;
  value: number;
  pct: number;
}

/**
 * % chênh lệch thực = SL thực tế dùng / SL theo công thức − 1, tức là dùng vượt (dương) hay hụt
 * (âm) bao nhiêu phần trăm so với định mức; khớp định mức là 0%. null khi hàng hoá không nằm trong
 * công thức nào (mẫu số 0): không có định mức để so thì bỏ trống, hiện 0% sẽ bị đọc nhầm thành
 * "dùng đúng định mức".
 */
function varianceVsTheoreticalPct(row: { theoretical: number; actualUsed: number }): number | null {
  return row.theoretical !== 0 ? row.actualUsed / row.theoretical - 1 : null;
}

/**
 * Phiếu chốt SAU khi tách ĐAV/Bánh mới có `revenueBanh`. Phiếu cũ giữ bố cục 2 cột Trà/ĐAV với nghĩa cũ
 * (ĐAV gộp cả bánh) — điền 0 vào cột Bánh của phiếu cũ là nói sai về nó.
 */
function hasBanhSplit(s: CostCheckFinancialSummary): boolean {
  return s.revenueBanh !== undefined;
}

/** Bảng doanh thu — dùng chung cho trang và sheet Excel. */
function buildRevenueTable(s: CostCheckFinancialSummary): { columns: string[]; rows: { label: string; values: number[] }[] } {
  const split = hasBanhSplit(s);
  const pick = (tra: number, dav: number, banh: number | undefined, total: number) =>
    split ? [tra, dav, banh ?? 0, total] : [tra, dav, total];
  return {
    columns: split ? ["Trà", "ĐAV", "Bánh", "Tổng"] : ["Trà", "ĐAV", "Tổng"],
    rows: [
      { label: "Tổng doanh thu", values: pick(s.revenueTra, s.revenueDav, s.revenueBanh, s.revenueTotal) },
      { label: "Khuyến mãi", values: pick(s.discountTra, s.discountDav, s.discountBanh, s.discountTotal) },
      { label: "Doanh thu thuần", values: pick(s.netRevenueTra, s.netRevenueDav, s.netRevenueBanh, s.netRevenueTotal) },
    ],
  };
}

function buildCostRatioRows(s: CostCheckFinancialSummary): CostRatioRow[] {
  if (!hasBanhSplit(s)) {
    return [
      { label: "Chi phí NVL Trà dự kiến (theo công thức)", value: s.expectedNvlTra, pct: s.expectedNvlTraPct },
      { label: "Chi phí ĐAV dự kiến (theo công thức)", value: s.expectedDav, pct: s.expectedDavPct },
      { label: "Chi phí NVL Trà thực tế", value: s.actualNvlTra, pct: s.actualNvlTraPct },
      { label: "Chi phí ĐAV thực tế", value: s.actualDav, pct: s.actualDavPct },
      { label: "Cốc & ống hút thực tế", value: s.cupsStraws, pct: s.cupsStrawsPct },
      { label: "Cost thực tế / doanh thu Trà (gồm cốc)", value: s.actualCostTraValue, pct: s.actualCostTraPct },
      { label: "Cost thực tế / doanh thu Tổng (gồm cốc, bánh)", value: s.actualCostTotalValue, pct: s.actualCostTotalPct },
      { label: "NVL huỷ / doanh thu thuần Trà", value: s.wasteNvlValue, pct: s.wasteNvlPct },
    ];
  }
  return [
    { label: "Chi phí NVL Trà dự kiến (theo công thức)", value: s.expectedNvlTra, pct: s.expectedNvlTraPct },
    { label: "Chi phí ĐAV dự kiến (theo công thức)", value: s.expectedDav, pct: s.expectedDavPct },
    { label: "Chi phí bánh dự kiến (theo công thức)", value: s.expectedBanh ?? 0, pct: s.expectedBanhPct ?? 0 },
    { label: "Chi phí NVL Trà thực tế", value: s.actualNvlTra, pct: s.actualNvlTraPct },
    { label: "Chi phí ĐAV thực tế", value: s.actualDav, pct: s.actualDavPct },
    { label: "Chi phí bánh thực tế", value: s.actualBanh ?? 0, pct: s.actualBanhPct ?? 0 },
    { label: "Cốc & ống hút thực tế", value: s.cupsStraws, pct: s.cupsStrawsPct },
    { label: "Cost thực tế / doanh thu Trà (gồm cốc)", value: s.actualCostTraValue, pct: s.actualCostTraPct },
    { label: "Cost thực tế / doanh thu Tổng (gồm cốc, ĐAV, bánh)", value: s.actualCostTotalValue, pct: s.actualCostTotalPct },
    { label: "NVL huỷ / doanh thu thuần Trà", value: s.wasteNvlValue, pct: s.wasteNvlPct },
  ];
}

async function exportCostCheckToExcel(costCheck: CostCheck) {
  const workbook = new ExcelJS.Workbook();

  const infoSheet = workbook.addWorksheet("Thông tin chung");
  infoSheet.columns = [{ width: 26 }, { width: 44 }];
  const infoRows: [string, string][] = [
    ["Mã phiếu", costCheck.code],
    ["Quán", costCheck.user?.name ?? "-"],
    ["Phiếu kiểm kê đầu kỳ", `${costCheck.openingStockCheck.code} — ${formatDateTime(costCheck.openingStockCheck.checkedAt)}`],
    ["Phiếu kiểm kê cuối kỳ", `${costCheck.closingStockCheck.code} — ${formatDateTime(costCheck.closingStockCheck.checkedAt)}`],
    ["Người tạo", costCheck.createdBy?.name ?? "-"],
    ["Ngày tạo", formatDateTime(costCheck.createdAt)],
    ["Dùng VAT", costCheck.useVat ? "Có — mọi số tiền đã cộng VAT" : "Không — giá chưa thuế"],
    ["Ghi chú", costCheck.note ?? "-"],
  ];
  infoRows.forEach((row) => infoSheet.addRow(row));
  infoSheet.getColumn(1).font = { bold: true };

  if (costCheck.financialSummary) {
    const s = costCheck.financialSummary;
    const summarySheet = workbook.addWorksheet("Doanh thu & Chi phí");
    const revenue = buildRevenueTable(s);
    summarySheet.columns = [{ width: 44 }, ...revenue.columns.map(() => ({ width: 16 }))];
    summarySheet.addRow(["", ...revenue.columns]).font = { bold: true };
    revenue.rows.forEach((row) => summarySheet.addRow([row.label, ...row.values]));
    if ((s.revenueInternal ?? 0) > 0) {
      // Chỉ có tổng (không tách theo nhóm) — để trống các cột nhóm, số nằm ở cột Tổng.
      summarySheet.addRow(["Trong đó bán nội bộ (order nội bộ)", ...revenue.columns.map((_, i) => (i === revenue.columns.length - 1 ? s.revenueInternal : null))]);
    }
    summarySheet.addRow([]);
    summarySheet.addRow(["Chỉ tiêu", "Giá trị", "% trên doanh thu"]).font = { bold: true };
    buildCostRatioRows(s).forEach((row) => {
      const excelRow = summarySheet.addRow([row.label, row.value, row.pct]);
      excelRow.getCell(3).numFmt = "0.0%";
    });
  }

  const soldSheet = workbook.addWorksheet("SL đã bán");
  soldSheet.columns = [
    { header: "Đồ thành phẩm/món", width: 32 },
    { header: "Đơn vị", width: 14 },
    { header: "SL đã bán", width: 14 },
  ];
  soldSheet.getRow(1).font = { bold: true };
  (costCheck.soldItems ?? []).forEach((it) =>
    soldSheet.addRow(sanitizeExcelRow([it.finishedGoodItem.name, it.finishedGoodItem.unit?.name ?? "-", Number(it.quantitySold)])),
  );

  const reportSheet = workbook.addWorksheet("Báo cáo Check Cost");
  reportSheet.columns = [
    { header: "Loại hàng hoá", width: 18 },
    { header: "Nhóm hàng hoá", width: 20 },
    { header: "Nguyên liệu", width: 28 },
    { header: "Đơn vị", width: 12 },
    { header: "Tồn đầu kỳ", width: 14 },
    { header: "Nhận trong kỳ", width: 14 },
    { header: "Đã huỷ", width: 12 },
    { header: "Xuất trong kỳ", width: 14 },
    { header: "Tồn cuối kỳ", width: 14 },
    { header: "Thực tế dùng", width: 14 },
    { header: "Theo công thức", width: 14 },
    { header: "Chênh lệch", width: 14 },
    { header: "% chênh lệch thực", width: 16 },
  ];
  reportSheet.getRow(1).font = { bold: true };
  (costCheck.report ?? []).forEach((row) => {
    const pct = varianceVsTheoreticalPct(row);
    const excelRow = reportSheet.addRow(
      sanitizeExcelRow([
        labels.productType(row.productType),
        row.productGroupName,
        row.name,
        row.unitLabel,
        row.openingQty,
        row.receivedQty,
        row.wastedQty,
        row.transferOutQty,
        row.closingQty,
        row.actualUsed,
        row.theoretical,
        row.variance,
        pct,
      ]),
    );
    // Ba vế dương;âm;không — để file xuất ra kèm dấu + giống hệt trên màn hình.
    if (pct !== null) excelRow.getCell(13).numFmt = "+0.0%;-0.0%;0.0%";
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `check-cost-${costCheck.code}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function CostCheckDetailClient({ id }: { id: string }) {
  const { data: costCheck, isLoading } = useCostCheck(id);
  const updateStatus = useUpdateCostCheckStatus(id);
  const deleteCostCheck = useDeleteCostCheck();
  const { data: currentUser } = useCurrentUser();
  const router = useRouter();
  // Bấm ô Nhận/Xuất/Đã huỷ xem phiếu gốc: chỉ quản trị viên (server chặn cùng luật).
  const canSeeSources = Boolean(currentUser?.isSystem);
  const [exporting, setExporting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  // Ô Nhận / Xuất / Đã huỷ vừa bấm — mở modal liệt kê phiếu gốc làm nên con số đó.
  const [sources, setSources] = useState<{ productId: string; productName: string; tab: CostCheckSourceTab } | null>(null);

  // Server đã trả rows theo đúng thứ tự loại → nhóm → tên, nên chỉ cần gộp tuần tự theo thứ tự
  // gặp (Map giữ nguyên insertion order), không sắp xếp lại ở client.
  const reportByTypeAndGroup = useMemo(() => {
    const byType = new Map<ProductType, Map<string, CostCheckReportRow[]>>();
    for (const row of costCheck?.report ?? []) {
      const groups = byType.get(row.productType) ?? new Map<string, CostCheckReportRow[]>();
      const list = groups.get(row.productGroupName) ?? [];
      list.push(row);
      groups.set(row.productGroupName, list);
      byType.set(row.productType, groups);
    }
    return [...byType.entries()].map(([type, groups]) => ({ type, groups: [...groups.entries()] }));
  }, [costCheck?.report]);

  if (isLoading || !costCheck) {
    return <p className="text-slate-400">Đang tải...</p>;
  }

  const revenueTable = costCheck.financialSummary ? buildRevenueTable(costCheck.financialSummary) : null;

  function handleToggleStatus() {
    if (!costCheck) return;
    const nextStatus = costCheck.status === "CANCELLED" ? "ACTIVE" : "CANCELLED";
    const confirmMessage =
      nextStatus === "CANCELLED"
        ? "Huỷ phiếu Check Cost này? Phiếu vẫn được giữ lại trong danh sách nhưng đánh dấu là đã huỷ."
        : "Bỏ huỷ phiếu Check Cost này?";
    if (!confirm(confirmMessage)) return;

    setStatusError(null);
    updateStatus.mutate(nextStatus, {
      onError: (err) => setStatusError(err instanceof ApiError ? err.message : "Đổi trạng thái phiếu thất bại"),
    });
  }

  function handleDelete() {
    if (!costCheck) return;
    // Xoá hẳn khác "Huỷ phiếu": không còn dòng lịch sử nào, nên nói rõ ở hộp xác nhận.
    if (!confirm(`Xoá hẳn phiếu ${costCheck.code}? Không khôi phục được. Muốn giữ lại lịch sử thì dùng "Huỷ phiếu".`)) return;
    setStatusError(null);
    deleteCostCheck.mutate(costCheck.id, {
      onSuccess: () => router.replace(rememberedListUrl("/cost-checks")),
      onError: (err) => setStatusError(err instanceof ApiError ? err.message : "Xoá phiếu thất bại"),
    });
  }

  async function handleExportExcel() {
    if (!costCheck) return;
    setExporting(true);
    try {
      await exportCostCheckToExcel(costCheck);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <BackToListLink href="/cost-checks" className="self-start text-sm text-indigo-600 hover:underline">
            ← Danh sách Check Cost
          </BackToListLink>
          <div className="mt-2 flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-800">Phiếu {costCheck.code}</h1>
            {costCheck.status === "CANCELLED" && <Badge tone="red">Đã huỷ</Badge>}
            {costCheck.useVat && <Badge tone="blue">Có VAT</Badge>}
          </div>
          <p className="text-sm text-slate-500">Quán: {costCheck.user?.name ?? "-"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={handleToggleStatus} disabled={updateStatus.isPending}>
            {costCheck.status === "CANCELLED" ? <RotateCcw size={16} /> : <Ban size={16} />}
            {updateStatus.isPending ? "Đang lưu..." : costCheck.status === "CANCELLED" ? "Bỏ huỷ" : "Huỷ phiếu"}
          </Button>
          <Button type="button" variant="secondary" onClick={handleExportExcel} disabled={exporting}>
            <FileSpreadsheet size={16} />
            {exporting ? "Đang xuất..." : "Xuất Excel"}
          </Button>
          {can(currentUser, "COST_CHECKS", "DELETE") && (
            <Button type="button" variant="danger" onClick={handleDelete} disabled={deleteCostCheck.isPending}>
              <Trash2 size={16} />
              {deleteCostCheck.isPending ? "Đang xoá..." : "Xoá"}
            </Button>
          )}
        </div>
      </div>

      {statusError && <p className="text-sm text-red-600">{statusError}</p>}

      <Card>
        <CardBody className="grid grid-cols-1 gap-4 text-sm md:grid-cols-4">
          <div>
            <div className="text-slate-400">Phiếu kiểm kê đầu kỳ</div>
            <div className="font-medium text-slate-800">
              {costCheck.openingStockCheck.code} — {formatDateTime(costCheck.openingStockCheck.checkedAt)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Phiếu kiểm kê cuối kỳ</div>
            <div className="font-medium text-slate-800">
              {costCheck.closingStockCheck.code} — {formatDateTime(costCheck.closingStockCheck.checkedAt)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Người tạo</div>
            <div className="font-medium text-slate-800">{costCheck.createdBy?.name ?? "-"}</div>
          </div>
          <div>
            <div className="text-slate-400">Dùng VAT</div>
            <div className="font-medium text-slate-800">
              {costCheck.useVat ? "Có — mọi số tiền đã cộng VAT" : "Không — giá chưa thuế"}
            </div>
          </div>
          {costCheck.note && (
            <div>
              <div className="text-slate-400">Ghi chú</div>
              <div className="font-medium text-slate-800">{costCheck.note}</div>
            </div>
          )}
        </CardBody>
      </Card>

      {costCheck.financialSummary && (
        <Card>
          <CardHeader>
            <CardTitle>Doanh thu & Chi phí</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-4">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="border border-slate-200 px-4 py-2 text-left"> </th>
                  {revenueTable?.columns.map((column) => (
                    <th key={column} className="border border-slate-200 px-4 py-2 text-right">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {revenueTable?.rows.map((row) => (
                  <tr key={row.label}>
                    <td className="border border-slate-200 px-4 py-2 font-medium text-slate-700">{row.label}</td>
                    {row.values.map((value, i) => (
                      <td key={revenueTable.columns[i]} className="border border-slate-200 px-4 py-2 text-right">
                        {formatCurrency(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {(costCheck.financialSummary.revenueInternal ?? 0) > 0 && (
              <p className="-mt-2 text-sm text-slate-500">
                Trong tổng doanh thu có{" "}
                <span className="font-medium text-slate-700">{formatCurrency(costCheck.financialSummary.revenueInternal ?? 0)}</span> bán
                cho quán khác qua order nội bộ, đã cộng vào cột theo loại hàng hoá của quán mua.
              </p>
            )}

            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="border border-slate-200 px-4 py-2 text-left">Chỉ tiêu</th>
                  <th className="border border-slate-200 px-4 py-2 text-right">Giá trị</th>
                  <th className="border border-slate-200 px-4 py-2 text-right">% trên doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {buildCostRatioRows(costCheck.financialSummary).map((row) => (
                  <tr key={row.label}>
                    <td className="border border-slate-200 px-4 py-2 font-medium text-slate-700">{row.label}</td>
                    <td className="border border-slate-200 px-4 py-2 text-right">{formatCurrency(row.value)}</td>
                    <td className="border border-slate-200 px-4 py-2 text-right">{formatPercent(row.pct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      {costCheck.posCoverage && costCheck.posCoverage.missingDays.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Lúc tạo phiếu, kỳ này thiếu dữ liệu doanh số POS {costCheck.posCoverage.missingDays.length}/
          {costCheck.posCoverage.expectedDays} ngày: {costCheck.posCoverage.missingDays.map(formatDateOnly).join(", ")}. Nếu
          quán <strong>có bán</strong> những ngày đó thì cột &quot;Theo công thức&quot; và doanh thu của phiếu này đang
          thiếu — phiếu đã chốt số nên muốn tính lại phải huỷ và tạo phiếu mới.
        </div>
      )}
      {costCheck.posCoverage && costCheck.posCoverage.skippedPreparedItems.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Đã bỏ qua {costCheck.posCoverage.skippedPreparedItems.length} món đồ pha sẵn có trong doanh số POS của kỳ:{" "}
          {costCheck.posCoverage.skippedPreparedItems.join(", ")}. Đồ pha sẵn được đếm ở phiếu kiểm kê quán nên không tính
          vào đây.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>SL đồ thành phẩm/món đã bán trong kỳ</CardTitle>
          <span className="text-xs text-slate-400">Lấy tự động từ doanh số POS của kỳ</span>
        </CardHeader>
        <CardBody className="max-h-[420px] overflow-auto p-0">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-4 py-2 text-left">Đồ thành phẩm/món</th>
                <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-4 py-2 text-left">Đơn vị</th>
                <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-4 py-2 text-right">SL đã bán</th>
              </tr>
            </thead>
            <tbody>
              {(costCheck.soldItems ?? []).map((it) => (
                <tr key={it.id}>
                  <td className="border border-slate-200 px-4 py-2">{it.finishedGoodItem.name}</td>
                  <td className="border border-slate-200 px-4 py-2">{it.finishedGoodItem.unit?.name ?? "-"}</td>
                  <td className="border border-slate-200 px-4 py-2 text-right">{formatNumber(it.quantitySold)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Báo cáo Check Cost</CardTitle>
        </CardHeader>
        {/* Đặt ngoài CardBody vì CardBody là vùng cuộn của bảng — để bên trong sẽ bị cuộn khuất. */}
        <div className="border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
          <span className="font-medium text-red-600">Đỏ</span> — dùng nhiều hơn định mức,{" "}
          <span className="font-medium text-emerald-600">xanh</span> — dùng ít hơn định mức,{" "}
          <span className="font-medium text-slate-600">xám</span> — đúng bằng định mức.
        </div>
        <CardBody className="max-h-[600px] overflow-auto p-0">
          <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="sticky left-0 top-0 z-20 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-left">
                  Nguyên liệu
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-left">Đơn vị</th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Tồn đầu kỳ
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Nhận trong kỳ
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">Đã huỷ</th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Xuất trong kỳ
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Tồn cuối kỳ
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Thực tế dùng
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Theo công thức
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  Chênh lệch
                </th>
                <th className="sticky top-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  % chênh lệch thực
                </th>
              </tr>
            </thead>
            <tbody>
              {reportByTypeAndGroup.map(({ type, groups }) => (
                <Fragment key={type}>
                  <tr className="bg-slate-100">
                    <td
                      colSpan={11}
                      className="sticky left-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-100 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-700"
                    >
                      {labels.productType(type)}
                    </td>
                  </tr>
                  {groups.map(([groupName, groupRows]) => (
                    <Fragment key={groupName}>
                      <tr className="bg-slate-50">
                        <td
                          colSpan={11}
                          className="sticky left-0 z-10 whitespace-nowrap border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-4 text-xs font-semibold uppercase text-slate-600"
                        >
                          {groupName}
                        </td>
                      </tr>
                      {groupRows.map((row) => {
                        const tone =
                          row.variance > 1e-6 ? "text-red-600" : row.variance < -1e-6 ? "text-emerald-600" : "text-slate-600";
                        const pct = varianceVsTheoreticalPct(row);
                        return (
                          <tr key={row.productId}>
                            <td className="sticky left-0 z-10 whitespace-nowrap border border-slate-200 bg-white px-4 py-2">
                              {row.name}
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2">{row.unitLabel}</td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              {formatNumber(row.openingQty)}
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              <SourceQtyButton
                                enabled={canSeeSources}
                                value={row.receivedQty}
                                onClick={() => setSources({ productId: row.productId, productName: row.name, tab: "received" })}
                              />
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              <SourceQtyButton
                                enabled={canSeeSources}
                                value={row.wastedQty}
                                onClick={() => setSources({ productId: row.productId, productName: row.name, tab: "wasted" })}
                              />
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              <SourceQtyButton
                                enabled={canSeeSources}
                                value={row.transferOutQty}
                                onClick={() => setSources({ productId: row.productId, productName: row.name, tab: "transferOut" })}
                              />
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              {formatNumber(row.closingQty)}
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              {formatNumber(row.actualUsed)}
                            </td>
                            <td className="whitespace-nowrap border border-slate-200 px-4 py-2 text-right">
                              {formatNumber(row.theoretical)}
                            </td>
                            <td className={`whitespace-nowrap border border-slate-200 px-4 py-2 text-right font-medium ${tone}`}>
                              {formatNumber(row.variance)}
                            </td>
                            <td className={`whitespace-nowrap border border-slate-200 px-4 py-2 text-right font-medium ${tone}`}>
                              {pct === null ? "-" : formatSignedPercent(pct)}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </Fragment>
              ))}
              {(costCheck.report ?? []).length === 0 && (
                <tr>
                  <td colSpan={11} className="border border-slate-200 px-4 py-6 text-center text-slate-400">
                    Không có dữ liệu nguyên liệu nào để đối soát.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {sources && (
        <CostCheckSourcesModal
          costCheckId={id}
          productId={sources.productId}
          productName={sources.productName}
          initialTab={sources.tab}
          onClose={() => setSources(null)}
        />
      )}
    </div>
  );
}
