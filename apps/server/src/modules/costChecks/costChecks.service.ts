import { prisma } from "../../config/db";
import type { Prisma, ProductType } from "../../generated/prisma/client";
import type { AuthUser } from "../../middleware/auth";
import { generateCode } from "../../utils/codeGenerator";
import {
  stockImportItemsWhere,
  transferInFinishedItemsWhere,
  transferInItemsWhere,
  transferOutFinishedItemsWhere,
  transferOutItemsWhere,
  wasteFinishedItemsWhere,
  wasteItemsWhere,
} from "../../utils/costCheckSources";
import { HttpError } from "../../utils/httpError";
import { PriceHistory } from "../../utils/priceHistory";
import { costPerRecipeUnit } from "../../utils/vat";
import { RecipeHistory } from "../../utils/recipeVersions";
import { parseDateOnly, shiftDateKey, toDateKey, vnDateKeyOf, vnDayStartMs, vnHourCellMs } from "../../utils/vnTime";
import type { z } from "zod";
import type { costCheckCreateSchema } from "./costChecks.schemas";

type CostCheckCreateInput = z.infer<typeof costCheckCreateSchema>;

/** Một ô doanh số POS đã được xác định là thuộc kỳ của phiếu. */
export interface PosCell {
  soldOn: Date;
  hour: number;
  finishedGoodItemId: string;
  quantity: number;
}

/**
 * Mức phủ dữ liệu POS của kỳ — đóng dấu vào `reportSnapshot` để cảnh báo còn lại vĩnh viễn trên phiếu
 * chứ không nhảy một lần lúc tạo rồi mất.
 */
export interface PosCoverage {
  /** Số ngày lịch VN của kỳ, tính cả hai đầu. */
  expectedDays: number;
  daysWithData: number;
  /** Ngày không có ô doanh số nào — có thể là quán nghỉ, có thể là chưa ai nhập. Chỉ người dùng biết. */
  missingDays: string[];
  /** Tên món `THANH_PHAM` bị bỏ khỏi phép tính (đồ pha sẵn không có doanh thu, đã đếm ở phiếu kiểm kê). */
  skippedPreparedItems: string[];
}

export interface PosPeriodSales {
  cells: PosCell[];
  /** Tổng SL đã bán theo món, dùng ghi `CostCheckSoldItem` (bảng hiển thị). */
  byItem: Map<string, number>;
  coverage: PosCoverage;
}

/**
 * Doanh số POS thuộc kỳ `[opening.checkedAt, closing.checkedAt)` của một quán.
 *
 * **Chỗ DUY NHẤT cắt kỳ.** `createCostCheck`, `computeCostCheckReport` và route xem trước đều đi qua
 * đây — hai bản cắt kỳ lệch nhau sẽ làm phiếu hiện một số mà báo cáo chốt một số khác.
 *
 * Biên **trái đóng, phải mở**: phiếu kiểm cuối kỳ N chính là phiếu kiểm đầu kỳ N+1, đóng cả hai đầu
 * thì một ô giờ trùng khít `checkedAt` bị tính vào CẢ HAI phiếu.
 *
 * **Sai số đã biết, đừng tưởng là chính xác tới phút:** doanh số gom theo giờ nên mốc kỳ bị làm tròn
 * về ô giờ theo quy ước giữa-ô (`vnHourCellMs` → h:30), tối đa lệch một ô giờ mỗi đầu kỳ. Kiểm đầu kỳ
 * 08:20 thì ô giờ 8 (mốc 08:30) vào kỳ, kéo theo cả phần bán 08:00–08:20 trước lúc đếm tồn. Thực tế
 * quán đếm kho trước giờ mở hoặc sau giờ đóng nên ô biên thường rỗng.
 */
export async function loadPosSalesForPeriod(
  userId: string,
  opening: { checkedAt: Date },
  closing: { checkedAt: Date },
): Promise<PosPeriodSales> {
  const fromMs = opening.checkedAt.getTime();
  const toMs = closing.checkedAt.getTime();
  const fromDayKey = vnDateKeyOf(opening.checkedAt);
  const toDayKey = vnDateKeyOf(closing.checkedAt);

  // Lấy RỘNG ±1 ngày lịch rồi lọc lại trong JS (cùng mẫu với GET /pos-sales/by-shift): một ngày lịch
  // VN trải trên hai ngày UTC, truy vấn đúng biên sẽ thiếu ô đầu/cuối mà KHÔNG báo gì.
  const rows = await prisma.posSaleHour.findMany({
    where: {
      userId,
      soldOn: { gte: parseDateOnly(shiftDateKey(fromDayKey, -1)), lte: parseDateOnly(shiftDateKey(toDayKey, 1)) },
    },
    select: {
      soldOn: true,
      hour: true,
      quantity: true,
      finishedGoodItemId: true,
      finishedGoodItem: { select: { name: true, category: true } },
    },
  });

  const cells: PosCell[] = [];
  const skipped = new Set<string>();
  for (const row of rows) {
    const at = vnHourCellMs(row.soldOn, row.hour);
    if (at < fromMs || at >= toMs) continue;

    // Đồ pha sẵn không bao giờ là "món đã bán": nó được đếm ở phiếu kiểm kê quán và đã nằm trong tồn
    // đầu/cuối kỳ, nên tính thêm vào đây là tính hai lần — cộng doanh thu ảo. Đường nhập Excel từng
    // thiếu chốt chặn này nên dữ liệu thật đã có ô như vậy; lọc ở đây để phiếu không bị sai.
    if (row.finishedGoodItem.category === "THANH_PHAM") {
      skipped.add(row.finishedGoodItem.name);
      continue;
    }
    cells.push({
      soldOn: row.soldOn,
      hour: row.hour,
      finishedGoodItemId: row.finishedGoodItemId,
      quantity: Number(row.quantity),
    });
  }

  const byItem = new Map<string, number>();
  const daysWithData = new Set<string>();
  for (const cell of cells) {
    byItem.set(cell.finishedGoodItemId, (byItem.get(cell.finishedGoodItemId) ?? 0) + cell.quantity);
    daysWithData.add(toDateKey(cell.soldOn));
  }

  const expectedDayKeys: string[] = [];
  for (let key = fromDayKey; key <= toDayKey; key = shiftDateKey(key, 1)) expectedDayKeys.push(key);

  return {
    cells,
    byItem,
    coverage: {
      expectedDays: expectedDayKeys.length,
      daysWithData: daysWithData.size,
      missingDays: expectedDayKeys.filter((key) => !daysWithData.has(key)),
      skippedPreparedItems: [...skipped].sort((a, b) => a.localeCompare(b)),
    },
  };
}

