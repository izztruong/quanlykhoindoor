"use client";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/SearchSelect";
import { Select } from "@/components/ui/Select";
import { useProducts, useSuppliers, useWarehouses } from "@/hooks/useCatalog";
import { useCan } from "@/lib/permissions";
import { useCreateStockImport, useUpdateStockImport, type StockImportInput } from "@/hooks/useStockImports";
import { ApiError } from "@/lib/api-client";
import { nowForDatetimeLocal, toDatetimeLocal } from "@/lib/dateRange";
import { formatCurrency } from "@/lib/format";
import { withVat } from "@/lib/vat";
import type { AffectedCostCheck, StockImport } from "@/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";

const TYPE_OPTIONS = [
  { value: "PURCHASE", label: "Nhập mua" },
  { value: "OTHER", label: "Khác" },
];

const FORM_OPTIONS = [
  { value: "CASH", label: "Tiền mặt" },
  { value: "BANK_TRANSFER", label: "Chuyển khoản" },
  { value: "DEBT", label: "Ghi nợ" },
  { value: "OTHER", label: "Khác" },
];

const formSchema = z.object({
  type: z.string().min(1),
  transactionAt: z.string().min(1, "Chọn thời gian nhập"),
  form: z.string().min(1),
  warehouseId: z.string().min(1, "Chọn kho hàng"),
  supplierId: z.string().min(1, "Chọn nhà cung cấp"),
  note: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1, "Chọn hàng hoá"),
        quantity: z.number().positive("Số lượng phải > 0"),
        // Ô rỗng = null → không gửi, server lấy giá nhập theo NCC (chưa có thì 0). Người không có quyền xem giá
        // không thấy ô này, server cũng bỏ qua giá của họ.
        costPrice: z.number().nonnegative("Giá vốn phải ≥ 0").nullable(),
        // Ô rỗng = null (không VAT). Chốt vào dòng khi lưu — đổi VAT danh mục về sau không làm đổi phiếu này.
        vatPercent: z.number().min(0, "VAT phải ≥ 0").max(100, "VAT tối đa 100%").nullable(),
        note: z.string().optional(),
      }),
    )
    .min(1, "Cần ít nhất 1 hàng hoá"),
});

type FormValues = z.infer<typeof formSchema>;

/**
 * Form phiếu nhập kho, dùng cho cả tạo mới và sửa. Tách khỏi `StockTransactionForm` (phiếu xuất) vì
 * phiếu nhập đã khác hẳn: NCC bắt buộc trên đầu phiếu, không có khách hàng, không chọn trạng thái,
 * thời gian có giờ, và mỗi dòng có ghi chú riêng.
 */
