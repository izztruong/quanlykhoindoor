import { InternalOrderDetailClient } from "@/components/internalOrders/InternalOrderDetailClient";

export default async function InternalOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InternalOrderDetailClient id={id} />;
}
