"use client";

import { BackToListLink } from "@/components/ui/BackToListLink";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { rememberedListUrl } from "@/hooks/useListUrlState";
import { useDeleteStockCheck, useStockCheck } from "@/hooks/useStockChecks";
import { ApiError } from "@/lib/api-client";
import { writeWorkbook, type SheetSpec } from "@/lib/excelExport";
import { formatCurrency, formatDateTime, formatNumber, labels, PRODUCT_TYPE_OPTIONS } from "@/lib/format";
import { useCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Download, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { StockCheckItemRow } from "@/types";

const MATERIAL_SHEET_HEADER = ["Tên NL", "Đơn vị", "SL chẵn", "Giá chẵn", "T.tiền chẵn", "SL lẻ", "Giá lẻ", "T.tiền lẻ", "Ghi chú"];
const MATERIAL_SHEET_MONEY_COLUMNS = [3, 4, 6, 7];
const FINISHED_SHEET_HEADER = ["Tên đồ thành phẩm", "Đơn vị kiểm", "Số lượng", "Giá", "Thành tiền", "Ghi chú"];
const FINISHED_SHEET_MONEY_COLUMNS = [3, 4];

/** API trả Decimal dạng chuỗi — ghi chuỗi vào Excel là ô chữ, không cộng/định dạng được. */
function toCellNumber(value?: string | number | null): number | "" {
  if (value == null || value === "") return "";
  const n = Number(value);
  return Number.isFinite(n) ? n : "";
}

/** Tổng cộng dồn số lẻ (giá lẻ 162,5đ) ra sai số dấu phẩy động kiểu 61692664.39999999 — làm tròn về xu. */
function money(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Tên sheet Excel tối đa 31 ký tự và cấm `:  / ? * [ ]`. */
function sheetName(name: string): string {
  return name.replace(/[:\\/?*[\]]/g, " ").slice(0, 31);
}

/** Thành tiền = SL × đơn giá; thiếu vế nào thì coi như 0 (phiếu cũ chưa có giá). */
function lineAmount(quantity?: string | number | null, price?: string | number | null): number {
  const qty = Number(quantity);
  const unitPrice = Number(price);
  if (!Number.isFinite(qty) || !Number.isFinite(unitPrice)) return 0;
  return qty * unitPrice;
}

function materialLineAmount(item: StockCheckItemRow): number {
  return lineAmount(item.wholeQuantity, item.wholePrice) + lineAmount(item.looseQuantity, item.loosePrice);
}

/** Chia dòng nguyên liệu theo loại hàng hoá, đúng thứ tự nhóm của form kiểm kê; bỏ nhóm rỗng. */
function groupByProductType(items: StockCheckItemRow[]) {
  const groups = PRODUCT_TYPE_OPTIONS.map(({ value, label }) => ({ key: value, label, items: [] as StockCheckItemRow[] }));
  for (const item of items) {
    let group = groups.find((g) => g.key === item.product.type);
    // Loại lạ (server thêm enum mà web chưa biết) vẫn phải hiện, không được rơi mất dòng.
    if (!group) {
      group = { key: item.product.type, label: labels.productType(item.product.type), items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups
    .filter((g) => g.items.length > 0)
    .map((g) => ({ ...g, total: g.items.reduce((sum, item) => sum + materialLineAmount(item), 0) }));
}

function MaterialTable({ title, items, total }: { title: string; items: StockCheckItemRow[]; total: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <span className="text-sm text-slate-500">{items.length} dòng</span>
      </CardHeader>
      <CardBody className="overflow-x-auto p-0">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs font-medium uppercase text-slate-500">
              <th className="border border-slate-200 px-5 py-2">Tên NL</th>
              <th className="border border-slate-200 px-5 py-2">Đơn vị</th>
              <th className="border border-slate-200 px-5 py-2">SL chẵn</th>
              <th className="border border-slate-200 px-5 py-2 text-right">Giá chẵn</th>
              <th className="border border-slate-200 px-5 py-2 text-right">T.tiền chẵn</th>
              <th className="border border-slate-200 px-5 py-2">SL lẻ</th>
              <th className="border border-slate-200 px-5 py-2 text-right">Giá lẻ</th>
              <th className="border border-slate-200 px-5 py-2 text-right">T.tiền lẻ</th>
              <th className="border border-slate-200 px-5 py-2">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="border border-slate-200 px-5 py-2">{item.product.name}</td>
                <td className="border border-slate-200 px-5 py-2">{item.product.unit?.name}</td>
                <td className="border border-slate-200 px-5 py-2">{item.wholeQuantity != null ? formatNumber(item.wholeQuantity) : "-"}</td>
                <td className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                  {item.wholePrice != null ? formatCurrency(item.wholePrice) : "-"}
                </td>
                <td className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                  {formatCurrency(lineAmount(item.wholeQuantity, item.wholePrice))}
                </td>
                <td className="border border-slate-200 px-5 py-2">
                  {item.looseQuantity != null
                    ? `${formatNumber(item.looseQuantity)}${item.product.recipeUnit?.name ? ` ${item.product.recipeUnit.name}` : ""}`
                    : "-"}
                </td>
                <td className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                  {item.loosePrice != null ? formatCurrency(item.loosePrice) : "-"}
                </td>
                <td className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                  {formatCurrency(lineAmount(item.looseQuantity, item.loosePrice))}
                </td>
                <td className="border border-slate-200 px-5 py-2">{item.note || "-"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-semibold text-slate-700">
              <td colSpan={7} className="border border-slate-200 px-5 py-2 text-right">
                Tổng tiền {title.toLowerCase()} (chẵn + lẻ)
              </td>
              <td colSpan={2} className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                {formatCurrency(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </CardBody>
    </Card>
  );
}

export function StockCheckDetailClient({ id }: { id: string }) {
  const { data: currentUser } = useCurrentUser();
  const { data: check, isLoading } = useStockCheck(id);
  const router = useRouter();
  const deleteCheck = useDeleteStockCheck();

  function handleDelete() {
    if (!check) return;
    if (!window.confirm(`Xoá phiếu kiểm kê ${check.code}? Không khôi phục lại được.`)) return;
    deleteCheck.mutate(check.id, {
      // Phiếu đang làm mốc kỳ của Check Cost bị server chặn (409) kèm mã phiếu Check Cost — hiện nguyên câu đó.
      onSuccess: () => router.replace(rememberedListUrl("/stock-checks")),
      onError: (err) => alert(err instanceof ApiError ? err.message : "Xoá phiếu thất bại"),
    });
  }

  if (isLoading || !check) {
    return <p className="text-slate-400">Đang tải...</p>;
  }

  const materialGroups = groupByProductType(check.items ?? []);
  const materialTotal = materialGroups.reduce((sum, g) => sum + g.total, 0);
  const finishedTotal = (check.finishedItems ?? []).reduce((sum, item) => sum + lineAmount(item.quantity, item.price), 0);

  /** Mỗi bảng trên trang thành một sheet (Tổng hợp, từng loại hàng hoá, Đồ thành phẩm), cuối sheet có dòng tổng. */
  async function exportData() {
    if (!check) return;
    const finishedItems = check.finishedItems ?? [];
    const sheets: SheetSpec[] = [
      {
        name: "Tổng hợp",
        header: ["Loại", "Số dòng", "Tổng tiền"],
        widths: [30, 12, 20],
        rows: [
          ...materialGroups.map((g) => [g.label, g.items.length, money(g.total)]),
          ["Đồ thành phẩm", finishedItems.length, money(finishedTotal)],
          ["Tổng cả phiếu", null, money(materialTotal + finishedTotal)],
        ],
        boldLastRow: true,
        moneyColumns: [2],
      },
      ...materialGroups.map(
        (g): SheetSpec => ({
          name: sheetName(g.label),
          header: MATERIAL_SHEET_HEADER,
          widths: [32, 10, 10, 14, 16, 10, 14, 16, 24],
          rows: [
            ...g.items.map((m) => [
              m.product.name,
              m.product.unit?.name ?? "",
              toCellNumber(m.wholeQuantity),
              toCellNumber(m.wholePrice),
              money(lineAmount(m.wholeQuantity, m.wholePrice)),
              toCellNumber(m.looseQuantity),
              toCellNumber(m.loosePrice),
              money(lineAmount(m.looseQuantity, m.loosePrice)),
              m.note ?? "",
            ]),
            [`Tổng tiền ${g.label.toLowerCase()} (chẵn + lẻ)`, null, null, null, null, null, null, money(g.total), null],
          ],
          boldLastRow: true,
          moneyColumns: MATERIAL_SHEET_MONEY_COLUMNS,
        }),
      ),
      {
        name: "Đồ thành phẩm",
        header: FINISHED_SHEET_HEADER,
        widths: [32, 12, 10, 14, 16, 24],
        rows: [
          ...finishedItems.map((f) => [
            f.finishedGoodItem.name,
            f.finishedGoodItem.unit?.name ?? "",
            toCellNumber(f.quantity),
            toCellNumber(f.price),
            money(lineAmount(f.quantity, f.price)),
            f.note ?? "",
          ]),
          ["Tổng tiền đồ thành phẩm", null, null, null, money(finishedTotal), null],
        ],
        boldLastRow: true,
        moneyColumns: FINISHED_SHEET_MONEY_COLUMNS,
      },
    ];
    await writeWorkbook(sheets, `phieu-kiem-ke-${check.code}.xlsx`);
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToListLink href="/stock-checks" className="self-start text-sm text-indigo-600 hover:underline">
        ← Danh sách phiếu kiểm kê
      </BackToListLink>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Phiếu kiểm kê {check.code}</h1>
          <p className="text-sm text-slate-500">Thời gian kiểm: {formatDateTime(check.checkedAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          {can(currentUser, "STOCK_CHECKS", "EDIT") && (
            <Link href={`/stock-checks/${check.id}/edit`}>
              <Button type="button" variant="secondary" size="sm">
                <Pencil size={14} />
                Sửa
              </Button>
            </Link>
          )}
          {can(currentUser, "STOCK_CHECKS", "DELETE") && (
            <Button type="button" variant="danger" size="sm" disabled={deleteCheck.isPending} onClick={handleDelete}>
              <Trash2 size={14} />
              Xoá
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={exportData}>
            <Download size={14} />
            Xuất excel
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {materialGroups.map((group) => (
            <MaterialTable key={group.key} title={group.label} items={group.items} total={group.total} />
          ))}
          {materialGroups.length === 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Nguyên liệu</CardTitle>
              </CardHeader>
              <CardBody>
                <p className="text-sm text-slate-400">Không có dòng nguyên liệu nào.</p>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Đồ thành phẩm</CardTitle>
            </CardHeader>
            <CardBody className="overflow-x-auto p-0">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium uppercase text-slate-500">
                    <th className="border border-slate-200 px-5 py-2">Tên đồ thành phẩm</th>
                    <th className="border border-slate-200 px-5 py-2">Đơn vị kiểm</th>
                    <th className="border border-slate-200 px-5 py-2">Số lượng</th>
                    <th className="border border-slate-200 px-5 py-2 text-right">Giá</th>
                    <th className="border border-slate-200 px-5 py-2 text-right">Thành tiền</th>
                    <th className="border border-slate-200 px-5 py-2">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {(check.finishedItems ?? []).map((item) => (
                    <tr key={item.id}>
                      <td className="border border-slate-200 px-5 py-2">{item.finishedGoodItem.name}</td>
                      <td className="border border-slate-200 px-5 py-2">{item.finishedGoodItem.unit?.name}</td>
                      <td className="border border-slate-200 px-5 py-2">{formatNumber(item.quantity)}</td>
                      <td className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                        {item.price != null ? formatCurrency(item.price) : "-"}
                      </td>
                      <td className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                        {formatCurrency(lineAmount(item.quantity, item.price))}
                      </td>
                      <td className="border border-slate-200 px-5 py-2">{item.note || "-"}</td>
                    </tr>
                  ))}
                  {(check.finishedItems ?? []).length === 0 && (
                    <tr>
                      <td className="border border-slate-200 px-5 py-3 text-slate-400" colSpan={6}>
                        Không có dòng đồ thành phẩm nào.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-700">
                    <td colSpan={4} className="border border-slate-200 px-5 py-2 text-right">
                      Tổng tiền đồ thành phẩm
                    </td>
                    <td colSpan={2} className="whitespace-nowrap border border-slate-200 px-5 py-2 text-right">
                      {formatCurrency(finishedTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Thông tin chung</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Tổng tiền theo loại</label>
              <table className="w-full border-collapse text-sm">
                <tbody>
                  {materialGroups.map((group) => (
                    <tr key={group.key}>
                      <td className="border border-slate-200 px-3 py-1.5 text-slate-600">{group.label}</td>
                      <td className="whitespace-nowrap border border-slate-200 px-3 py-1.5 text-right">{formatCurrency(group.total)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="border border-slate-200 px-3 py-1.5 text-slate-600">Đồ thành phẩm</td>
                    <td className="whitespace-nowrap border border-slate-200 px-3 py-1.5 text-right">{formatCurrency(finishedTotal)}</td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold text-slate-800">
                    <td className="border border-slate-200 px-3 py-1.5">Tổng cả phiếu</td>
                    <td className="whitespace-nowrap border border-slate-200 px-3 py-1.5 text-right">
                      {formatCurrency(materialTotal + finishedTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Thời gian kiểm</label>
              <p className="text-sm font-medium text-slate-800">{formatDateTime(check.checkedAt)}</p>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Ghi chú</label>
              <p className="text-sm text-slate-800">{check.note || "-"}</p>
            </div>
            {check.createdBy && (
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-600">Người tạo</label>
                <p className="text-sm text-slate-800">{check.createdBy.name}</p>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
