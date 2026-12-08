import { InvoiceProcessingDetailClient } from "@/components/invoiceProcessing/InvoiceProcessingDetailClient";

export default async function InvoiceProcessingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InvoiceProcessingDetailClient id={id} />;
}
