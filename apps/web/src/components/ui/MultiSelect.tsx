"use client";

import { cn } from "@/lib/cn";
import { fold, matchesAllTerms } from "@/lib/textSearch";
import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export interface MultiSelectOption {
  value: string;
  label: string;
  /** Dòng phụ in nhỏ dưới nhãn (vd tên quán dưới tên kho). */
  sublabel?: string;
}

interface Props {
  options: MultiSelectOption[];
  value: string[];
  onChange: (value: string[]) => void;
  /** Nhãn khi chưa tích gì — cũng là dòng đầu danh sách để bỏ chọn hết (vd "Tất cả quán"). */
  allLabel: string;
  /** Đơn vị khi tích từ 3 mục trở lên: "3 quán", "4 kho". */
  unit?: string;
}

/** Từ bấy nhiêu dòng trở lên thì hiện ô tìm. */
const SEARCH_THRESHOLD = 8;

/**
 * Ô lọc chọn NHIỀU giá trị — trông y như `Select`, mở ra là danh sách tên kèm ô tích bên phải.
 * Không tích gì = tất cả. Trang dùng nó giữ lựa chọn dạng chuỗi `"a,b"` (URL và tham số API, xem
 * `server/src/utils/idList.ts`); đổi qua lại bằng `splitIds`/`joinIds` bên dưới.
 */
export function MultiSelect({ options, value, onChange, allLabel, unit = "quán" }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = new Set(value);
  const selectedOptions = options.filter((option) => selected.has(option.value));
  const buttonText =
    selectedOptions.length === 0
      ? allLabel
      : selectedOptions.length <= 2
        ? selectedOptions.map((option) => option.label).join(", ")
        : `${selectedOptions.length} ${unit}`;

  const indexed = useMemo(
    () => options.map((option) => ({ ...option, haystack: fold(`${option.label} ${option.sublabel ?? ""}`) })),
    [options],
  );
  const visible = query.trim() ? indexed.filter((option) => matchesAllTerms(option.haystack, query)) : indexed;
  const showSearch = options.length >= SEARCH_THRESHOLD;

  // Bấm ra ngoài hoặc Esc thì đóng — như một dropdown thường.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle(id: string) {
    // Giữ thứ tự theo danh sách, để chuỗi trên URL không đổi chỉ vì tích theo thứ tự khác.
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(options.filter((option) => next.has(option.value)).map((option) => option.value));
  }

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        title={selectedOptions.map((option) => option.label).join(", ") || undefined}
        onClick={() => {
          setQuery("");
          setOpen((o) => !o);
        }}
        className={cn(
          "ui-select-chevron h-10 w-full cursor-pointer truncate rounded-lg border border-slate-200 bg-white pr-9 pl-3 text-left text-sm shadow-xs transition-colors",
          "hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10",
          selectedOptions.length === 0 ? "text-slate-800" : "font-medium text-indigo-700",
        )}
      >
        {buttonText}
      </button>

      {open && (
        <div className="absolute top-full left-0 z-50 mt-1 w-max min-w-full max-w-sm overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          {showSearch && (
            <div className="border-b border-slate-100 p-2">
              <input
                type="text"
                autoFocus
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm…"
                className="h-8 w-full rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
          <div role="listbox" aria-multiselectable="true" className="max-h-72 overflow-y-auto p-1">
            {!query.trim() && (
              <OptionRow label={allLabel} checked={value.length === 0} onClick={() => onChange([])} />
            )}
            {visible.map((option) => (
              <OptionRow
                key={option.value}
                label={option.label}
                sublabel={option.sublabel}
                checked={selected.has(option.value)}
                onClick={() => toggle(option.value)}
              />
            ))}
            {visible.length === 0 && <div className="px-3 py-4 text-center text-sm text-slate-400">Không có kết quả khớp</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function OptionRow({ label, sublabel, checked, onClick }: { label: string; sublabel?: string; checked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={checked}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-md px-3 py-1.5 text-left text-sm hover:bg-slate-50",
        checked ? "font-medium text-indigo-700" : "text-slate-700",
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        {sublabel && <span className="truncate text-xs font-normal text-slate-400">{sublabel}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded border",
          checked ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white",
        )}
      >
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** `"a,b"` → `["a","b"]` (chuỗi rỗng → mảng rỗng). */
export function splitIds(raw: string): string[] {
  return raw.split(",").filter(Boolean);
}

/** `["a","b"]` → `"a,b"`. */
export function joinIds(ids: string[]): string {
  return ids.join(",");
}
