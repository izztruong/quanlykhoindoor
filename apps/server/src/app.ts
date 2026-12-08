import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { requireAuth } from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { authRouter } from "./modules/auth/auth.routes";
import { bakeryCostChecksRouter } from "./modules/costChecks/bakeryCostChecks.routes";
import { costChecksRouter } from "./modules/costChecks/costChecks.routes";
import { costCheckSourcesRouter } from "./modules/costCheckSources/costCheckSources.routes";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes";
import { deadlinesRouter } from "./modules/deadlines/deadlines.routes";
import { expenseProposalsRouter } from "./modules/expenseProposals/expenseProposals.routes";
import { finishedGoodItemsRouter } from "./modules/finishedGoodItems/finishedGoodItems.routes";
import {
  finishedGoodItemMenuScopeRouter,
  finishedGoodMenusRouter,
} from "./modules/finishedGoodMenus/finishedGoodMenus.routes";
import { finishedGoodItemPriceSyncRouter, finishedGoodPricesRouter } from "./modules/finishedGoodPrices/finishedGoodPrices.routes";
import { finishedGoodRecipesRouter } from "./modules/finishedGoodRecipes/finishedGoodRecipes.routes";
import { googleAuthRouter } from "./modules/googleAuth/googleAuth.routes";
import { materialTransfersRouter } from "./modules/materialTransfers/materialTransfers.routes";
import { materialWasteRouter } from "./modules/materialWaste/materialWaste.routes";
import { mcpRouter } from "./modules/mcp/mcp.routes";
import { mcpTokensRouter } from "./modules/mcpTokens/mcpTokens.routes";
import { productGroupsRouter } from "./modules/productGroups/productGroups.routes";
import { productsRouter } from "./modules/products/products.routes";
import { productMenuScopeRouter, productShopsRouter } from "./modules/productShops/productShops.routes";
import { posItemMappingsRouter } from "./modules/posItemMappings/posItemMappings.routes";
import { bakeryOrdersRouter } from "./modules/bakeryOrders/bakeryOrders.routes";
import { internalOrderPairsRouter, internalOrdersRouter } from "./modules/internalOrders/internalOrders.routes";
import { bakerySalesRouter } from "./modules/bakerySales/bakerySales.routes";
import { posSalesRouter } from "./modules/posSales/posSales.routes";
import { productSupplierPricesRouter } from "./modules/productSupplierPrices/productSupplierPrices.routes";
import { shiftDefinitionsRouter } from "./modules/shiftDefinitions/shiftDefinitions.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { profileRouter } from "./modules/profile/profile.routes";
import { otherExpensesRouter } from "./modules/otherExpenses/otherExpenses.routes";
import { reorderThresholdsRouter } from "./modules/reorderThresholds/reorderThresholds.routes";
import { invoiceProcessingRouter } from "./modules/invoiceProcessing/invoiceProcessing.routes";
import { purchaseSummaryRouter } from "./modules/purchaseSummary/purchaseSummary.routes";
import { rolesRouter } from "./modules/roles/roles.routes";
import { salesOrdersRouter } from "./modules/salesOrders/salesOrders.routes";
import { shiftExpensesRouter } from "./modules/shiftExpenses/shiftExpenses.routes";
import { stockChecksRouter } from "./modules/stockChecks/stockChecks.routes";
import { stockImportsRouter } from "./modules/stockImports/stockImports.routes";
import { suppliersRouter } from "./modules/suppliers/suppliers.routes";
import { unitsRouter } from "./modules/units/units.routes";
import { usersRouter } from "./modules/users/users.routes";
import { warehousesRouter } from "./modules/warehouses/warehouses.routes";

export const app = express();

// Tin đúng MỘT tầng proxy đứng ngay trước app (load balancer của Render, hoặc nginx nếu chạy VPS)
// để req.ip là IP thật của người gọi. Thiếu dòng này thì req.ip là IP của chính proxy, nên rate
// limit đăng nhập (khoá theo IP) gộp mọi quán làm một: một quán gõ sai 10 lần là khoá đăng nhập
// của cả chuỗi 15 phút.
//
// Cố ý là số 1 chứ không phải `true`: `true` tin cả chuỗi X-Forwarded-For, mà phần đầu chuỗi do
// client tự điền — mỗi lần gửi một IP giả là lách được rate limit. Với 1, Express chỉ lấy địa chỉ
// do proxy tự ghi thêm vào cuối chuỗi, client không sửa được. Đổi lại, app phải chỉ nhận request
// đi qua proxy: nếu chạy VPS thì không mở cổng 4000 ra internet.
app.set("trust proxy", 1);