/**
 * Một dòng ORDER NỘI BỘ quán này đã BÁN cho quán khác (đơn COMPLETED). Check Cost của bên bán cộng nó vào
 * định mức (quy về NVL qua công thức của đồ thành phẩm) và vào doanh thu — CỘNG THÊM vào POS, không thay.
 */
export interface InternalSaleCell {
  finishedGoodItemId: string;
  /** Loại hàng hoá bên mua nhận — quyết định nhóm doanh thu (Trà / ĐAV / Bánh), xem `internalRevenueGroup`. */
  productType: ProductType;
  /** VAT danh mục của hàng hoá bên mua — chỉ dùng khi phiếu bật `useVat`, cùng luật với giá vốn bên mua. */
  vatPercent: number | null;
  quantity: number;
  /** SL nhận × giá nội bộ đã chốt lúc bên bán xác nhận (chưa VAT). */
  amount: number;
  receivedAt: Date;
}

/**
 * Order nội bộ quán `sellerUserId` đã bán trong kỳ. Biên kỳ `receivedAt` **gte/lte**, ĐÚNG như
 * `stockImportItemsWhere` — mốc này cũng là `transactionAt` của phiếu nhập tự sinh bên mua, nên cùng một
 * đơn luôn rơi vào cùng kỳ ở cả hai quán. Đổi biên ở một bên là phải đổi bên kia.
 *
 * `costChecks` đọc thẳng bảng của module `internalOrders` như đã đọc StockCheck, MaterialWasteItem… —
 * không gọi service của module đó.
 */
export async function loadInternalSalesForPeriod(
  sellerUserId: string,
  opening: { checkedAt: Date },
  closing: { checkedAt: Date },
): Promise<InternalSaleCell[]> {
  const rows = await prisma.internalOrderItem.findMany({
    where: {
      receivedQty: { gt: 0 },
      internalOrder: {
        status: "COMPLETED",
        sellerUserId,
        receivedAt: { gte: opening.checkedAt, lte: closing.checkedAt },
      },
    },
    select: {
      finishedGoodItemId: true,
      receivedQty: true,
      unitPrice: true,
      product: { select: { type: true, vatPercent: true } },
      internalOrder: { select: { receivedAt: true } },
    },
  });
  return rows.map((row) => {
    const quantity = Number(row.receivedQty ?? 0);
    return {
      finishedGoodItemId: row.finishedGoodItemId,
      productType: row.product.type,
      vatPercent: row.product.vatPercent != null ? Number(row.product.vatPercent) : null,
      quantity,
      amount: quantity * Number(row.unitPrice ?? 0),
      // Đơn COMPLETED luôn có receivedAt (bước nhận ghi nó) — bộ lọc ở trên cũng đã đòi nó nằm trong kỳ.
      receivedAt: row.internalOrder.receivedAt as Date,
    };
  });
}

/**
 * Nhóm doanh thu của một dòng bán nội bộ, theo LOẠI hàng hoá bên mua — cùng phép chia với chi phí trong
 * `computeCostCheckReport` (NVL + cốc → Trà, Đồ ăn vặt → ĐAV, Bánh → Bánh), để doanh thu bên bán và chi phí
 * bên mua rơi vào CÙNG một nhóm. Loại khác không khai cặp được (chặn ở `internalOrders`) nên trả null.
 */
function internalRevenueGroup(type: ProductType): "TRA" | "DAV" | "BANH" | null {
  if (type === "NVL" || type === "COC_TAKE") return "TRA";
  if (type === "DO_AN_VAT") return "DAV";
  if (type === "BANH") return "BANH";
  return null;
}

export const costCheckListInclude = {
  user: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  openingStockCheck: { select: { id: true, code: true, checkedAt: true } },
  closingStockCheck: { select: { id: true, code: true, checkedAt: true } },
};

export const costCheckDetailInclude = {
  ...costCheckListInclude,
  soldItems: { include: { finishedGoodItem: { include: { unit: true } } } },
};

