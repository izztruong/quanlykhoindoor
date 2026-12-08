import { prisma } from "../../config/db";
import { Prisma } from "../../generated/prisma/client";
import { HttpError } from "../../utils/httpError";
import { generateCode } from "../../utils/codeGenerator";
import type { InvoiceProcessingUpdateInput } from "./invoiceProcessing.schemas";

/**
 * Invoice processing — đối chiếu hoá đơn theo kỳ.
 *
 * Bảng NCC chụp từ phiếu nhập kho lúc LẬP phiếu rồi lưu lại (người dùng sửa tay ô Tổng tiền), nên
 * sửa phiếu nhập về sau không làm đổi phiếu này. Ba con số suy ra (tiền hoá đơn HKD cho KH, VAT, tiền
 * hoá đơn mua ngoài) KHÔNG lưu — trang chi tiết tính lại từ số đã lưu mỗi lần hiển thị.
 */

type SupplierLineDraft = {
  supplierId: string | null;
  shopUserId: string;
  systemAmount: number;
  vatPercent: number | null;
};

/**
 * Cộng tiền hàng (chưa VAT) của phiếu nhập kho trong kỳ theo (NCC, quán).
 *
 * - Chỉ phiếu COMPLETED, cùng luật với cột "Nhận trong kỳ" của Check Cost.
 * - Bỏ phiếu tự sinh từ Order bánh / Order nội bộ: hàng nội bộ chuỗi, không có hoá đơn NCC.
 * - Quán = chủ kho (`warehouse.shopUserId`); kho không thuộc quán nào thì không có cột quán, bỏ.
 * - VAT % điền sẵn khi mọi dòng của nhóm cùng một mức; lệch nhau thì để trống cho người dùng điền.
 */
async function buildSupplierLines(from: Date, to: Date): Promise<SupplierLineDraft[]> {
  const items = await prisma.stockImportItem.findMany({
    where: {
      stockImport: {
        status: "COMPLETED",
        bakeryOrderId: null,
        internalOrderId: null,
        transactionAt: { gte: from, lte: to },
        warehouse: { shopUserId: { not: null } },
      },
    },
    select: {
      costAmount: true,
      vatPercent: true,
      stockImport: { select: { supplierId: true, warehouse: { select: { shopUserId: true } } } },
    },
  });

  const groups = new Map<string, SupplierLineDraft & { vatRates: Set<string> }>();
  for (const item of items) {
    const shopUserId = item.stockImport.warehouse.shopUserId!;
    const supplierId = item.stockImport.supplierId;
    const key = `${supplierId ?? ""}|${shopUserId}`;
    let group = groups.get(key);
    if (!group) {
      group = { supplierId, shopUserId, systemAmount: 0, vatPercent: null, vatRates: new Set() };
      groups.set(key, group);
    }
    group.systemAmount += Number(item.costAmount);
    group.vatRates.add(item.vatPercent == null ? "" : String(Number(item.vatPercent)));
  }

  return [...groups.values()].map(({ vatRates, ...line }) => {
    const [only] = vatRates;
    return {
      ...line,
      systemAmount: Math.round(line.systemAmount * 100) / 100,
      vatPercent: vatRates.size === 1 && only !== "" ? Number(only) : null,
    };
  });
}

