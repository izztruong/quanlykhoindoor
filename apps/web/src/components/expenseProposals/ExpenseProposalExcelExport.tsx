"use client";

import { Button } from "@/components/ui/Button";
import { type ExpenseProposalFilter, fetchAllExpenseProposalsWithSpentItems } from "@/hooks/useExpenseProposals";
import { ApiError } from "@/lib/api-client";
import { writeWorkbook } from "@/lib/excelExport";
import { SPENT_EXPORT_HEADER, SPENT_EXPORT_WIDTHS, spentExportRows } from "@/lib/expenseProposalExcel";
import { Download } from "lucide-react";
import { useState } from "react";

type ExportFilter = Omit<ExpenseProposalFilter, "page" | "pageSize">;

/**
 * Xuất Excel bảng chi THỰC TẾ của mọi phiếu khớp bộ lọc ĐÃ ÁP (đúng bảng đang thấy, không phải ô lọc đang
 * gõ dở). Chỉ phiếu Hoàn thành mới có bảng thực chi, nên bỏ trống trạng thái thì tự lọc "Hoàn thành".
 */
export function ExpenseProposalExcelExport({ filter }: { filter: ExportFilter }) {
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    if (filter.status && filter.status !== "SPENT") {
      alert('Chỉ phiếu "Hoàn thành" mới có bảng chi thực tế. Đổi bộ lọc trạng thái sang "Hoàn thành" hoặc "Tất cả" rồi xuất lại.');
      return;
    }

    setExporting(true);
    try {
      const proposals = await fetchAllExpenseProposalsWithSpentItems({ ...filter, status: "SPENT" });
      if (proposals.length === 0) {
        alert("Không có phiếu Hoàn thành nào khớp bộ lọc để xuất.");
        return;
      }

      const range = filter.from || filter.to ? `_${filter.from || "dau"}_${filter.to || "nay"}` : "";
      await writeWorkbook(
        [
          {
            name: "Chi thực tế",
            header: SPENT_EXPORT_HEADER,
            widths: SPENT_EXPORT_WIDTHS,
            rows: spentExportRows(proposals),
            boldLastRow: true,
          },
        ],
        `de-xuat-chi-thuc-te${range}.xlsx`,
      );
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Xuất Excel thất bại");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button type="button" variant="secondary" onClick={handleExport} disabled={exporting}>
      <Download size={16} />
      {exporting ? "Đang xuất..." : "Xuất Excel"}
    </Button>
  );
}
