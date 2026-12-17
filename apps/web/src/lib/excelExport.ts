import ExcelJS from "exceljs";

export interface ExcelColumn<T> {
  header: string;
  value: (row: T, index: number) => string | number;
  width?: number;
}

/** Excel/Sheets treats a cell starting with =, +, -, or @ as a formula — prefix it with a
 * literal quote so free-text values (hàng hoá name, ghi chú...) can never execute as one. */
export function sanitizeExcelCell<T extends string | number | null | undefined>(value: T): T | string {
  if (typeof value === "string" && /^[=+\-@]/.test(value)) return `'${value}`;
  return value;
}

export function sanitizeExcelRow(values: (string | number | null | undefined)[]): (string | number | null | undefined)[] {
  return values.map(sanitizeExcelCell);
}

const FONT_NAME = "Times New Roman";
const FONT_SIZE = 11;
const THIN = { style: "thin" as const };
const CELL_BORDER = { top: THIN, bottom: THIN, left: THIN, right: THIN };

/**
 * Định dạng chung của MỌI file Excel xuất ra: chữ Times New Roman, ô nào trong bảng cũng có viền.
 *
 * Một sheet có thể chứa nhiều bảng cách nhau bằng dòng trống (sheet "Doanh thu & Chi phí" của Check Cost), nên
 * viền kẻ theo từng KHỐI dòng liền nhau, rộng bằng cột xa nhất có dữ liệu của khối đó. Ô trống bên trong bảng
 * vẫn phải có viền — chỉ duyệt ô có giá trị là bảng bị thủng lỗ. Dòng trống ngăn giữa hai bảng để nguyên.
 */
export function formatWorkbook(workbook: ExcelJS.Workbook): void {
  for (const sheet of workbook.worksheets) {
    // Font ở mức cột: ô người dùng tự gõ thêm vào file mẫu cũng ra Times New Roman.
    for (let col = 1; col <= sheet.columnCount; col++) {
      const column = sheet.getColumn(col);
      column.style = { ...column.style, font: { size: FONT_SIZE, ...column.style?.font, name: FONT_NAME } };
    }

    let block: ExcelJS.Row[] = [];
    let blockWidth = 0;
    const flush = () => {
      for (const row of block) {
        for (let col = 1; col <= blockWidth; col++) {
          const cell = row.getCell(col);
          cell.font = { size: FONT_SIZE, ...cell.font, name: FONT_NAME };
          cell.border = CELL_BORDER;
        }
      }
      block = [];
      blockWidth = 0;
    };
    for (let r = 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      let width = 0;
      row.eachCell((cell, col) => {
        if (cell.value !== null && cell.value !== "") width = Math.max(width, col);
      });
      if (width === 0) {
        flush();
        continue;
      }
      block.push(row);
      blockWidth = Math.max(blockWidth, width);
    }
    flush();
  }
}

/**
 * Đường DUY NHẤT để tải một workbook về máy. Đừng tự gọi `writeBuffer` ở chỗ khác — file đó sẽ thiếu viền và
 * sai font so với các file còn lại.
 */
export async function downloadWorkbook(workbook: ExcelJS.Workbook, filename: string): Promise<void> {
  formatWorkbook(workbook);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function exportRowsToExcel<T>(sheetName: string, columns: ExcelColumn<T>[], rows: T[], filename: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = columns.map((c) => ({ header: c.header, width: c.width ?? 20 }));
  sheet.getRow(1).font = { bold: true };
  rows.forEach((row, index) => sheet.addRow(sanitizeExcelRow(columns.map((c) => c.value(row, index)))));

  await downloadWorkbook(workbook, filename);
}

export interface SheetSpec {
  name: string;
  header: string[];
  /** Độ rộng từng cột, thiếu thì dùng 20. */
  widths?: number[];
  rows: (string | number | null | undefined)[][];
  /** In đậm dòng cuối — cho hàng "Tổng". */
  boldLastRow?: boolean;
  /** Chỉ số cột (từ 0) chứa tiền: ô số được gắn định dạng có phân cách nghìn (xem `moneyFormat`). */
  moneyColumns?: number[];
}

/**
 * Định dạng ô tiền. Ký tự phân cách do LOCALE của Excel quyết định chứ không do file: máy vi-VN hiện
 * `1.234.567` (chấm = nghìn), máy en-US hiện `1,234,567` — file không ép được dấu nào. Số lẻ (giá lẻ
 * 162,5đ) mới có phần thập phân; dùng chung `#,##0.##` thì số chẵn bị dính dấu thập phân thừa ở cuối.
 */
export function moneyFormat(value: number): string {
  return Number.isInteger(value) ? "#,##0" : "#,##0.##";
}

/**
 * Ghi workbook NHIỀU sheet. `exportRowsToExcel` ở trên chỉ ghi được một sheet, mà file của phiếu nhập
 * kho và phiếu điều chuyển cần hai sheet nối nhau bằng "Mã phiếu tạm".
 *
 * Mọi ô đi qua `sanitizeExcelRow` — tên hàng hoá hay ghi chú bắt đầu bằng `-` hoặc `=` sẽ thành công
 * thức Excel nếu không chặn.
 */
export async function writeWorkbook(sheets: SheetSpec[], filename: string): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  for (const spec of sheets) {
    const sheet = workbook.addWorksheet(spec.name);
    sheet.columns = spec.header.map((header, index) => ({ header, width: spec.widths?.[index] ?? 20 }));
    sheet.getRow(1).font = { bold: true };
    for (const row of spec.rows) {
      const excelRow = sheet.addRow(sanitizeExcelRow(row));
      for (const col of spec.moneyColumns ?? []) {
        const value = row[col];
        if (typeof value === "number") excelRow.getCell(col + 1).numFmt = moneyFormat(value);
      }
    }
    if (spec.boldLastRow && spec.rows.length > 0) sheet.lastRow!.font = { bold: true };
  }

  await downloadWorkbook(workbook, filename);
}
