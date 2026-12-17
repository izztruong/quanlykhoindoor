-- Giá xuất CHỐT vào từng dòng phiếu nhập kho. Trước đây giá xuất đọc thẳng "Product"."costPrice" lúc xem, nên
-- dòng cũ chốt theo giá hàng hoá lúc chạy migration: số đang hiển thị không đổi.
-- Không DEFAULT: đường ghi nào quên giá xuất phải lỗi ngay, không âm thầm ghi 0.

-- AlterTable
ALTER TABLE "StockImportItem" ADD COLUMN     "exportPrice" DECIMAL(18,2);

UPDATE "StockImportItem" AS i
SET "exportPrice" = p."costPrice"
FROM "Product" AS p
WHERE p."id" = i."productId";

ALTER TABLE "StockImportItem" ALTER COLUMN "exportPrice" SET NOT NULL;
