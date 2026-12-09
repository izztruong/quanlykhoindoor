-- Loại chi cho sổ "Chi ngoài" (9 loại cố định). Cột NOT NULL DEFAULT 'KHAC': PostgreSQL tự điền "Khác" cho
-- MỌI khoản chi đã có — đúng yêu cầu người dùng (họ sẽ tự sửa lại loại sau). App cũ không gửi loại thì
-- khoản chi mới cũng rơi về KHAC.

-- CreateEnum
CREATE TYPE "OtherExpenseCategory" AS ENUM ('MAT_BANG', 'DIEN_NUOC_INTERNET', 'NVL_BANH_NGOT', 'NVL_TRA', 'NVL_DAV', 'NVL_NHA_HANG', 'DAU_TU', 'MARKETING', 'KHAC');

-- AlterTable
ALTER TABLE "OtherExpense" ADD COLUMN     "category" "OtherExpenseCategory" NOT NULL DEFAULT 'KHAC';

-- CreateIndex
CREATE INDEX "OtherExpense_category_spentAt_idx" ON "OtherExpense"("category", "spentAt");
