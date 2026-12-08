-- CreateEnum
CREATE TYPE "InternalOrderStatus" AS ENUM ('ORDERED', 'CONFIRMED', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "StockImport" ADD COLUMN     "internalOrderId" TEXT;

-- CreateTable
CREATE TABLE "InternalOrderPair" (
    "id" TEXT NOT NULL,
    "finishedGoodItemId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InternalOrderPair_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InternalOrder" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "InternalOrderStatus" NOT NULL DEFAULT 'ORDERED',
    "buyerUserId" TEXT NOT NULL,
    "sellerUserId" TEXT NOT NULL,
    "deliveryOn" DATE NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "receivedById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "InternalOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InternalOrderItem" (
    "id" TEXT NOT NULL,
    "internalOrderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "finishedGoodItemId" TEXT NOT NULL,
    "orderedQty" DECIMAL(18,3) NOT NULL,
    "confirmedQty" DECIMAL(18,3),
    "receivedQty" DECIMAL(18,3),
    "unitPrice" DECIMAL(18,2),
    "note" TEXT,

    CONSTRAINT "InternalOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InternalOrderPair_finishedGoodItemId_key" ON "InternalOrderPair"("finishedGoodItemId");

-- CreateIndex
CREATE UNIQUE INDEX "InternalOrderPair_productId_key" ON "InternalOrderPair"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "InternalOrder_code_key" ON "InternalOrder"("code");

-- CreateIndex
CREATE INDEX "InternalOrder_buyerUserId_createdAt_idx" ON "InternalOrder"("buyerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "InternalOrder_sellerUserId_status_idx" ON "InternalOrder"("sellerUserId", "status");

-- CreateIndex
CREATE INDEX "InternalOrder_status_receivedAt_idx" ON "InternalOrder"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "InternalOrderItem_productId_idx" ON "InternalOrderItem"("productId");

-- CreateIndex
CREATE INDEX "InternalOrderItem_finishedGoodItemId_idx" ON "InternalOrderItem"("finishedGoodItemId");

-- CreateIndex
CREATE UNIQUE INDEX "InternalOrderItem_internalOrderId_productId_key" ON "InternalOrderItem"("internalOrderId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "StockImport_internalOrderId_key" ON "StockImport"("internalOrderId");

-- AddForeignKey
ALTER TABLE "StockImport" ADD CONSTRAINT "StockImport_internalOrderId_fkey" FOREIGN KEY ("internalOrderId") REFERENCES "InternalOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrderPair" ADD CONSTRAINT "InternalOrderPair_finishedGoodItemId_fkey" FOREIGN KEY ("finishedGoodItemId") REFERENCES "FinishedGoodItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrderPair" ADD CONSTRAINT "InternalOrderPair_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrder" ADD CONSTRAINT "InternalOrder_buyerUserId_fkey" FOREIGN KEY ("buyerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrder" ADD CONSTRAINT "InternalOrder_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrder" ADD CONSTRAINT "InternalOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrder" ADD CONSTRAINT "InternalOrder_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrder" ADD CONSTRAINT "InternalOrder_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrder" ADD CONSTRAINT "InternalOrder_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrderItem" ADD CONSTRAINT "InternalOrderItem_internalOrderId_fkey" FOREIGN KEY ("internalOrderId") REFERENCES "InternalOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrderItem" ADD CONSTRAINT "InternalOrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalOrderItem" ADD CONSTRAINT "InternalOrderItem_finishedGoodItemId_fkey" FOREIGN KEY ("finishedGoodItemId") REFERENCES "FinishedGoodItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

