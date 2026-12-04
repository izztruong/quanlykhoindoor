"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PosMappingEditor } from "@/components/posSales/PosMappingEditor";
import { useImportPosSales, useSuggestPosMappings, type PosImportResult } from "@/hooks/usePosSales";
import { ApiError } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import { parsePosInvoiceJson, type PosInvoiceJsonResult } from "@/lib/posInvoiceJson";
import Link from "next/link";
import { useState } from "react";

const cellClass = "border border-slate-200 px-3 py-2";
const headClass = "border border-slate-200 px-3 py-2 text-left text-xs font-medium uppercase text-slate-500";

interface Props {
  /** Quán được ghi doanh số — file JSON không mang tên quán nên phải do người dùng chọn. */
  userId: string;
  shopName: string | undefined;
  onClose: () => void;
}

/**
 * Nhập doanh số từ file **hoá đơn JSON** của iPOS — đường nhập chính. Phép đọc và lý do nó chuẩn hơn
 * nhật ký order nằm ở `lib/posInvoiceJson.ts`. Đọc xong chỉ HIỆN TÓM TẮT, người dùng soát số hoá đơn,
 * khoảng ngày và tổng SL (so được với báo cáo nhóm hàng của iPOS) rồi mới bấm nhập.
 */
export function PosInvoiceJsonModal({ userId, shopName, onClose }: Props) {
  const importSales = useImportPosSales();
  const suggest = useSuggestPosMappings();
  const [reading, setReading] = useState(false);
  const [parsed, setParsed] = useState<PosInvoiceJsonResult | null>(null);
  const [result, setResult] = useState<PosImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setReading(true);
    setParsed(null);
    setResult(null);
    setError(null);
    try {
      setParsed(parsePosInvoiceJson(await file.text()));
    } catch {
      setError("Đọc file thất bại. Vui lòng kiểm tra lại file.");
    } finally {
      setReading(false);
    }
  }

  function runImport() {
    if (!parsed) return;
    setError(null);
    importSales.mutate(
      { userId, rows: parsed.rows },
      {
        onSuccess: (res) => {
          setResult(res);
          if (res.unmappedNames.length > 0) suggest.mutate(res.unmappedNames);
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : "Nhập doanh số thất bại"),
      },
    );
  }

  const busy = reading || importSales.isPending;
  const canImport = Boolean(userId) && parsed !== null && parsed.errors.length === 0 && parsed.rows.length > 0 && !busy;

  return (
    <Modal title="Nhập từ file hoá đơn iPOS (JSON)" onClose={onClose} size="lg">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-slate-600">
          Chọn file <strong>.json</strong> xuất từ nút xuất dữ liệu hoá đơn của iPOS. Đây là đường nhập{" "}
          <strong>chính xác nhất</strong>: file chỉ gồm hoá đơn đã chốt, nên đơn huỷ, đơn gộp, món bỏ không lọt vào; topping
          được tính theo đúng tên riêng. Dữ liệu nhập cho quán <strong>{shopName ?? "— chưa chọn —"}</strong> — file không
          mang tên quán, chọn sai quán là ghi sai quán.
        </p>
        {!userId && <p className="text-sm text-red-600">Vui lòng chọn quán ở ô &quot;Quán&quot; trước khi nhập.</p>}
        <input type="file" accept=".json,application/json" onChange={handleFile} disabled={busy || !userId} />
        {busy && <p className="text-sm text-slate-400">Đang xử lý...</p>}

        {parsed && parsed.errors.length === 0 && (
          <table className="w-full border-collapse text-sm">
            <tbody>
              <tr>
                <th className={headClass}>Số hoá đơn</th>
                <td className={cellClass}>
                  {formatNumber(parsed.invoiceCount)}
                  {parsed.deletedInvoiceCount > 0 && ` (bỏ qua ${formatNumber(parsed.deletedInvoiceCount)} hoá đơn đã xoá)`}
                </td>
              </tr>
              <tr>
                <th className={headClass}>Khoảng ngày</th>
                <td className={cellClass}>
                  {parsed.firstDay} → {parsed.lastDay}
                </td>
              </tr>
              <tr>
                <th className={headClass}>Tổng số lượng</th>
                <td className={cellClass}>
                  <strong>{formatNumber(parsed.totalQuantity)}</strong>{" "}
                  <span className="text-xs text-slate-500">
                    (kể cả topping — phải bằng dòng &quot;Tổng&quot; ở báo cáo nhóm hàng của iPOS cùng kỳ)
                  </span>
                </td>
              </tr>
              <tr>
                <th className={headClass}>Ô sẽ ghi</th>
                <td className={cellClass}>{formatNumber(parsed.rows.length)} ô (ngày × giờ × món)</td>
              </tr>
            </tbody>
          </table>
        )}
        {parsed && parsed.errors.length === 0 && (
          <p className="text-xs text-slate-500">
            Nhập là <strong>ghi đè</strong> đúng những giờ có trong file, giờ không có trong file giữ nguyên. Chia ca theo{" "}
            <strong>giờ gọi món</strong>, không theo giờ thanh toán.
          </p>
        )}

        {parsed && parsed.errors.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <p className="font-medium">File chưa nhập được:</p>
            <ul className="mt-1 max-h-40 list-disc overflow-auto pl-5">
              {parsed.errors.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}

        {result && result.unmappedNames.length === 0 && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            <p>
              Đã ghi {formatNumber(result.written)} ô dữ liệu cho {result.daysReplaced} ngày.
            </p>
            {result.ignoredNames.length > 0 && (
              <p className="mt-1 text-xs">
                Bỏ qua {result.ignoredNames.length} tên đã khai không phải món: {result.ignoredNames.join(", ")}
              </p>
            )}
          </div>
        )}

        {result && result.unmappedNames.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <p className="font-medium">
              Chưa nhập gì cả — còn {result.unmappedNames.length} tên món chưa ánh xạ. Khai ánh xạ bên dưới, lưu xong hệ thống
              tự nhập lại.
            </p>
            <div className="mt-2 rounded border border-amber-200 bg-white p-3">
              <PosMappingEditor
                posNames={result.unmappedNames}
                suggestions={suggest.data ?? []}
                suggesting={suggest.isPending}
                saveLabel="Lưu ánh xạ và nhập lại"
                onSaved={() => {
                  setResult(null);
                  runImport();
                }}
              />
            </div>
            <Link href="/admin/pos-item-mapping" className="mt-2 inline-block text-xs underline">
              Hoặc mở trang Ánh xạ món POS
            </Link>
          </div>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="button" disabled={!canImport} onClick={runImport}>
            Nhập {parsed && parsed.errors.length === 0 ? `${formatNumber(parsed.totalQuantity)} đơn vị` : ""}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
