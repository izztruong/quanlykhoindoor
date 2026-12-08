-- CreateTable
CREATE TABLE "MaterialTransferFinishedItem" (
    "id" TEXT NOT NULL,
    "materialTransferId" TEXT NOT NULL,
    "finishedGoodItemId" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "note" TEXT,

    CONSTRAINT "MaterialTransferFinishedItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MaterialTransferFinishedItem_finishedGoodItemId_idx" ON "MaterialTransferFinishedItem"("finishedGoodItemId");

-- CreateIndex
CREATE UNIQUE INDEX "MaterialTransferFinishedItem_materialTransferId_finishedGoo_key" ON "MaterialTransferFinishedItem"("materialTransferId", "finishedGoodItemId");

-- AddForeignKey
ALTER TABLE "MaterialTransferFinishedItem" ADD CONSTRAINT "MaterialTransferFinishedItem_materialTransferId_fkey" FOREIGN KEY ("materialTransferId") REFERENCES "MaterialTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialTransferFinishedItem" ADD CONSTRAINT "MaterialTransferFinishedItem_finishedGoodItemId_fkey" FOREIGN KEY ("finishedGoodItemId") REFERENCES "FinishedGoodItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

