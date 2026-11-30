"use client";

import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { fold, matchesAllTerms } from "@/lib/textSearch";
import { useState } from "react";

export interface QuantityProduct {
  id: string;
  code: string;
  name: string;
  unit?: { name: string } | null;
}

interface ProductQuantityTableProps {
  title: string;
  products: QuantityProduct[];
  /** SL đang gõ theo productId — chuỗi thô, để trống = không đặt. */
  quantities: Record<string, string>;
  onQuantityChange: (productId: string, value: string) => void;
  /** Có thì hiện thêm cột Ghi chú từng dòng. */
  notes?: Record<string, string>;
  onNoteChange?: (productId: string, value: string) => void;
  /** Dòng hiện khi danh sách rỗng hẳn (khác với lọc không ra kết quả). */
  emptyMessage?: string;
}

/**
 * Bày sẵn mọi hàng của một nhóm để gõ SL — kiểu phiếu kiểm quán, thay cho "Thêm dòng + chọn hàng".
 * Ô tìm riêng từng bảng, không dấu, theo từ. Khai ở module scope để gõ phím không làm React dựng lại
 * cả bảng (mất vị trí cuộn).
 */
export function ProductQuantityTable({
  title,
  products,
  quantities,
  onQuantityChange,
  notes,
  onNoteChange,
  emptyMessage = "Không có hàng hoá nào trong nhóm này.",
}: ProductQuantityTableProps) {
  const [query, setQuery] = useState("");
  const withNote = Boolean(onNoteChange);
  const filtered = query.trim() ? products.filter((p) => matchesAllTerms(fold(`${p.name} ${p.code}`), query)) : products;
  const filledCount = products.filter((p) => (quantities[p.id] ?? "").trim() !== "").length;
  const columnCount = withNote ? 5 : 4;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <span className="text-sm text-slate-500">
          {filledCount > 0 ? `Đã nhập ${filledCount}/${products.length}` : `${products.length} mục`}
        </span>
      </CardHeader>
      <CardBody className="flex flex-col gap-3">
        <Input placeholder="Tìm theo tên/mã..." value={query} onChange={(e) => setQuery(e.target.value)} className="w-full sm:w-72" />
        {products.length === 0 ? (
          <p className="text-sm text-slate-400">{emptyMessage}</p>
        ) : (
          <div className="max-h-[500px] overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-3 py-2 text-left">Tên hàng</th>
                  <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-3 py-2 text-left">Mã</th>
                  <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-3 py-2 text-left">ĐVT</th>
                  <th className="sticky top-0 z-10 w-32 border border-slate-200 bg-slate-50 px-3 py-2 text-left">SL đặt</th>
                  {withNote && <th className="sticky top-0 z-10 border border-slate-200 bg-slate-50 px-3 py-2 text-left">Ghi chú</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => {
                  const filled = (quantities[product.id] ?? "").trim() !== "";
                  return (
                    <tr key={product.id} className={filled ? "bg-indigo-50/60" : undefined}>
                      <td className="border border-slate-200 px-3 py-2">{product.name}</td>
                      <td className="border border-slate-200 px-3 py-2 text-slate-500">{product.code}</td>
                      <td className="border border-slate-200 px-3 py-2">{product.unit?.name ?? "-"}</td>
                      <td className="border border-slate-200 px-3 py-1">
                        <Input
                          inputMode="decimal"
                          className="h-8 w-24 text-right"
                          value={quantities[product.id] ?? ""}
                          onChange={(e) => onQuantityChange(product.id, e.target.value)}
                        />
                      </td>
                      {withNote && (
                        <td className="border border-slate-200 px-3 py-1">
                          <Input
                            className="h-8"
                            value={notes?.[product.id] ?? ""}
                            onChange={(e) => onNoteChange?.(product.id, e.target.value)}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={columnCount} className="border border-slate-200 px-3 py-4 text-center text-slate-400">
                      Không tìm thấy hàng hoá khớp ô tìm.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/** Đọc SL gõ tay: nhận cả "0,5". Trống = null (không đặt); gõ sai = NaN để form báo đúng hàng. */
export function parseQuantityInput(raw: string | undefined): number | null {
  const text = (raw ?? "").trim();
  if (text === "") return null;
  return Number(text.replace(",", "."));
}
