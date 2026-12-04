-- Check Cost tách ĐAV và Bánh.
-- Loại hàng hoá mới "Đồ ăn vặt": nguồn của Chi phí ĐAV (hàng loại BANH giờ là Chi phí bánh).
ALTER TYPE "ProductType" ADD VALUE 'DO_AN_VAT';

-- Nhóm món mới "Bánh": nguồn của doanh thu bánh (trước đây bánh bán ra nằm chung nhóm DAV).
ALTER TYPE "FinishedGoodCategory" ADD VALUE 'BANH';

-- Khuyến mãi bánh nhập tay lúc lập phiếu, cạnh discountTra/discountDav.
ALTER TABLE "CostCheck" ADD COLUMN "discountBanh" DECIMAL(18,2);