export async function createCostCheck(data: CostCheckCreateInput, actingUser?: AuthUser) {
  const [opening, closing] = await Promise.all([
    prisma.stockCheck.findUnique({ where: { id: data.openingStockCheckId } }),
    prisma.stockCheck.findUnique({ where: { id: data.closingStockCheckId } }),
  ]);
  if (!opening || !closing) throw new HttpError(404, "Không tìm thấy phiếu kiểm kê đầu/cuối kỳ");
  if (opening.createdById !== data.userId || closing.createdById !== data.userId) {
    throw new HttpError(400, "Phiếu kiểm kê đầu/cuối kỳ phải cùng thuộc quán được chọn");
  }
  if (opening.checkedAt >= closing.checkedAt) {
    throw new HttpError(400, "Phiếu kiểm kê đầu kỳ phải có thời gian trước phiếu cuối kỳ");
  }

  // Không có kho thì cột "Nhận trong kỳ" sẽ bằng 0 VĨNH VIỄN mà không có dấu hiệu gì — phiếu vẫn tạo
  // được, vẫn chốt snapshot, chỉ là mọi nguyên liệu trông như chưa từng nhập về. Chặn ở đây thay vì
  // để người dùng tự phát hiện qua con số sai. (Dữ liệu thật đã có một phiếu Check Cost mang userId
  // của tài khoản admin, tức tài khoản không bao giờ có kho quán.)
  const shopWarehouse = await prisma.warehouse.findUnique({
    where: { shopUserId: data.userId },
    select: { id: true },
  });
  if (!shopWarehouse) {
    const shop = await prisma.user.findUnique({ where: { id: data.userId }, select: { name: true } });
    throw new HttpError(
      409,
      `Quán ${shop?.name ?? ""} chưa có kho riêng nên không tính được hàng nhập trong kỳ. ` +
        `Vào Danh mục › Kho hàng, tạo kho và chọn quán này ở ô "Quán", rồi tạo lại phiếu.`,
    );
  }

  // Đọc POS MỘT LẦN rồi dùng cho cả bảng CostCheckSoldItem lẫn báo cáo. Nếu mỗi bên tự đọc, một lượt
  // nhập doanh số chen vào giữa sẽ làm bảng chốt lệch với báo cáo chốt — và cả hai đều vĩnh viễn.
  const sales = await loadPosSalesForPeriod(data.userId, opening, closing);
  // Order nội bộ cũng đọc MỘT LẦN, cùng lý do. Quán chỉ bán nội bộ mà không có POS trong kỳ vẫn lập được
  // phiếu — chặn 409 chỉ khi CẢ HAI trục bán ra đều rỗng.
  const internalSales = await loadInternalSalesForPeriod(data.userId, opening, closing);
  if (sales.cells.length === 0 && internalSales.length === 0) {
    const shop = await prisma.user.findUnique({ where: { id: data.userId }, select: { name: true } });
    throw new HttpError(
      409,
      `Quán ${shop?.name ?? ""} chưa có dữ liệu doanh số POS nào trong kỳ ${formatVnDateTime(opening.checkedAt)} – ${formatVnDateTime(closing.checkedAt)}. ` +
        `Vào Quản trị › Doanh số POS để nhập (file POS hoặc gõ tay theo ca), rồi tạo lại phiếu. ` +
        `Nếu đã nhập mà vẫn báo thiếu: kiểm tra Quản trị › Ánh xạ món POS — còn một tên chưa ánh xạ thì cả file không ghi dòng nào.`,
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const costCheck = await tx.costCheck.create({
      data: {
        code: generateCode("CC"),
        userId: data.userId,
        openingStockCheckId: data.openingStockCheckId,
        closingStockCheckId: data.closingStockCheckId,
        note: data.note,
        discountTra: data.discountTra,
        discountDav: data.discountDav,
        discountBanh: data.discountBanh,
        // Phải ghi TRƯỚC khi gọi computeCostCheckReport bên dưới: hàm đó đọc lại phiếu từ DB để
        // biết tính theo chế độ nào, chứ không nhận cờ qua tham số.
        useVat: data.useVat,
        createdById: actingUser?.id,
      },
    });

    await tx.costCheckSoldItem.createMany({
      data: [...sales.byItem].map(([finishedGoodItemId, quantitySold]) => ({
        costCheckId: costCheck.id,
        finishedGoodItemId,
        quantitySold,
      })),
    });

    return tx.costCheck.findUniqueOrThrow({ where: { id: costCheck.id }, include: costCheckDetailInclude });
  });

  // Chốt cứng báo cáo ngay lúc tạo phiếu — phải chạy sau khi transaction ở trên đã
  // commit (computeCostCheckReport đọc lại qua prisma thường, không thấy được dữ
  // liệu chưa commit trong tx). Sửa giá vốn/giá bán/công thức sau này sẽ không làm
  // đổi số liệu của phiếu đã tạo.
  const { rows, summary } = await computeCostCheckReport(created.id, sales, internalSales);
  const { reportSnapshot: _reportSnapshot, ...withSnapshot } = await prisma.costCheck.update({
    where: { id: created.id },
    data: {
      // `useVat` vào CẢ cột lẫn snapshot: cột để truy vấn/hiển thị, trong snapshot để khối JSON tự
      // giải thích được chính nó (tool MCP đọc thẳng snapshot, không join sang cột).
      reportSnapshot: { rows, summary, posCoverage: sales.coverage, useVat: created.useVat } as unknown as Prisma.InputJsonValue,
    },
    include: costCheckDetailInclude,
  });

  return { ...withSnapshot, report: rows, financialSummary: summary, posCoverage: sales.coverage };
}

/**
 * Một dòng bánh bán ra, giữ lại người mua để trang chi tiết tách được theo quán.
 * `shopUserId = null` nghĩa là BÁN NGOÀI.
 */
export interface BakerySaleCell {
  shopUserId: string | null;
  soldOn: Date;
  finishedGoodItemId: string;
  quantity: number;
}

export interface BakeryPeriodSales extends PosPeriodSales {
  bakeryCells: BakerySaleCell[];
}