export async function listInvoiceProcessings(skip: number, take: number) {
  const [items, total] = await Promise.all([
    prisma.invoiceProcessing.findMany({
      select: {
        id: true,
        code: true,
        fromAt: true,
        toAt: true,
        createdAt: true,
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.invoiceProcessing.count(),
  ]);
  return { items, total };
}

export async function createInvoiceProcessing(from: Date, to: Date, createdById: string) {
  const lines = await buildSupplierLines(from, to);
  const created = await prisma.invoiceProcessing.create({
    data: {
      code: generateCode("HD"),
      fromAt: from,
      toAt: to,
      createdById,
      supplierLines: {
        create: lines.map((line) => ({
          supplierId: line.supplierId,
          shopUserId: line.shopUserId,
          systemAmount: line.systemAmount,
          amount: line.systemAmount,
          vatPercent: line.vatPercent,
        })),
      },
    },
    select: { id: true },
  });
  return created;
}

export async function getInvoiceProcessing(id: string) {
  const record = await prisma.invoiceProcessing.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, name: true } },
      supplierLines: {
        include: {
          supplier: { select: { id: true, code: true, name: true } },
          shopUser: { select: { id: true, name: true } },
        },
      },
      shopLines: { include: { shopUser: { select: { id: true, name: true } } } },
    },
  });
  if (!record) throw new HttpError(404, "Không tìm thấy phiếu");

  // Bảng "Tổng HDKH đã xuất" = mọi quán ĐANG là hộ kinh doanh + quán đã có số lưu trên phiếu (bỏ cờ
  // về sau thì số cũ vẫn hiện, không biến mất khỏi phiếu).
  const householdShops = await prisma.user.findMany({
    where: { isHouseholdBusiness: true, role: { isShop: true } },
    select: { id: true, name: true },
  });
  const shopRows = new Map<string, { shopUserId: string; shopName: string; issuedAmount: number }>();
  for (const shop of householdShops) shopRows.set(shop.id, { shopUserId: shop.id, shopName: shop.name, issuedAmount: 0 });
  for (const line of record.shopLines) {
    shopRows.set(line.shopUserId, {
      shopUserId: line.shopUserId,
      shopName: line.shopUser.name,
      issuedAmount: Number(line.issuedAmount),
    });
  }

  const supplierLines = record.supplierLines
    .map((line) => ({
      id: line.id,
      supplier: line.supplier,
      shopUserId: line.shopUserId,
      shopName: line.shopUser.name,
      systemAmount: Number(line.systemAmount),
      amount: Number(line.amount),
      vatPercent: line.vatPercent == null ? null : Number(line.vatPercent),
      included: line.included,
    }))
    .sort(
      (a, b) =>
        (a.supplier?.name ?? "￿").localeCompare(b.supplier?.name ?? "￿", "vi") ||
        a.shopName.localeCompare(b.shopName, "vi"),
    );

  return {
    id: record.id,
    code: record.code,
    fromAt: record.fromAt,
    toAt: record.toAt,
    customerInvoiceTotal: record.customerInvoiceTotal == null ? null : Number(record.customerInvoiceTotal),
    hkdVatPercent: record.hkdVatPercent == null ? null : Number(record.hkdVatPercent),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    createdBy: record.createdBy,
    supplierLines,
    shopLines: [...shopRows.values()].sort((a, b) => a.shopName.localeCompare(b.shopName, "vi")),
  };
}

export async function updateInvoiceProcessing(id: string, data: InvoiceProcessingUpdateInput) {
  const record = await prisma.invoiceProcessing.findUnique({
    where: { id },
    select: { id: true, supplierLines: { select: { id: true } } },
  });
  if (!record) throw new HttpError(404, "Không tìm thấy phiếu");

  const ownLineIds = new Set(record.supplierLines.map((line) => line.id));
  const foreign = data.supplierLines.find((line) => !ownLineIds.has(line.id));
  if (foreign) throw new HttpError(400, "Dòng NCC không thuộc phiếu này");

  const shopIds = [...new Set(data.shopLines.map((line) => line.shopUserId))];
  if (shopIds.length !== data.shopLines.length) throw new HttpError(400, "Một quán xuất hiện hai lần ở bảng HDKH");
  const knownShops = await prisma.user.count({ where: { id: { in: shopIds } } });
  if (knownShops !== shopIds.length) throw new HttpError(400, "Quán không tồn tại");

  // Một phiếu có thể vài trăm dòng (NCC × quán): gộp thành MỘT câu UPDATE thay vì mỗi dòng một vòng
  // tới Neon.
  const supplierUpdate = data.supplierLines.length
    ? [
        prisma.$executeRaw`
          UPDATE "InvoiceProcessingSupplierLine" AS l
          SET "amount" = v.amount, "vatPercent" = v.vat, "included" = COALESCE(v.included, l."included")
          FROM (VALUES ${Prisma.join(
            data.supplierLines.map(
              (line) =>
                Prisma.sql`(${line.id}, ${line.amount}::numeric(18,2), ${line.vatPercent}::numeric(5,2), ${line.included ?? null}::boolean)`,
            ),
          )}) AS v(id, amount, vat, included)
          WHERE l."id" = v.id AND l."invoiceProcessingId" = ${id}`,
      ]
    : [];

  await prisma.$transaction(
    [
      ...supplierUpdate,
      prisma.invoiceProcessingShopLine.deleteMany({ where: { invoiceProcessingId: id } }),
      prisma.invoiceProcessingShopLine.createMany({
        data: data.shopLines.map((line) => ({
          invoiceProcessingId: id,
          shopUserId: line.shopUserId,
          issuedAmount: line.issuedAmount,
        })),
      }),
      prisma.invoiceProcessing.update({
        where: { id },
        data: { customerInvoiceTotal: data.customerInvoiceTotal, hkdVatPercent: data.hkdVatPercent },
      }),
    ],
    { timeout: 20000 },
  );

  return getInvoiceProcessing(id);
}

export async function deleteInvoiceProcessing(id: string) {
  const result = await prisma.invoiceProcessing.deleteMany({ where: { id } });
  if (result.count === 0) throw new HttpError(404, "Không tìm thấy phiếu");
}
