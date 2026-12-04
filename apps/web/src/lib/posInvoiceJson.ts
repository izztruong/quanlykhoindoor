/**
 * Đọc file **hoá đơn JSON** do iPOS xuất (nút xuất dữ liệu hoá đơn — tên file dạng
 * `<số>_data_<số hoá đơn>.json`). Đây là nguồn doanh số CHÍNH, đáng tin hơn file nhật ký order:
 *
 * - Mỗi phần tử là một **hoá đơn ĐÃ CHỐT**, nên đơn huỷ, đơn còn mở, đơn bị gộp/tách sang đơn khác
 *   không có mặt — đúng thứ mà nhật ký order bắt mình tự trừ và trừ không hết. Đo trên Việt Trì
 *   T11/2026: cộng file này ra đúng 18.978 = báo cáo tổng hợp nhóm hàng của iPOS ở cả 59 mã món,
 *   còn nhật ký order lệch +45.
 * - Topping là **mảng riêng** (`sale_detail[].toppings`) với `quantity` là TỔNG (2 ly × 1 topping =
 *   2), không phải nhồi trong tên món như nhật ký — nên không cần `lib/posToppings.ts` ở đây.
 * - Mỗi dòng món mang **giờ gọi món riêng** (`hour`/`minute`), khác giờ thanh toán (`tran_date`) —
 *   dùng giờ gọi món để chia ca, cùng nghĩa với cột Giờ của nhật ký.
 *
 * Ánh xạ món vẫn theo **TÊN** (`item_name`) qua `PosItemMapping` như hai đường nhập kia, để dùng lại
 * toàn bộ ánh xạ đã khai. Hệ quả đã biết: hai mã món iPOS trùng tên (vd "Non ngàn" ở CF9 và BST7) gộp
 * về một món.
 *
 * Là format của bên thứ ba nên kiểm cấu trúc từng phần tử, thiếu trường thì báo lỗi đúng hoá đơn chứ
 * không đoán. File KHÔNG mang tên quán (chỉ có `store_uid`), nên quán vẫn do người dùng chọn.
 *
 * File này CỐ Ý không import gì để chạy được trực tiếp bằng `tsx` khi kiểm chứng.
 */

export interface PosInvoiceRow {
  /** YYYY-MM-DD theo giờ Việt Nam. */
  soldOn: string;
  hour: number;
  posName: string;
  quantity: number;
}