/**
 * Trục "bán ra" của TIỆM BÁNH, đóng gói đúng hình dạng `PosPeriodSales` để `computeCostCheckReport`
 * dùng lại y nguyên — phần tính `theoretical` chỉ đọc `soldOn`/`quantity`/`finishedGoodItemId`, không
 * đọc `hour`, nên `hour` ở đây là giá trị bù (12) và không mang nghĩa gì.
 *
 * Biên kỳ so theo NGÀY, không theo mốc giờ như POS: tiệm bánh giao theo ngày nên `BakerySale` không
 * có trục giờ, và cắt theo giờ sẽ làm rơi cả ngày đầu hoặc ngày cuối kỳ.
 *
 * `costChecks` đọc thẳng bảng của module khác là chuyện đã có (StockCheck, MaterialWasteItem,
 * MaterialTransferItem, StockImportItem, FinishedGoodRecipeItem) — thêm `BakerySale` vào danh sách đó.
 */
export async function loadBakerySalesForPeriod(
  bakeryUserId: string,
  opening: { checkedAt: Date },
  closing: { checkedAt: Date },
): Promise<BakeryPeriodSales> {
  const fromDayKey = vnDateKeyOf(opening.checkedAt);
  const toDayKey = vnDateKeyOf(closing.checkedAt);

  const rows = await prisma.bakerySale.findMany({
    where: {
      bakeryUserId,
      soldOn: { gte: parseDateOnly(fromDayKey), lte: parseDateOnly(toDayKey) },
    },
    select: { shopUserId: true, soldOn: true, finishedGoodItemId: true, quantity: true },
  });

  const bakeryCells: BakerySaleCell[] = rows.map((row) => ({
    shopUserId: row.shopUserId,
    soldOn: row.soldOn,
    finishedGoodItemId: row.finishedGoodItemId,
    quantity: Number(row.quantity),
  }));

  const cells: PosCell[] = bakeryCells.map((cell) => ({
    soldOn: cell.soldOn,
    hour: 12,
    finishedGoodItemId: cell.finishedGoodItemId,
    quantity: cell.quantity,
  }));

  const byItem = new Map<string, number>();
  const daysWithData = new Set<string>();
  for (const cell of cells) {
    byItem.set(cell.finishedGoodItemId, (byItem.get(cell.finishedGoodItemId) ?? 0) + cell.quantity);
    daysWithData.add(toDateKey(cell.soldOn));
  }

  const expectedDayKeys: string[] = [];
  for (let key = fromDayKey; key <= toDayKey; key = shiftDateKey(key, 1)) expectedDayKeys.push(key);

  return {
    cells,
    bakeryCells,
    byItem,
    coverage: {
      expectedDays: expectedDayKeys.length,
      daysWithData: daysWithData.size,
      missingDays: expectedDayKeys.filter((key) => !daysWithData.has(key)),
      // Tiệm bánh không có khái niệm "đồ pha sẵn bị bỏ": mọi bánh bán ra đều tính.
      skippedPreparedItems: [],
    },
  };
}

/** "dd/MM/yyyy HH:mm" theo giờ VN — chỉ dùng cho thông báo lỗi gửi người dùng. */
function formatVnDateTime(instant: Date): string {
  const shifted = new Date(instant.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(shifted.getUTCDate())}/${pad(shifted.getUTCMonth() + 1)}/${shifted.getUTCFullYear()} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}

/** Thứ tự hiển thị Loại hàng hoá, khớp enum ProductType trong schema và productTypeLabel bên web. */
export const PRODUCT_TYPE_ORDER: ProductType[] = ["NVL", "NVL_TIEU_HAO", "COC_TAKE", "BANH", "DO_AN_VAT", "DUNG_CU", "KHAC"];

/** Loại lạ (dữ liệu cũ, hàng hoá đã xoá) xếp xuống cuối thay vì lên đầu. */
export function productTypeRank(type: ProductType | null | undefined): number {
  const index = PRODUCT_TYPE_ORDER.indexOf(type as ProductType);
  return index === -1 ? PRODUCT_TYPE_ORDER.length : index;
}

/**
 * Loại → nhóm hàng hoá → tên. Dùng chung cho lúc tính mới và lúc bổ sung loại cho snapshot cũ.
 * Đọc phòng thủ: snapshot cũ là JSON không kiểu, có phiếu chốt từ trước khi MaterialRow có
 * productGroupName nên trường này có thể thiếu.
 */
export function compareMaterialRows(
  a: Partial<Pick<MaterialRow, "productType" | "productGroupName" | "name">>,
  b: Partial<Pick<MaterialRow, "productType" | "productGroupName" | "name">>,
): number {
  return (
    productTypeRank(a.productType) - productTypeRank(b.productType) ||
    (a.productGroupName ?? "").localeCompare(b.productGroupName ?? "") ||
    (a.name ?? "").localeCompare(b.name ?? "")
  );
}

export interface MaterialRow {
  productId: string;
  code: string;
  name: string;
  productType: ProductType;
  productGroupName: string;
  unitLabel: string;
  openingQty: number;
  // Đã gộp cả "nhập kho" (StockImport của kho quán) lẫn "nhận điều chuyển" (MaterialTransfer đến) —
  // 2 nguồn này cùng ý nghĩa "hàng về trong kỳ" nên hiển thị chung 1 cột.
  receivedQty: number;
  transferOutQty: number;
  wastedQty: number;
  closingQty: number;
  actualUsed: number;
  theoretical: number;
  variance: number;
}

/**
 * Khối tổng hợp tài chính chốt vào `reportSnapshot.summary`. Ba nhóm doanh thu Trà / ĐAV / Bánh theo
 * nhóm của MÓN; chi phí ĐAV = hàng loại DO_AN_VAT, chi phí bánh = hàng loại BANH.
 * Phiếu chốt trước khi tách ĐAV/Bánh KHÔNG có các trường `*Banh` và `*Dav` của nó mang nghĩa gộp —
 * xem chú thích MỐC ĐỔI NGHĨA trong `computeCostCheckReport`.
 */