export function StockImportForm({ existing }: { existing?: StockImport }) {
  const router = useRouter();
  const { user: currentUser, scopeAll, can } = useCan();
  // Giá nhập chỉ cho người có quyền "Giá theo NCC" — không có quyền thì form chỉ còn số lượng (server tự điền giá).
  const seePrices = can("SUPPLIER_PRICES", "VIEW");
  const { data: allWarehouses = [] } = useWarehouses();
  const { data: suppliers = [] } = useSuppliers();
  const { data: products = [] } = useProducts({ activeOnly: true });
  const createImport = useCreateStockImport();
  const updateImport = useUpdateStockImport(existing?.id ?? "");
  const [error, setError] = useState<string | null>(null);

  // Phạm vi SELF chỉ nhập được vào kho của quán mình (server lọc theo warehouse.shopUserId), nên ô
  // chọn kho bỏ hẳn kho quán khác thay vì để chọn rồi báo lỗi lúc Lưu.
  const warehouses = useMemo(
    () => (scopeAll ? allWarehouses : allWarehouses.filter((w) => w.shopUserId === currentUser?.id)),
    [allWarehouses, scopeAll, currentUser?.id],
  );

  const isEdit = Boolean(existing);
  const mutation = isEdit ? updateImport : createImport;

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: existing
      ? {
          type: existing.type,
          // toDatetimeLocal, KHÔNG cắt chuỗi ISO: cắt chuỗi làm mốc trừ mất 7 tiếng mỗi lần lưu, và
          // đây đúng là mốc kỳ của Check Cost.
          transactionAt: toDatetimeLocal(existing.transactionAt),
          form: existing.form,
          warehouseId: existing.warehouse.id,
          supplierId: existing.supplier?.id ?? "",
          note: existing.note ?? "",
          items: existing.items.map((it) => ({
            productId: it.productId,
            quantity: Number(it.quantity),
            costPrice: it.costPrice != null ? Number(it.costPrice) : null,
            // Gửi lại đúng số đã chốt: PUT tạo lại dòng, thiếu trường này là server điền VAT danh mục.
            vatPercent: it.vatPercent != null ? Number(it.vatPercent) : null,
            note: it.note ?? "",
          })),
        }
      : {
          type: "PURCHASE",
          transactionAt: nowForDatetimeLocal(),
          form: "CASH",
          warehouseId: "",
          supplierId: "",
          note: "",
          items: [{ productId: "", quantity: 1, costPrice: null, vatPercent: null, note: "" }],
        },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const items = watch("items");
  const warehouseId = watch("warehouseId");
  // Chỉ còn đúng một kho chọn được thì điền sẵn — quán nào cũng chỉ có một kho.
  if (!isEdit && !warehouseId && warehouses.length === 1) setValue("warehouseId", warehouses[0].id);
  const supplierId = watch("supplierId");
  const lineAmount = (it: FormValues["items"][number]) => (Number(it.quantity) || 0) * (Number(it.costPrice) || 0);
  // Dòng để trống giá sẽ do server điền theo NCC — tổng ở đây chỉ là số tạm của những dòng đã gõ giá.
  const hasBlankPrice = items.some((it) => it.costPrice == null);
  const total = items.reduce((sum, it) => sum + lineAmount(it), 0);
  const totalVat = items.reduce((sum, it) => sum + withVat(lineAmount(it), it.vatPercent), 0);

  // `products` chỉ có hàng đang dùng. Phiếu cũ có thể chứa hàng đã ngừng dùng, nên gộp hàng của phiếu
  // vào để ô chọn vẫn hiện đúng tên thay vì trông như trống (giá trị vẫn giữ, chỉ mất nhãn).
  const productOptions = useMemo<SearchSelectOption[]>(() => {
    const list = [...products];
    const known = new Set(list.map((p) => p.id));
    for (const it of existing?.items ?? []) {
      if (!known.has(it.productId)) {
        list.push(it.product);
        known.add(it.productId);
      }
    }
    return list.map((p) => ({ value: p.id, label: `${p.name} (${p.code})`, sublabel: p.unit?.name }));
  }, [products, existing]);

  /**
   * Đổi hàng trên một dòng: điền sẵn VAT danh mục. Giá KHÔNG tự điền nữa — để trống thì server lấy giá nhập
   * theo NCC lúc lưu (chưa có thì 0), gõ vào thì lấy đúng số gõ.
   */
  function pickProduct(index: number, productId: string) {
    // VAT điền sẵn theo danh mục (hoá đơn có lúc khác mức danh mục nên vẫn sửa tay được).
    const product = products.find((p) => p.id === productId);
    setValue(`items.${index}.vatPercent`, product?.vatPercent != null ? Number(product.vatPercent) : null);
  }

  function onSubmit(values: FormValues) {
    setError(null);
    const payload: StockImportInput = {
      ...values,
      // Chuỗi `datetime-local` không mang múi giờ, nên để server `z.coerce.date()` tự đọc là nó hiểu
      // theo giờ MÁY CHỦ (Render chạy UTC) → lệch 7 tiếng. Đổi ở trình duyệt, nơi biết giờ người dùng.
      transactionAt: new Date(values.transactionAt).toISOString(),
      // Giá trống → không gửi trường, server tra giá NCC. Không có quyền xem giá thì không gửi giá lẫn VAT
      // (họ không thấy hai ô đó — VAT để server lấy theo danh mục, PUT thì server giữ giá cũ).
      items: values.items.map(({ costPrice, vatPercent, ...it }) => ({
        ...it,
        ...(seePrices && costPrice != null ? { costPrice } : {}),
        ...(seePrices || isEdit ? { vatPercent } : {}),
        note: it.note || undefined,
      })),
    };

    mutation.mutate(payload as never, {
      onSuccess: (result: unknown) => {
        const affected = (result as { affectedCostChecks?: AffectedCostCheck[] }).affectedCostChecks ?? [];
        if (affected.length > 0) {
          alert(
            `Phiếu này nằm trong kỳ của ${affected.length} phiếu Check Cost đã chốt số liệu ` +
              `(${affected.map((cc) => cc.code).join(", ")}). Hãy tạo lại những phiếu đó để số liệu khớp.`,
          );
        }
        const id = (result as { id?: string }).id;
        router.replace(id ? `/stock/imports/${id}` : "/stock/imports");
      },
      onError: (err: unknown) => setError(err instanceof ApiError ? err.message : "Lưu phiếu thất bại"),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-800">{isEdit ? `Sửa phiếu nhập ${existing!.code}` : "Tạo phiếu nhập kho"}</h1>
        <p className="text-sm text-slate-500">
          Đây là nơi ghi hàng thực nhận về quán — kể cả hàng mua ngoài không qua đơn. Check Cost lấy cột &quot;Nhận trong
          kỳ&quot; từ chính các phiếu này.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Card>
          <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Loại phiếu</label>
              <Select {...register("type")}>
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-slate-400">Hàng chuyển giữa các quán dùng Phiếu điều chuyển, đừng gõ ở đây.</p>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Kho hàng</label>
              <Select {...register("warehouseId")} disabled={isEdit}>
                <option value="">Chọn kho hàng</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {w.shopUser ? ` — ${w.shopUser.name}` : ""}
                  </option>
                ))}
              </Select>
              {errors.warehouseId && <p className="text-xs text-red-600">{errors.warehouseId.message}</p>}
              {isEdit && <p className="text-xs text-slate-400">Không đổi được kho của phiếu đã lưu.</p>}
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Thời gian nhập</label>
              {/*
                Phải có GIỜ: mốc kỳ Check Cost (StockCheck.checkedAt) có cả giờ, nên phiếu để 00:00 sẽ
                rơi ra ngoài kỳ nếu quán kiểm đầu kỳ lúc 08:00 — sai số im lặng, không báo gì.
              */}
              <Input type="datetime-local" {...register("transactionAt")} />
              {errors.transactionAt && <p className="text-xs text-red-600">{errors.transactionAt.message}</p>}
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Nhà cung cấp</label>
              <Select {...register("supplierId")}>
                <option value="">Chọn nhà cung cấp</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              {errors.supplierId && <p className="text-xs text-red-600">{errors.supplierId.message}</p>}
              {/* CHỈ cảnh báo, không chặn: quán vẫn có lúc mua bánh lẻ mà không qua Đơn bánh. Nhưng nếu đợt
                  hàng này đã đi qua Đơn bánh thì phiếu nhập đã tự sinh — lập tay nữa là Check Cost tính
                  nhận hai lần, mà không có gì khác báo ra sai số đó. */}
              {suppliers.find((s) => s.id === supplierId)?.bakeryUserId && (
                <p className="text-xs text-amber-600">
                  NCC này là tiệm bánh: bánh đặt qua Order bánh đã tự sinh phiếu nhập khi quán nhận hàng. Chỉ lập tay cho bánh mua ngoài
                  Order bánh, nếu không Check Cost sẽ tính nhận hai lần.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-600">Hình thức</label>
              <Select {...register("form")}>
                {FORM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1 md:col-span-3">
              <label className="text-sm font-medium text-slate-600">Ghi chú</label>
              <Input {...register("note")} placeholder="Ghi chú (không bắt buộc)" />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Hàng hoá</CardTitle>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => append({ productId: "", quantity: 1, costPrice: null, vatPercent: null, note: "" })}
            >
              <Plus size={14} />
              Thêm dòng
            </Button>
          </CardHeader>
          <CardBody className="flex flex-col gap-3">
            {fields.map((field, index) => {
              return (
                <div
                  key={field.id}
                  className={`grid grid-cols-1 items-end gap-3 ${seePrices ? "md:grid-cols-[1fr_110px_130px_100px_1fr_40px]" : "md:grid-cols-[1fr_110px_1fr_40px]"}`}
                >
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-500">Hàng hoá</label>
                    <Controller
                      control={control}
                      name={`items.${index}.productId` as const}
                      render={({ field: productField }) => (
                        <SearchSelect
                          options={productOptions}
                          value={productField.value}
                          onChange={(productId) => {
                            productField.onChange(productId);
                            pickProduct(index, productId);
                          }}
                          placeholder="Gõ tên hoặc mã hàng..."
                          emptyText="Không có hàng nào khớp"
                          invalid={Boolean(errors.items?.[index]?.productId)}
                        />
                      )}
                    />
                    {errors.items?.[index]?.productId && (
                      <p className="text-xs text-red-600">{errors.items[index]?.productId?.message}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-500">Số lượng</label>
                    <Input type="number" step="0.01" {...register(`items.${index}.quantity` as const, { valueAsNumber: true })} />
                  </div>
                  {seePrices && (
                  <>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-500">Giá vốn</label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Trống = giá NCC"
                      {...register(`items.${index}.costPrice` as const, {
                        // Ô rỗng → null (server tra giá NCC), không phải NaN/0.
                        setValueAs: (v) => (v === "" || v == null ? null : Number(v)),
                      })}
                    />
                    {errors.items?.[index]?.costPrice && (
                      <p className="text-xs text-red-600">{errors.items[index]?.costPrice?.message}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-500">VAT (%)</label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0"
                      {...register(`items.${index}.vatPercent` as const, {
                        // Ô rỗng → null chứ không phải NaN (valueAsNumber) hay 0: rỗng nghĩa là "không VAT".
                        setValueAs: (v) => (v === "" || v == null ? null : Number(v)),
                      })}
                    />
                    {errors.items?.[index]?.vatPercent && (
                      <p className="text-xs text-red-600">{errors.items[index]?.vatPercent?.message}</p>
                    )}
                  </div>
                  </>
                  )}
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-500">Ghi chú dòng</label>
                    <Input {...register(`items.${index}.note` as const)} placeholder="(không bắt buộc)" />
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    disabled={fields.length <= 1}
                    className="mb-1 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
            {errors.items?.message && <p className="text-xs text-red-600">{errors.items.message}</p>}
            {seePrices ? (
              <div className="flex flex-col items-end gap-1 text-sm text-slate-600">
                <div>
                  Tổng tiền vốn: <span className="ml-2 font-semibold text-slate-800">{formatCurrency(total)}</span>
                  <span className="mx-3 text-slate-300">|</span>
                  Tổng tiền có VAT: <span className="ml-2 font-semibold text-slate-800">{formatCurrency(totalVat)}</span>
                </div>
                {hasBlankPrice && (
                  <p className="text-xs text-slate-400">Dòng để trống giá sẽ lấy giá nhập theo NCC khi lưu (chưa có giá thì 0) — chưa tính vào tổng.</p>
                )}
              </div>
            ) : (
              <p className="text-right text-xs text-slate-400">Chỉ cần nhập số lượng — giá vốn tự lấy theo bảng giá NCC.</p>
            )}
          </CardBody>
        </Card>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => router.back()}>
            Huỷ
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {isEdit ? "Lưu thay đổi" : "Tạo phiếu"}
          </Button>
        </div>
      </form>
    </div>
  );
}