app.use(cors({ origin: env.webOrigin, credentials: true }));
// Default 100kb limit is too small for bulk imports (e.g. ~1000 product rows).
app.use(express.json({ limit: "10mb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.use("/api/auth/google", googleAuthRouter);
app.use("/api/auth", authRouter);

// MCP connector cho Claude trên web: NGOÀI /api nên không qua requireAuth — xác thực bằng McpToken
// (header Bearer), mỗi token chỉ gọi được các tool được cấp. Xem modules/mcp/mcp.routes.ts.
app.use("/mcp", mcpRouter);

// Everything below requires an authenticated session.
app.use("/api", requireAuth);

// Phân quyền nằm trong từng router: mỗi route gắn requirePermission("RESOURCE") (xem
// modules/roles/permissions.ts), dữ liệu gắn với quán thu hẹp thêm qua ownerWhere/assertOwner.
// Ngoại lệ có chủ đích: GET danh mục tra cứu (kho, hàng hoá, khách hàng, đơn vị, nhóm, NCC, đồ thành
// phẩm, tồn kho, hạn nộp) chỉ cần đăng nhập, vì form tạo đơn/phiếu của quán phải đọc chúng.
app.use("/api/warehouses", warehousesRouter);
// menuScope tiếp quản GET / (lọc theo danh sách hàng hoá của quán); phần còn lại rơi xuống crudFactory.
app.use("/api/products", productMenuScopeRouter);
app.use("/api/products", productsRouter);
app.use("/api/product-shops", productShopsRouter);
// Ba router chồng nhau trên cùng path, THỨ TỰ CÓ NGHĨA — mỗi lớp tiếp quản hẳn vài route rồi để
// phần còn lại rơi xuống lớp sau:
//  1. menuScope — GET /       : lọc danh mục theo menu của quán
//  2. priceSync — PUT /:id, POST /bulk-import : mốc giá và cột giá hiện hành trong cùng transaction
//  3. crud      — phần còn lại: GET /:id, POST /, DELETE /:id
app.use("/api/finished-good-items", finishedGoodItemMenuScopeRouter);
app.use("/api/finished-good-items", finishedGoodItemPriceSyncRouter);
app.use("/api/finished-good-items", finishedGoodItemsRouter);
app.use("/api/finished-good-menus", finishedGoodMenusRouter);
app.use("/api/reorder-thresholds", reorderThresholdsRouter);
app.use("/api/deadlines", deadlinesRouter);
app.use("/api/shift-definitions", shiftDefinitionsRouter);
app.use("/api/pos-sales", posSalesRouter);
app.use("/api/bakery-sales", bakerySalesRouter);
app.use("/api/pos-item-mappings", posItemMappingsRouter);
app.use("/api/product-groups", productGroupsRouter);
app.use("/api/units", unitsRouter);
app.use("/api/suppliers", suppliersRouter);

app.use("/api/sales-orders", salesOrdersRouter);
app.use("/api/bakery-orders", bakeryOrdersRouter);
app.use("/api/internal-orders", internalOrdersRouter);
app.use("/api/internal-order-pairs", internalOrderPairsRouter);
app.use("/api/stock-checks", stockChecksRouter);
app.use("/api/material-waste", materialWasteRouter);
app.use("/api/shift-expenses", shiftExpensesRouter);
app.use("/api/expense-proposals", expenseProposalsRouter);
app.use("/api/other-expenses", otherExpensesRouter);
app.use("/api/dashboard", dashboardRouter);

app.use("/api/stock-imports", stockImportsRouter);
app.use("/api/product-supplier-prices", productSupplierPricesRouter);
app.use("/api/finished-good-recipes", finishedGoodRecipesRouter);
app.use("/api/finished-good-prices", finishedGoodPricesRouter);
app.use("/api/cost-checks", costChecksRouter);
app.use("/api/bakery-cost-checks", bakeryCostChecksRouter);
app.use("/api/cost-check-sources", costCheckSourcesRouter);
app.use("/api/material-transfers", materialTransfersRouter);
app.use("/api/invoice-processings", invoiceProcessingRouter);
// Đường cũ giữ nguyên để web không phải sửa — nhóm báo cáo Kiểm toán đã bỏ, chỉ còn Tổng hợp đặt NCC.
app.use("/api/reports/purchase-summary", purchaseSummaryRouter);
app.use("/api/users", usersRouter);
app.use("/api/roles", rolesRouter);
app.use("/api/mcp-tokens", mcpTokensRouter);
// Tự sửa tài khoản của chính mình — chỉ cần đăng nhập.
app.use("/api/profile", profileRouter);
// Thông báo của chính mình — chỉ cần đăng nhập, mọi truy vấn lọc cứng theo req.user.id.
app.use("/api/notifications", notificationsRouter);

app.use(notFoundHandler);
app.use(errorHandler);
