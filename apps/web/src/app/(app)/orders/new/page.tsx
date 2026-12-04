"use client";

import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ProductQuantityTable, parseQuantityInput } from "@/components/ui/ProductQuantityTable";
import { useProducts } from "@/hooks/useCatalog";
import { useCreateSalesOrder } from "@/hooks/useSalesOrders";
import { ApiError } from "@/lib/api-client";
import { useCurrentUser } from "@/lib/auth";
import { type ExcelColumn, exportRowsToExcel, sanitizeExcelRow } from "@/lib/excelExport";
import type { Product, ProductType } from "@/types";
import ExcelJS from "exceljs";
import { ChevronDown, Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

/** Cùng các loại và cùng thứ tự với phiếu kiểm quán. */
const PRODUCT_TYPE_GROUPS: { key: ProductType; label: string }[] = [
  { key: "NVL", label: "Nguyên vật liệu" },
  { key: "NVL_TIEU_HAO", label: "Nguyên vật liệu tiêu hao" },
  { key: "COC_TAKE", label: "Cốc & ống hút" },
  { key: "BANH", label: "Bánh" },
  { key: "DO_AN_VAT", label: "Đồ ăn vặt" },
  { key: "DUNG_CU", label: "Dụng cụ" },
  { key: "KHAC", label: "Khác" },
];

export default function NewOrderPage() {
  const router = useRouter();
  const { data: currentUser } = useCurrentUser();
  const { data: products = [], isLoading: productsLoading } = useProducts({ activeOnly: true });
  const createOrder = useCreateSalesOrder();
  const [note, setNote] = useState("");
  // SL theo productId — bày sẵn mọi hàng như phiếu kiểm, ô trống = không đặt.
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const [excelMenuOpen, setExcelMenuOpen] = useState(false);
  const excelMenuRef = useRef<HTMLDivElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ updated: number; errors: string[] } | null>(null);

  useEffect(() => {
    if (!excelMenuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (excelMenuRef.current && !excelMenuRef.current.contains(e.target as Node)) setExcelMenuOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [excelMenuOpen]);

  // Nhóm hàng trước rồi tới tên — hàng cùng nhóm nằm liền nhau, giống phiếu kiểm quán.
  const productsByType = useMemo(() => {
    const map = new Map<ProductType, Product[]>();
    for (const p of products) {
      const list = map.get(p.type) ?? [];
      list.push(p);
      map.set(p.type, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.productGroup?.name ?? "").localeCompare(b.productGroup?.name ?? "") || a.name.localeCompare(b.name));
    }
    return map;
  }, [products]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const filledIds = Object.keys(quantities).filter((id) => productById.has(id) && (quantities[id] ?? "").trim() !== "");

  function setQuantity(productId: string, value: string) {
    setQuantities((prev) => ({ ...prev, [productId]: value }));
  }

  async function downloadTemplate() {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Đơn hàng");
    sheet.columns = ["Tên hàng hoá*", "Số lượng*"].map((header) => ({ header, width: 28 }));
    sheet.getRow(1).font = { bold: true };
    sheet.addRow(sanitizeExcelRow([products[0]?.name ?? "Tên hàng hoá mẫu", 1]));
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "mau-tao-don-hang.xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImporting(true);
    setImportResult(null);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        setImportResult({ updated: 0, errors: ["Không đọc được sheet nào trong file."] });
        return;
      }

      const productByName = new Map(products.map((p) => [p.name.trim().toLowerCase(), p]));
      const errors: string[] = [];
      const next: Record<string, string> = {};

      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const name = String(row.getCell(1).value ?? "").trim();
        const qtyRaw = row.getCell(2).value;
        if (!name) return;

        const product = productByName.get(name.toLowerCase());
        if (!product) {
          errors.push(`Dòng ${rowNumber}: không tìm thấy hàng hoá "${name}"`);
          return;
        }

        const quantity = Number(qtyRaw);
        if (!Number.isFinite(quantity) || quantity <= 0) {
          errors.push(`Dòng ${rowNumber}: số lượng không hợp lệ`);
          return;
        }

        next[product.id] = String(quantity);
      });

      const updated = Object.keys(next).length;
      // Giữ đúng nghĩa cũ "thay thế toàn bộ": file có dòng hợp lệ thì SL đang gõ trên form bị thay hết.
      if (updated > 0) setQuantities(next);
      setImportResult({ updated, errors });
    } catch {
      setImportResult({ updated: 0, errors: ["Đọc file thất bại. Vui lòng kiểm tra định dạng file."] });
    } finally {
      setImporting(false);
    }
  }

  async function exportData() {
    setExcelMenuOpen(false);
    const rows = filledIds.map((id) => ({ product: productById.get(id)!, quantity: quantities[id] }));
    const columns: ExcelColumn<(typeof rows)[number]>[] = [
      { header: "Tên hàng hoá", value: (r) => r.product.name },
      { header: "Số lượng", value: (r) => parseQuantityInput(r.quantity) ?? "" },
      { header: "ĐVT", value: (r) => r.product.unit?.name ?? "-" },
    ];
    await exportRowsToExcel("Đơn hàng", columns, rows, "don-hang.xlsx");
  }

  function handleSubmit() {
    setError(null);
    const items: { productId: string; quantity: number }[] = [];
    for (const id of filledIds) {
      const quantity = parseQuantityInput(quantities[id]);
      if (quantity == null || !Number.isFinite(quantity) || quantity < 0) {
        setError(`Số lượng của "${productById.get(id)?.name}" không hợp lệ`);
        return;
      }
      if (quantity > 0) items.push({ productId: id, quantity });
    }
    if (items.length === 0) {
      setError("Cần ít nhất 1 hàng hoá có số lượng lớn hơn 0");
      return;
    }

    createOrder.mutate(
      { note: note || undefined, items },
      {
        onSuccess: (order) => router.replace(`/orders/${order.id}`),
        onError: (err) => setError(err instanceof ApiError ? err.message : "Tạo đơn hàng thất bại"),
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Tạo đơn hàng</h1>
          <p className="text-sm text-slate-500">Đơn hàng nội bộ, gắn với tài khoản của bạn. Gõ số lượng vào hàng cần đặt, ô trống là không đặt.</p>
        </div>
        <div className="relative" ref={excelMenuRef}>
          <Button type="button" variant="secondary" size="sm" onClick={() => setExcelMenuOpen((o) => !o)}>
            Nhập & xuất excel
            <ChevronDown size={14} />
          </Button>
          {excelMenuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setExcelMenuOpen(false);
                  setImportResult(null);
                  setImportOpen(true);
                }}
                className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
              >
                Nhập dữ liệu
              </button>
              <button type="button" onClick={exportData} className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
                Xuất dữ liệu
              </button>
            </div>
          )}
        </div>
      </div>

      <Card>
        <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-slate-600">Tài khoản</label>
            <div className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">
              {currentUser?.name ?? "-"}
            </div>
          </div>
          <div className="flex flex-col gap-1 md:col-span-2">
            <label className="text-sm font-medium text-slate-600">Ghi chú</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú đơn hàng (không bắt buộc)" />
          </div>
        </CardBody>
      </Card>

      {PRODUCT_TYPE_GROUPS.filter((group) => (productsByType.get(group.key)?.length ?? 0) > 0).map((group) => (
        <ProductQuantityTable
          key={group.key}
          title={group.label}
          products={productsByType.get(group.key) ?? []}
          quantities={quantities}
          onQuantityChange={setQuantity}
        />
      ))}
      {products.length === 0 && (
        <p className="text-sm text-slate-400">{productsLoading ? "Đang tải danh sách hàng hoá..." : "Chưa có hàng hoá nào đặt được."}</p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-3 border-t border-slate-200 bg-white/95 px-1 py-3 backdrop-blur">
        <span className="text-sm text-slate-600">Đã chọn {filledIds.length} hàng</span>
        <Button type="button" onClick={handleSubmit} disabled={createOrder.isPending}>
          {createOrder.isPending ? "Đang lưu..." : "Tạo đơn hàng"}
        </Button>
      </div>

      {importOpen && (
        <Modal title="Nhập hàng hoá từ Excel" onClose={() => setImportOpen(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-600">
              Chọn file Excel theo đúng thứ tự cột trong file mẫu: Tên hàng hoá*, Số lượng* (cột có dấu * là bắt buộc phải
              điền). Số lượng trong file sẽ thay thế toàn bộ số lượng đang gõ trên form.
            </p>
            <Button type="button" variant="secondary" size="sm" className="self-start" onClick={downloadTemplate}>
              <Download size={14} />
              Tải file mẫu
            </Button>
            <input type="file" accept=".xlsx" onChange={handleImportFile} disabled={importing} />
            {importing && <p className="text-sm text-slate-400">Đang xử lý...</p>}
            {importResult && (
              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <p className="font-medium text-slate-700">Đã nhập {importResult.updated} hàng hoá vào đơn.</p>
                {importResult.errors.length > 0 && (
                  <div>
                    <p className="font-medium text-red-600">Bỏ qua {importResult.errors.length} dòng lỗi:</p>
                    <ul className="mt-1 list-disc pl-5 text-red-600">
                      {importResult.errors.map((message, index) => (
                        <li key={index}>{message}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <div className="mt-2 flex justify-end">
              <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>
                Đóng
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
