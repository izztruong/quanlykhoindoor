-- Phiếu điều chuyển có bước quán NHẬN xác nhận số lượng: PENDING (quán gửi đã lập) → COMPLETED (quán nhận
-- đã xác nhận SL thực nhận). Check Cost chỉ đọc phiếu COMPLETED và dùng SL NHẬN cho cả hai bên.

-- CreateEnum
CREATE TYPE "MaterialTransferStatus" AS ENUM ('PENDING', 'COMPLETED');

-- AlterEnum (PostgreSQL 12+ cho thêm nhiều giá trị trong một migration; không dùng giá trị mới ở đây)
ALTER TYPE "NotificationType" ADD VALUE 'MATERIAL_TRANSFER_CREATED';
ALTER TYPE "NotificationType" ADD VALUE 'MATERIAL_TRANSFER_RECEIVED';

-- AlterTable
ALTER TABLE "MaterialTransfer" ADD COLUMN     "receivedAt" TIMESTAMP(3),
ADD COLUMN     "receivedById" TEXT,
ADD COLUMN     "status" "MaterialTransferStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "MaterialTransferFinishedItem" ADD COLUMN     "receivedQuantity" DECIMAL(18,3);

-- AlterTable
ALTER TABLE "MaterialTransferItem" ADD COLUMN     "receivedLooseQuantity" DECIMAL(18,3),
ADD COLUMN     "receivedWholeQuantity" DECIMAL(18,3);

-- CreateIndex
CREATE INDEX "MaterialTransfer_status_idx" ON "MaterialTransfer"("status");

-- AddForeignKey
ALTER TABLE "MaterialTransfer" ADD CONSTRAINT "MaterialTransfer_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Dữ liệu cũ: mọi phiếu có từ trước luồng mới coi như ĐÃ NHẬN đúng bằng số gửi — Check Cost (nay chỉ đọc
-- COMPLETED + SL nhận) cho ra đúng số như trước. receivedById để trống: không ai bấm xác nhận thật.
UPDATE "MaterialTransfer" SET "status" = 'COMPLETED', "receivedAt" = "transferAt";
UPDATE "MaterialTransferItem" SET "receivedWholeQuantity" = "wholeQuantity", "receivedLooseQuantity" = "looseQuantity";
UPDATE "MaterialTransferFinishedItem" SET "receivedQuantity" = "quantity";
