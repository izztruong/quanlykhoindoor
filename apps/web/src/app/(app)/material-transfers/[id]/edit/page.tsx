"use client";

import { MaterialTransferFormClient } from "@/components/materialTransfers/MaterialTransferFormClient";
import { Card, CardBody } from "@/components/ui/Card";
import { useMaterialTransfer } from "@/hooks/useMaterialTransfers";
import { use } from "react";

export default function EditMaterialTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: transfer, isLoading } = useMaterialTransfer(id);

  if (isLoading) return <p className="text-slate-400">Đang tải...</p>;

  if (!transfer) {
    return (
      <Card>
        <CardBody className="text-sm text-slate-500">Không tìm thấy phiếu điều chuyển.</CardBody>
      </Card>
    );
  }

  // Phiếu đã hoàn thành thì số gửi đã chốt (server trả 409) — chỉ còn "Sửa số nhận" ở trang chi tiết.
  if (transfer.status === "COMPLETED") {
    return (
      <Card>
        <CardBody className="text-sm text-slate-500">
          Phiếu {transfer.code} đã hoàn thành nên không sửa được số gửi. Admin/kế toán sửa số nhận ở trang chi tiết phiếu.
        </CardBody>
      </Card>
    );
  }

  return <MaterialTransferFormClient existing={transfer} />;
}
