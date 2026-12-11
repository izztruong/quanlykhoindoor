import type { Product } from "@/types";
import { ItemAdder } from "./ItemAdder";

/** Thêm dòng hàng hoá vào form nhiều dòng — tìm trong tấm trượt, xem chú thích `ItemAdder`. */
export function ProductAdder({ products, selectedIds, onAdd }: {
  products: Product[]; selectedIds: Set<string>; onAdd: (p: Product) => void;
}) {
  return (
    <ItemAdder
      items={products}
      selectedIds={selectedIds}
      onAdd={onAdd}
      placeholder="Thêm hàng hoá: tìm mã hoặc tên"
      title="Thêm hàng hoá"
      noun="hàng hoá"
      subtitle={(p) => `${p.code} · ${p.unit.name}`}
    />
  );
}
