-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isHouseholdBusiness" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "InvoiceProcessing" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fromAt" TIMESTAMP(3) NOT NULL,
    "toAt" TIMESTAMP(3) NOT NULL,
    "customerInvoiceTotal" DECIMAL(18,2),
    "hkdVatPercent" DECIMAL(5,2),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceProcessing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceProcessingSupplierLine" (
    "id" TEXT NOT NULL,
    "invoiceProcessingId" TEXT NOT NULL,
    "supplierId" TEXT,
    "shopUserId" TEXT NOT NULL,
    "systemAmount" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "vatPercent" DECIMAL(5,2),

    CONSTRAINT "InvoiceProcessingSupplierLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceProcessingShopLine" (
    "id" TEXT NOT NULL,
    "invoiceProcessingId" TEXT NOT NULL,
    "shopUserId" TEXT NOT NULL,
    "issuedAmount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "InvoiceProcessingShopLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceProcessing_code_key" ON "InvoiceProcessing"("code");

-- CreateIndex
CREATE INDEX "InvoiceProcessing_createdAt_idx" ON "InvoiceProcessing"("createdAt");

-- CreateIndex
CREATE INDEX "InvoiceProcessingSupplierLine_invoiceProcessingId_idx" ON "InvoiceProcessingSupplierLine"("invoiceProcessingId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceProcessingShopLine_invoiceProcessingId_shopUserId_key" ON "InvoiceProcessingShopLine"("invoiceProcessingId", "shopUserId");

-- AddForeignKey
ALTER TABLE "InvoiceProcessing" ADD CONSTRAINT "InvoiceProcessing_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceProcessingSupplierLine" ADD CONSTRAINT "InvoiceProcessingSupplierLine_invoiceProcessingId_fkey" FOREIGN KEY ("invoiceProcessingId") REFERENCES "InvoiceProcessing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceProcessingSupplierLine" ADD CONSTRAINT "InvoiceProcessingSupplierLine_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceProcessingSupplierLine" ADD CONSTRAINT "InvoiceProcessingSupplierLine_shopUserId_fkey" FOREIGN KEY ("shopUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceProcessingShopLine" ADD CONSTRAINT "InvoiceProcessingShopLine_invoiceProcessingId_fkey" FOREIGN KEY ("invoiceProcessingId") REFERENCES "InvoiceProcessing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceProcessingShopLine" ADD CONSTRAINT "InvoiceProcessingShopLine_shopUserId_fkey" FOREIGN KEY ("shopUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