export interface PosInvoiceJsonResult {
  /** Đã gộp theo (ngày, giờ, tên món) — sẵn để gửi lên `POST /pos-sales/import`. */
  rows: PosInvoiceRow[];
  invoiceCount: number;
  /** Hoá đơn có cờ `deleted` — bỏ qua. */
  deletedInvoiceCount: number;
  lineCount: number;
  /** Tổng SL kể cả topping — so được với dòng "Tổng" của báo cáo nhóm hàng iPOS. */
  totalQuantity: number;
  firstDay: string | null;
  lastDay: string | null;
  /** Số cửa hàng khác nhau trong file. Khác 1 là file gộp nhiều quán — phải dừng lại. */
  storeCount: number;
  /** Lỗi cấu trúc. Khác rỗng thì KHÔNG được nhập. */
  errors: string[];
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ERRORS = 20;

/** Ngày theo giờ VN của một mốc epoch-ms. Render/trình duyệt ở múi nào cũng ra cùng kết quả. */
function vnDay(epochMs: number): string {
  return new Date(epochMs + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** "2026-11-30" → "2026-12-01". Tính trên mốc UTC nửa đêm nên không dính múi giờ của máy. */
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isClockPart(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

export function parsePosInvoiceJson(text: string): PosInvoiceJsonResult {
  const result: PosInvoiceJsonResult = {
    rows: [],
    invoiceCount: 0,
    deletedInvoiceCount: 0,
    lineCount: 0,
    totalQuantity: 0,
    firstDay: null,
    lastDay: null,
    storeCount: 0,
    errors: [],
  };
  const fail = (message: string) => {
    if (result.errors.length < MAX_ERRORS) result.errors.push(message);
  };

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    fail("Không đọc được file: nội dung không phải JSON hợp lệ.");
    return result;
  }
  if (!Array.isArray(data)) {
    fail("File không đúng định dạng hoá đơn iPOS: cần một danh sách hoá đơn.");
    return result;
  }
  if (data.length === 0) {
    fail("File không có hoá đơn nào.");
    return result;
  }

  const byCell = new Map<string, PosInvoiceRow>();
  const stores = new Set<string>();
  const days: string[] = [];

  data.forEach((invoice, index) => {
    const label = isRecord(invoice) && typeof invoice.tran_no === "string" && invoice.tran_no
      ? `hoá đơn ${invoice.tran_no}`
      : `phần tử thứ ${index + 1}`;
    if (!isRecord(invoice)) return fail(`${label}: không phải một hoá đơn.`);
    if (invoice.deleted === true) {
      result.deletedInvoiceCount += 1;
      return;
    }
    const startMs = invoice.start_date;
    const startHour = invoice.start_hour;
    const startMinute = invoice.start_minute;
    if (typeof startMs !== "number" || !Number.isFinite(startMs) || !isClockPart(startHour, 23) || !isClockPart(startMinute, 59)) {
      return fail(`${label}: thiếu giờ mở đơn (start_date/start_hour/start_minute).`);
    }
    if (!Array.isArray(invoice.sale_detail)) return fail(`${label}: thiếu danh sách món (sale_detail).`);
    if (typeof invoice.store_uid === "string") stores.add(invoice.store_uid);

    result.invoiceCount += 1;
    const startDay = vnDay(startMs);
    const startOfDayMinutes = startHour * 60 + startMinute;

    for (const line of invoice.sale_detail as unknown[]) {
      if (!isRecord(line)) {
        fail(`${label}: có dòng món không đọc được.`);
        continue;
      }
      if (line.deleted === true) continue;
      const name = typeof line.item_name === "string" ? line.item_name.trim() : "";
      const quantity = line.quantity;
      if (!name || typeof quantity !== "number" || !Number.isFinite(quantity) || !isClockPart(line.hour, 23) || !isClockPart(line.minute, 59)) {
        fail(`${label}: dòng món thiếu tên, số lượng hoặc giờ gọi món.`);
        continue;
      }

      // Dòng chỉ có giờ, không có ngày: lấy ngày mở đơn, và nếu giờ gọi món SỚM hơn giờ mở đơn thì món
      // được gọi sau nửa đêm của đơn mở từ hôm trước.
      const soldOn = line.hour * 60 + line.minute < startOfDayMinutes ? nextDay(startDay) : startDay;
      const add = (posName: string, qty: number) => {
        const key = `${soldOn}|${line.hour}|${posName}`;
        const cell = byCell.get(key);
        if (cell) cell.quantity += qty;
        else byCell.set(key, { soldOn, hour: line.hour as number, posName, quantity: qty });
        result.totalQuantity += qty;
      };

      result.lineCount += 1;
      add(name, quantity);
      days.push(soldOn);

      if (line.toppings !== undefined && line.toppings !== null && !Array.isArray(line.toppings)) {
        fail(`${label}: danh sách topping của "${name}" không đọc được.`);
        continue;
      }
      for (const topping of (line.toppings as unknown[] | undefined) ?? []) {
        const toppingName = isRecord(topping) && typeof topping.item_name === "string" ? topping.item_name.trim() : "";
        const toppingQty = isRecord(topping) ? topping.quantity : undefined;
        if (!toppingName || typeof toppingQty !== "number" || !Number.isFinite(toppingQty)) {
          fail(`${label}: topping của "${name}" thiếu tên hoặc số lượng.`);
          continue;
        }
        // Topping tính theo GIỜ của món nó đi kèm — nó không có giờ riêng.
        add(toppingName, toppingQty);
      }
    }
  });

  result.storeCount = stores.size;
  if (stores.size > 1) {
    fail(`File chứa hoá đơn của ${stores.size} cửa hàng khác nhau — mỗi lần chỉ nhập file của một quán.`);
  }

  // Server chỉ nhận ô có SL dương. Ô ≤ 0 chỉ xuất hiện khi iPOS ghi dòng trả hàng âm vượt số bán —
  // báo ra chứ không lặng lẽ bỏ.
  const nonPositive = [...byCell.values()].filter((c) => c.quantity <= 0);
  for (const cell of nonPositive.slice(0, 5)) {
    fail(`"${cell.posName}" ngày ${cell.soldOn} ${String(cell.hour).padStart(2, "0")}h có tổng SL ${cell.quantity} — không nhập được ô không dương.`);
  }

  days.sort();
  result.firstDay = days[0] ?? null;
  result.lastDay = days.at(-1) ?? null;
  result.rows = [...byCell.values()].sort(
    (a, b) => a.soldOn.localeCompare(b.soldOn) || a.hour - b.hour || a.posName.localeCompare(b.posName),
  );
  return result;
}