export interface FinancialSummary {
  revenueTra: number;
  revenueDav: number;
  revenueBanh: number;
  revenueTotal: number;
  discountTra: number;
  discountDav: number;
  discountBanh: number;
  discountTotal: number;
  netRevenueTra: number;
  netRevenueDav: number;
  netRevenueBanh: number;
  netRevenueTotal: number;
  expectedNvlTra: number;
  expectedNvlTraPct: number;
  expectedDav: number;
  expectedDavPct: number;
  expectedBanh: number;
  expectedBanhPct: number;
  actualNvlTra: number;
  actualNvlTraPct: number;
  actualDav: number;
  actualDavPct: number;
  actualBanh: number;
  actualBanhPct: number;
  cupsStraws: number;
  cupsStrawsPct: number;
  actualCostTraValue: number;
  actualCostTraPct: number;
  actualCostTotalValue: number;
  actualCostTotalPct: number;
  wasteNvlValue: number;
  wasteNvlPct: number;
  /**
   * Phần doanh thu (đã nằm trong `revenueTra/Dav/Banh`) đến từ ORDER NỘI BỘ bán cho quán khác — chỉ để
   * hiển thị dòng "trong đó bán nội bộ". Phiếu chốt trước khi có order nội bộ không có trường này.
   */
  revenueInternal?: number;
}

/** wholeQuantity (theo đơn vị chính) quy đổi sang recipeUnitName qua factor, cộng với looseQuantity (đã luôn tính bằng recipeUnitName). */
function toRecipeUnit(factor: number, wholeQuantity: unknown, looseQuantity: unknown): number {
  return Number(wholeQuantity ?? 0) * factor + Number(looseQuantity ?? 0);
}

function safeDiv(a: number, b: number): number {
  return b > 0 ? a / b : 0;
}

/**
 * Tính báo cáo Check Cost: với mỗi nguyên liệu, so sánh lượng thực tế đã dùng
 * (tồn đầu kỳ + nhập kho trong kỳ + nhận điều chuyển đến − huỷ − điều chuyển đi −
 * tồn cuối kỳ, trong đó tồn đầu/cuối kỳ đã cộng cả phần "đang nằm" ở đồ thành
 * phẩm/món tồn kho, quy đổi qua công thức) với lượng đáng lẽ phải dùng theo
 * công thức (từ SL đồ thành phẩm/món đã bán).
 *
 * "Nhập kho trong kỳ" đọc từ `StockImport` của kho có `shopUserId` = quán của phiếu — KHÔNG phải SL
 * nhận trên đơn hàng như trước. Đơn hàng giờ chỉ là đề xuất; hàng mua ngoài không qua đơn cũng vào.
 *
 * Công thức và giá bán được tra theo PHIÊN BẢN CÓ HIỆU LỰC tại từng mốc, không phải bản hiện hành:
 * quán đổi công thức giữa kỳ thì phần trước và phần sau mốc đổi phải tính bằng hai định mức khác nhau.
 * Mỗi con số có mốc riêng — tồn đầu kỳ theo `opening.checkedAt`, tồn cuối kỳ theo `closing.checkedAt`,
 * hàng huỷ theo `wasteAt` của từng phiếu, định mức theo NGÀY BÁN của từng ô giờ POS.
 *
 * `sales` truyền vào từ `createCostCheck` để bảng `CostCheckSoldItem` và báo cáo cùng đọc một lượt POS;
 * không truyền thì tự nạp (đường tính lại phiếu cũ chưa có snapshot).
 */
