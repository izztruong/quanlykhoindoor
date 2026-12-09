"use client";

import { CatalogPage } from "@/components/catalog/CatalogPage";
import { SimpleCodeNameExcelActions } from "@/components/catalog/SimpleCodeNameExcelActions";
import { useProductGroups } from "@/hooks/useCatalog";
import type { ProductGroup } from "@/types";
import type { ColumnDef } from "@tanstack/react-table";

const columns: ColumnDef<ProductGroup>[] = [
  { header: "Mã nhóm", accessorKey: "code" },
  { header: "Tên nhóm", accessorKey: "name" },
];

export default function ProductGroupsPage() {
  const { data: productGroups = [] } = useProductGroups();

  return (
    <CatalogPage<ProductGroup>
      title="Nhóm hàng hoá"
      resource="PRODUCT_GROUPS"
      description="Phân nhóm hàng hoá để lọc và báo cáo."
      endpoint="/product-groups"
      queryKey="product-groups"
      columns={columns}
      fields={[
        { name: "code", label: "Mã nhóm", required: true },
        { name: "name", label: "Tên nhóm", required: true },
      ]}
      headerExtra={({ search }) => (
        <SimpleCodeNameExcelActions
          entityLabel="nhóm hàng hoá"
          codeLabel="Mã nhóm"
          nameLabel="Tên nhóm"
          endpoint="/product-groups"
          queryKey="product-groups"
          items={productGroups}
          fileBaseName="nhom-hang-hoa"
          search={search}
        />
      )}
    />
  );
}