export async function computeCostCheckReport(
  costCheckId: string,
  sales?: PosPeriodSales,
  internalSalesInput?: InternalSaleCell[],
): Promise<{ rows: MaterialRow[]; summary: FinancialSummary }> {
  const costCheck = await prisma.costCheck.findUnique({
    where: { id: costCheckId },
    include: {
      soldItems: { include: { finishedGoodItem: true } },
      openingStockCheck: { include: { items: true, finishedItems: true } },
      closingStockCheck: { include: { items: true, finishedItems: true } },
      // Chỉ để biết phiếu này là của quán hay của tiệm bánh — xem chỗ nạp `posSales` bên dưới.
      user: { select: { role: { select: { isBakery: true } } } },
    },
  });
  if (!costCheck) throw new HttpError(404, "Không tìm thấy phiếu Check Cost");

  const { openingStockCheck: opening, closingStockCheck: closing } = costCheck;

  // Bộ lọc của cả 5 nguồn nằm ở `utils/costCheckSources` — module `costCheckSources` (bấm vào ô số để
  // xem phiếu gốc) dùng đúng các hàm đó, nên danh sách phiếu hiện ra không thể lệch với số chốt ở đây.
  const period = { shopUserId: costCheck.userId, from: opening.checkedAt, to: closing.checkedAt };

  const receivedGroups = await prisma.stockImportItem.groupBy({
    by: ["productId"],
    where: stockImportItemsWhere(period),
    _sum: { quantity: true },
  });

  const wasteItems = await prisma.materialWasteItem.findMany({ where: wasteItemsWhere(period) });

  const wasteFinishedItems = await prisma.materialWasteFinishedItem.findMany({
    where: wasteFinishedItemsWhere(period),
    // Phải LẤY RA wasteAt, không chỉ lọc theo nó: đồ pha sẵn bị huỷ được quy về nguyên liệu bằng công
    // thức CÓ HIỆU LỰC LÚC HUỶ, nên cần mốc của từng phiếu.
    include: { materialWaste: { select: { wasteAt: true } } },
  });

  const transferInItems = await prisma.materialTransferItem.findMany({ where: transferInItemsWhere(period) });

  const transferOutItems = await prisma.materialTransferItem.findMany({ where: transferOutItemsWhere(period) });

  // Đồ thành phẩm điều chuyển: quy về nguyên liệu như món huỷ, bằng công thức có hiệu lực LÚC CHUYỂN —
  // nên phải lấy ra `transferAt`, không chỉ lọc theo nó.
  const transferInFinishedItems = await prisma.materialTransferFinishedItem.findMany({
    where: transferInFinishedItemsWhere(period),
    include: { materialTransfer: { select: { transferAt: true } } },
  });

  const transferOutFinishedItems = await prisma.materialTransferFinishedItem.findMany({
    where: transferOutFinishedItemsWhere(period),
    include: { materialTransfer: { select: { transferAt: true } } },
  });

  // Đường TÍNH LẠI (không truyền `sales`) phải tự chọn đúng nguồn bán ra. Chốt ở ĐÂY, không dựa vào
  // call site nhớ truyền: phiếu của tiệm bánh mà đi đọc `PosSaleHour` thì được một tập RỖNG, và hậu
  // quả là `theoretical = 0` cho mọi nguyên liệu — một báo cáo trông bình thường nhưng sai sạch, im
  // lặng. Đây là cái bẫy nguy hiểm nhất của phần tiệm bánh.
  const posSales =
    sales ??
    (costCheck.user.role.isBakery
      ? await loadBakerySalesForPeriod(costCheck.userId, opening, closing)
      : await loadPosSalesForPeriod(costCheck.userId, opening, closing));

  // Order nội bộ quán này đã BÁN — chỉ quán thường: tiệm bánh không được làm bên bán (chặn ở
  // `internalOrders`), và trục bán ra của nó đã là "Bánh bán ra". Cùng cách chốt như `posSales`: đường
  // TÍNH LẠI không truyền thì tự nạp ở đây, không dựa vào call site.
  const internalSales = costCheck.user.role.isBakery
    ? []
    : (internalSalesInput ?? (await loadInternalSalesForPeriod(costCheck.userId, opening, closing)));

  const finishedGoodItemIds = new Set<string>([
    ...opening.finishedItems.map((it) => it.finishedGoodItemId),
    ...closing.finishedItems.map((it) => it.finishedGoodItemId),
    ...wasteFinishedItems.map((it) => it.finishedGoodItemId),
    ...transferInFinishedItems.map((it) => it.finishedGoodItemId),
    ...transferOutFinishedItems.map((it) => it.finishedGoodItemId),
    ...posSales.byItem.keys(),
    ...internalSales.map((it) => it.finishedGoodItemId),
  ]);

  const recipes = await RecipeHistory.load(finishedGoodItemIds, costCheck.userId);
  const openingAtMs = opening.checkedAt.getTime();
  const closingAtMs = closing.checkedAt.getTime();

  const productIds = new Set<string>([
    ...opening.items.map((it) => it.productId),
    ...closing.items.map((it) => it.productId),
    ...receivedGroups.map((r) => r.productId),
    ...wasteItems.map((it) => it.productId),
    ...transferInItems.map((it) => it.productId),
    ...transferOutItems.map((it) => it.productId),
    // Mọi nguyên liệu của những phiên bản công thức có hiệu lực ở đâu đó TRONG KỲ — không phải chỉ
    // phiên bản cuối kỳ (sẽ mất dòng nguyên liệu bị bỏ giữa kỳ dù đã dùng thật), cũng không phải mọi
    // phiên bản từng tồn tại (sẽ sống lại nguyên liệu bỏ từ năm ngoái).
    ...recipes.productIdsInWindow(openingAtMs, closingAtMs),
  ]);

  const products = await prisma.product.findMany({
    where: { id: { in: [...productIds] } },
    include: { unit: true, recipeUnit: true, productGroup: true },
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  const openingByProduct = new Map(opening.items.map((it) => [it.productId, it]));
  const closingByProduct = new Map(closing.items.map((it) => [it.productId, it]));
  const receivedByProduct = new Map(receivedGroups.map((r) => [r.productId, Number(r._sum.quantity ?? 0)]));
  const wasteByProduct = new Map<string, { wholeQuantity: unknown; looseQuantity: unknown }[]>();
  for (const it of wasteItems) {
    const list = wasteByProduct.get(it.productId) ?? [];
    list.push(it);
    wasteByProduct.set(it.productId, list);
  }

  function groupByProduct(list: { productId: string; receivedWholeQuantity: unknown; receivedLooseQuantity: unknown }[]) {
    const map = new Map<string, { receivedWholeQuantity: unknown; receivedLooseQuantity: unknown }[]>();
    for (const it of list) {
      const items = map.get(it.productId) ?? [];
      items.push(it);
      map.set(it.productId, items);
    }
    return map;
  }
  const transferInByProduct = groupByProduct(transferInItems);
  const transferOutByProduct = groupByProduct(transferOutItems);

  const rows: MaterialRow[] = [];
  for (const productId of productIds) {
    const product = productById.get(productId);
    if (!product) continue;
    const factor = product.recipeUnitsPerBaseUnit != null ? Number(product.recipeUnitsPerBaseUnit) : 1;

    const openingItem = openingByProduct.get(productId);
    const closingItem = closingByProduct.get(productId);
    const openingRaw = openingItem ? toRecipeUnit(factor, openingItem.wholeQuantity, openingItem.looseQuantity) : 0;
    const closingRaw = closingItem ? toRecipeUnit(factor, closingItem.wholeQuantity, closingItem.looseQuantity) : 0;

    // Tồn đầu/cuối kỳ quy về nguyên liệu bằng công thức CÓ HIỆU LỰC ĐÚNG LÚC ĐẾM, không phải công
    // thức hiện hành: đồ pha sẵn đếm ngày 1 mà quy đổi bằng định lượng ngày 15 là sai cả cột Tồn đầu kỳ.
    const openingFg = opening.finishedItems.reduce(
      (sum, it) => sum + Number(it.quantity) * recipes.quantityAt(it.finishedGoodItemId, productId, openingAtMs),
      0,
    );
    const closingFg = closing.finishedItems.reduce(
      (sum, it) => sum + Number(it.quantity) * recipes.quantityAt(it.finishedGoodItemId, productId, closingAtMs),
      0,
    );

    const receivedRaw = (receivedByProduct.get(productId) ?? 0) * factor;
    const wastedRaw = (wasteByProduct.get(productId) ?? []).reduce(
      (sum, it) => sum + toRecipeUnit(factor, it.wholeQuantity, it.looseQuantity),
      0,
    );
    const wastedFg = wasteFinishedItems.reduce(
      (sum, it) =>
        sum +
        Number(it.quantity) *
          recipes.quantityAt(it.finishedGoodItemId, productId, it.materialWaste.wasteAt.getTime()),
      0,
    );
    const wasted = wastedRaw + wastedFg;

    // Điều chuyển: SL NHẬN cho cả hai chiều (phiếu đã lọc COMPLETED) — xem utils/costCheckSources.ts.
    const transferInRaw = (transferInByProduct.get(productId) ?? []).reduce(
      (sum, it) => sum + toRecipeUnit(factor, it.receivedWholeQuantity, it.receivedLooseQuantity),
      0,
    );
    const transferOutRaw = (transferOutByProduct.get(productId) ?? []).reduce(
      (sum, it) => sum + toRecipeUnit(factor, it.receivedWholeQuantity, it.receivedLooseQuantity),
      0,
    );
    // Công thức của QUÁN ĐƯỢC CHECK (recipes đã load theo `costCheck.userId`), khớp với cách phiếu kiểm
    // của quán này quy đổi món đó ở tồn đầu/cuối kỳ — mỗi đầu phiếu dùng công thức của mình.
    const transferInFg = transferInFinishedItems.reduce(
      (sum, it) =>
        sum +
        Number(it.receivedQuantity ?? 0) *
          recipes.quantityAt(it.finishedGoodItemId, productId, it.materialTransfer.transferAt.getTime()),
      0,
    );
    const transferOutFg = transferOutFinishedItems.reduce(
      (sum, it) =>
        sum +
        Number(it.receivedQuantity ?? 0) *
          recipes.quantityAt(it.finishedGoodItemId, productId, it.materialTransfer.transferAt.getTime()),
      0,
    );
    const transferOut = transferOutRaw + transferOutFg;

    // Định mức tính theo TỪNG Ô GIỜ POS với công thức có hiệu lực đúng ngày bán đó — nhờ vậy đổi
    // công thức giữa kỳ không cần tách phiếu: phần bán trước mốc đổi dùng định lượng cũ, phần sau
    // dùng định lượng mới, trong cùng một phiếu.
    const theoreticalPos = posSales.cells.reduce(
      (sum, cell) =>
        sum +
        cell.quantity *
          recipes.quantityOnDay(cell.finishedGoodItemId, productId, toDateKey(cell.soldOn), vnDayStartMs(cell.soldOn)),
      0,
    );
    // Phần đã bán nội bộ cho quán khác: quy về NVL bằng công thức CỦA QUÁN NÀY (bên bán) có hiệu lực lúc
    // bên mua nhận — đúng công thức đã dùng để làm ra món đó.
    const theoreticalInternal = internalSales.reduce(
      (sum, it) => sum + it.quantity * recipes.quantityAt(it.finishedGoodItemId, productId, it.receivedAt.getTime()),
      0,
    );
    const theoretical = theoreticalPos + theoreticalInternal;

    const received = receivedRaw + transferInRaw + transferInFg;
    const openingQty = openingRaw + openingFg;
    const closingQty = closingRaw + closingFg;
    const actualUsed = openingQty + received - wasted - transferOut - closingQty;

    rows.push({
      productId,
      code: product.code,
      name: product.name,
      productType: product.type,
      productGroupName: product.productGroup.name,
      unitLabel: product.recipeUnit?.name ?? product.unit.name,
      openingQty,
      receivedQty: received,
      transferOutQty: transferOut,
      wastedQty: wasted,
      closingQty,
      actualUsed,
      theoretical,
      variance: actualUsed - theoretical,
    });
  }

  rows.sort(compareMaterialRows);

  // Chi phí quy ra tiền, gộp theo Loại hàng hoá: NVL -> chi phí NVL Trà, COC_TAKE -> cốc & ống hút,
  // DO_AN_VAT -> chi phí ĐAV, BANH -> chi phí bánh (qua công thức 1 dòng trỏ tới đúng hàng hoá đó).
  // NVL_TIEU_HAO/DUNG_CU/KHAC không tính vào Check Cost — cố ý rơi khỏi chuỗi if dưới đây.
  //
  // MỐC ĐỔI NGHĨA: phiếu chốt trước khi tách ĐAV/Bánh (snapshot KHÔNG có `revenueBanh`) dùng `*Dav`
  // cho cả bánh lẫn đồ ăn vặt và "chi phí ĐAV" = hàng loại BANH. Phiếu không tính lại, nên client
  // nhìn `revenueBanh` để chọn bố cục; đừng đổi tên các trường `*Dav` để "cho rõ".
  let expectedNvlTra = 0;
  let actualNvlTra = 0;
  let wasteNvlValue = 0;
  let cupsStraws = 0;
  let expectedDav = 0;
  let actualDav = 0;
  let expectedBanh = 0;
  let actualBanh = 0;
  for (const row of rows) {
    const product = productById.get(row.productId);
    if (!product) continue;
    // `costCheck.useVat` chốt lúc tạo phiếu: bật thì giá vốn được cộng VAT theo `Product.vatPercent`.
    const unitCost = costPerRecipeUnit(product, costCheck.useVat);

    if (product.type === "NVL") {
      expectedNvlTra += row.theoretical * unitCost;
      actualNvlTra += row.actualUsed * unitCost;
      wasteNvlValue += row.wastedQty * unitCost;
    } else if (product.type === "COC_TAKE") {
      cupsStraws += row.actualUsed * unitCost;
    } else if (product.type === "DO_AN_VAT") {
      expectedDav += row.theoretical * unitCost;
      actualDav += row.actualUsed * unitCost;
    } else if (product.type === "BANH") {
      expectedBanh += row.theoretical * unitCost;
      actualBanh += row.actualUsed * unitCost;
    }
  }

  // Doanh thu tính trên TỪNG Ô GIỜ POS × giá bán có hiệu lực ngày đó, không phải trên
  // `costCheck.soldItems` × giá hiện hành: đổi giá bán giữa kỳ thì phần trước và phần sau mốc đổi phải
  // tính bằng hai giá khác nhau. `CostCheckSoldItem` từ đây chỉ còn là bảng HIỂN THỊ (tổng theo món),
  // không còn là đầu vào — sửa tay bảng đó không làm đổi báo cáo.
  const prices = await PriceHistory.load(posSales.byItem.keys(), costCheck.userId, costCheck.useVat);
  let revenueTra = 0;
  let revenueDav = 0;
  let revenueBanh = 0;
  for (const cell of posSales.cells) {
    const category = prices.category(cell.finishedGoodItemId);
    // Món chưa khai nhóm (hoặc đồ pha sẵn THANH_PHAM) thì không vào doanh thu nào.
    if (category !== "TRA" && category !== "DAV" && category !== "BANH") continue;
    const value = cell.quantity * prices.priceOnDay(cell.finishedGoodItemId, toDateKey(cell.soldOn), vnDayStartMs(cell.soldOn));
    if (category === "TRA") revenueTra += value;
    else if (category === "DAV") revenueDav += value;
    else revenueBanh += value;
  }

  // Doanh thu bán nội bộ: SL nhận × giá đã chốt trên đơn, KHÔNG tra lịch sử giá bán (đơn nội bộ mang giá
  // riêng của nó). Cộng VAT theo danh mục hàng hoá khi phiếu bật cờ — cùng luật bên mua dùng để định giá.
  let revenueInternal = 0;
  for (const it of internalSales) {
    const group = internalRevenueGroup(it.productType);
    if (!group) continue;
    const value = costCheck.useVat ? it.amount * (1 + (it.vatPercent ?? 0) / 100) : it.amount;
    revenueInternal += value;
    if (group === "TRA") revenueTra += value;
    else if (group === "DAV") revenueDav += value;
    else revenueBanh += value;
  }

  // Khuyến mãi CỐ Ý không cộng VAT, kể cả khi phiếu bật cờ: người lập gõ vào đây một số tiền thật đã
  // giảm cho khách, không phải một mức giá trước thuế. Hệ quả là các cột % không đổi theo đúng tỷ lệ
  // VAT — đó là đúng, đừng "chữa" bằng cách nhân nó lên.
  const discountTra = Number(costCheck.discountTra ?? 0);
  const discountDav = Number(costCheck.discountDav ?? 0);
  const discountBanh = Number(costCheck.discountBanh ?? 0);
  const netRevenueTra = revenueTra - discountTra;
  const netRevenueDav = revenueDav - discountDav;
  const netRevenueBanh = revenueBanh - discountBanh;
  const netRevenueTotal = netRevenueTra + netRevenueDav + netRevenueBanh;
  const actualCostTraValue = actualNvlTra + cupsStraws;
  const actualCostTotalValue = actualNvlTra + cupsStraws + actualDav + actualBanh;

  const summary: FinancialSummary = {
    revenueTra,
    revenueDav,
    revenueBanh,
    revenueTotal: revenueTra + revenueDav + revenueBanh,
    discountTra,
    discountDav,
    discountBanh,
    discountTotal: discountTra + discountDav + discountBanh,
    netRevenueTra,
    netRevenueDav,
    netRevenueBanh,
    netRevenueTotal,
    expectedNvlTra,
    expectedNvlTraPct: safeDiv(expectedNvlTra, netRevenueTra),
    expectedDav,
    expectedDavPct: safeDiv(expectedDav, netRevenueDav),
    expectedBanh,
    expectedBanhPct: safeDiv(expectedBanh, netRevenueBanh),
    actualNvlTra,
    actualNvlTraPct: safeDiv(actualNvlTra, netRevenueTra),
    actualDav,
    actualDavPct: safeDiv(actualDav, netRevenueDav),
    actualBanh,
    actualBanhPct: safeDiv(actualBanh, netRevenueBanh),
    cupsStraws,
    cupsStrawsPct: safeDiv(cupsStraws, netRevenueTra),
    actualCostTraValue,
    actualCostTraPct: safeDiv(actualCostTraValue, netRevenueTra),
    actualCostTotalValue,
    actualCostTotalPct: safeDiv(actualCostTotalValue, netRevenueTotal),
    wasteNvlValue,
    wasteNvlPct: safeDiv(wasteNvlValue, netRevenueTra),
    revenueInternal,
  };

  return { rows, summary };
}
