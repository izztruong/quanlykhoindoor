# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Phần mềm quản lý kho cho chuỗi quán cà phê. Giao diện và mọi thông báo cho người dùng đều bằng tiếng Việt.

## Stack

| Tầng | Công nghệ |
|---|---|
| Web | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind · TanStack Query + Table · react-hook-form + Zod · ExcelJS |
| Mobile | Expo SDK 57 · expo-router · React Native 0.86 · TanStack Query · expo-notifications (thông báo đẩy) — không làm Excel |
| API | Express 5 · TypeScript chạy trực tiếp qua `tsx` (không build) · Zod · JWT + bcrypt |
| DB | PostgreSQL 16 · Prisma 7 với adapter `@prisma/adapter-pg` |
| Hạ tầng | Production: VPS (web + API + PostgreSQL + Caddy, `deploy/`) · staging: Render + Neon · Docker Compose cho local |

Monorepo nhưng **không dùng npm workspaces** — mỗi app tự `npm install` trong thư mục của nó.

## Cấu trúc thư mục

```
apps/server/src
  modules/<tên>/     routes + schemas + service của một nghiệp vụ
  utils/             crudFactory, deadlines, costCheckImpact, codeGenerator, tareWeight, pagination
  config/            env.ts, db.ts (Prisma client)
  middleware/        auth.ts (requireAuth, requirePermission, ownerWhere/assertOwner), error.ts
  generated/prisma   Prisma client sinh ra — gitignore
apps/server/prisma   schema.prisma, migrations/, seed.ts

apps/web/src
  app/(app)/         các trang sau đăng nhập
  app/print/         trang in, layout riêng
  components/        nhóm theo nghiệp vụ, cộng components/ui (Button, Input, Select, Modal…)
  hooks/             bọc TanStack Query quanh api-client
  lib/               api-client, format, dateRange, excelExport, query-client
  types/index.ts     kiểu dùng chung, khớp payload API
  proxy.ts           middleware Next 16 — hiện chỉ pass-through

apps/mobile
  app/               expo-router: (tabs)/ gồm 3 tab + các màn stack theo nghiệp vụ
  src/               components/ · hooks/ · lib/ · types/ — types, format, hook phần lớn chép từ web
```

## Lệnh

```bash
docker compose up -d              # PostgreSQL (container kho_postgres, db kho_db)
npm run dev                       # gốc: chạy song song server + web

# apps/server
npm run dev                       # tsx watch, cổng 4000 — dùng DATABASE_URL trong .env (kho_db)
npm run dev:copy                  # cùng server nhưng trỏ vào bản copy dữ liệu production (xem dưới)
npm run typecheck
npm run prisma:migrate            # migrate dev
npm run prisma:seed
npx prisma generate

# apps/web
npm run dev                       # cổng 3000
npm run build
npm run lint
npx tsc --noEmit

# apps/mobile
npm start                         # Expo; quét QR bằng Expo Go, tự gọi API qua IP LAN của máy dev
npm run typecheck
npx expo export --platform android   # bundle thử — bắt lỗi import mà typecheck bỏ sót
```

### App mobile — năm cái bẫy

- **Thông báo đẩy không chạy trong Expo Go trên Android** (từ SDK 53). Phải dựng development build
  (`eas build --profile development`); code tự bỏ qua đăng ký push khi chạy trong Expo Go. Từ SDK 57
  chỉ cần **nạp** `expo-notifications` trong Expo Go là app vỡ ngay lúc mở — không bao giờ `import` nó
  trực tiếp; luôn lấy `Notifications` qua `src/lib/pushNotifications.ts` (tự thay bằng bản giả trong Expo Go).
- **`expo start` chạy lâu sẽ sinh sai `.expo/types/router.d.ts`**: thêm màn mới trong lúc nó đang chạy
  thì typecheck báo route không tồn tại, thậm chí nhận nhầm file trong `src/` thành route. Không phải
  lỗi code — khởi động lại `expo start`, hoặc `npx expo customize tsconfig.json` để sinh lại.
- **Google Sign-In: mỗi SHA-1 cần một OAuth client Android riêng** trong project `indoor`
  (`114883841138`, cùng project với Web Client ID ở `eas.json`), tên gói `com.indoor.quanlykho`. Một
  client chỉ chứa được một SHA-1 và chúng cộng dồn, nên **CH Play, khoá tải lên và từng keystore EAS
  là từng client khác nhau** — CH Play ký lại app bằng khoá riêng của Google (Play Console → *App
  integrity*), khác hẳn keystore EAS. Thiếu client khớp thì Play services trả `DEVELOPER_ERROR`
  (**mã 10**) ngay trên máy, chưa gọi tới server, nên đừng đi dò `GOOGLE_CLIENT_ID` của Render. Sửa
  xong không phải build lại, chỉ buộc dừng app rồi mở lại. `google-services.json` thuộc project
  Firebase khác (`327851061860`) là **bình thường**: app truyền thẳng Web Client ID khi
  `GoogleSignin.configure`, không đọc client trong file đó.
  **Và project Firebase đó (`indoor-7322a`) còn giữ service account dùng để NỘP lên CH Play.** Nên
  `eas submit --platform android` hỏng ở hai chỗ, lần lượt chứ không cùng lúc: (1) *Google Play Android
  Developer API* chưa bật — link trong câu lỗi mang sẵn `?project=327851061860`, mở đúng link đó, đừng
  đoán project; (2) service account chưa được mời ở **Play Console › Users and permissions** kèm quyền
  **trên app** `com.indoor.quanlykho` (cấp ở mức tài khoản mà không gắn app thì vẫn lỗi y hệt). Cả hai
  project đều cần đăng nhập đúng tài khoản Google — sai tài khoản thì Cloud Console báo thiếu
  `resourcemanager.projects.get`, trông như không có quyền chứ không nói là nhầm người. Service account
  chỉ để TẢI FILE LÊN, không dính gì tới chữ ký app hay Google Sign-In.
- **Tấm trượt `ui/Modal` tự né bàn phím — đừng bọc thêm `KeyboardAvoidingView` ở chỗ gọi**, bọc
  chồng là nội dung bị đẩy hai lần. `Modal` của React Native trên iOS là một window riêng nên hệ điều
  hành không tự thu nhỏ nó; Android thì `adjustResize` lo sẵn, nên `behavior` cố ý chỉ đặt cho iOS.
  Trong `Modal` đừng đổi tấm trượt về `position: absolute`: phần tử tuyệt đối không đọc hộp nội dung
  của cha nên lớp né mất tác dụng, và `pointerEvents="box-none"` phải giữ, thiếu nó thì chạm nền mờ
  không đóng được nữa.
- Kiểu, hook, `lib` chép từ web **không tự đồng bộ**: đổi payload API bên web thì phải sửa cả bên
  mobile (đã lỡ một lần với trường `category` của phiếu đề xuất chi).

Tài khoản seed: `admin@quanly.local` / `admin123`

### Đổi qua lại giữa DB dev và bản copy dữ liệu production

`npm run dev` dùng `kho_db` như cũ. `npm run dev:copy` (`scripts/devDb.mjs`) trỏ vào bản copy dữ liệu
thật, đồng thời **làm rỗng 4 biến `R2_*` và tắt push**: dữ liệu copy mang đúng `objectKey` thật, nên xoá
một khoản chi trong lúc thử sẽ xoá file thật trên bucket production nếu không tắt. Đổi lại thì dừng lệnh
rồi `npm run dev` — không sửa `.env` nên không có gì phải hoàn tác.

**Có HAI bản copy, cùng container PG 18 cổng 5434** — vì mỗi nhánh một bộ migration khác nhau, dùng lẫn
là Prisma báo lệch (migration có trong DB mà không có trong thư mục):

| Database | Cho nhánh | Ghi chú |
|---|---|---|
| `kho_dev_copy` | `dev` | khớp đúng bộ migration của `dev`/`main` |
| `kho_prod_copy` | `testagent` | có thêm các migration của phần agent gọi đồ |

`dev:copy` đọc `PROD_COPY_DATABASE_URL` trong `.env` để biết trỏ vào đâu (mặc định `kho_prod_copy`), nên
**đổi nhánh thì sửa một dòng đó**. Nạp lại bản nào thì thay tên database trong lệnh `pg_dump` bên dưới.

Script **từ chối chạy với bất kỳ host không phải localhost** và không có cờ nào bỏ qua: `.env` đang giữ
`PROD_DATABASE_URL`, một lần gõ nhầm là server dev ghi thẳng vào production.

Bản copy nằm ở container tạo **bằng tay**, không có trong `docker-compose.yml`, vì production chạy
PostgreSQL **18** còn container dev là 16 (`pg_dump` 16 từ chối dump server 18). Image PG 18 cũng đổi
đường dẫn dữ liệu sang `/var/lib/postgresql` — mount vào `/var/lib/postgresql/data` như PG 16 là container
không khởi động được:

```bash
docker run -d --name kho_prod_copy_pg18 --restart unless-stopped \
  -e POSTGRES_USER=kho_user -e POSTGRES_PASSWORD=kho_pass -e POSTGRES_DB=kho_prod_copy \
  -p 5434:5432 -v kho_prod_copy_data:/var/lib/postgresql postgres:18-alpine

# nạp lại dữ liệu (pg_dump chỉ đọc; chạy trong container để khớp phiên bản client)
docker exec -e PGURL="<PROD_DATABASE_URL>" kho_prod_copy_pg18 sh -c \
  'pg_dump --no-owner --no-privileges "$PGURL" | psql -U kho_user -d kho_prod_copy -v ON_ERROR_STOP=1 -q'
# bản copy mang trạng thái migration của production, nên áp migration mới lên nó:
DATABASE_URL="postgresql://kho_user:kho_pass@localhost:5434/kho_prod_copy" npx prisma migrate deploy
```

### Không có test framework

Repo **không có** vitest/jest/playwright và **không có `npm test`**. Cách kiểm chứng đang dùng:

1. `npm run typecheck` (server) + `npx tsc --noEmit` (web) — bắt buộc trước khi commit.
2. Gọi thẳng API bằng `curl` với cookie đăng nhập.
3. Với logic thuần (tính hạn, tính ngày…): viết script `tsx` tạm ở `apps/server/`, chạy, rồi **xoá đi** — đừng để lại file rác.
4. Dữ liệu tạo ra khi thử phải dọn sạch sau khi xong.

### Trước mỗi commit

Cập nhật `docs/progress.md` cho khớp trạng thái thật (Đã xong / Đang dở / Còn lại) và commit chung
với code — **không tách thành commit riêng**, để tài liệu không bao giờ tụt lại sau code. Mục "Đã
xong" chỉ dành cho thứ đã chạy trên `main`; code xong mà chưa deploy thì vẫn nằm ở "Đang dở".

**Viết ngắn.** File đó chỉ ghi thứ `git log` không trả lời được — chủ yếu là *đã kiểm thử trên
trình duyệt chưa, đã lên `main` chưa*. Lý do thiết kế thuộc về commit message; chép sang đây là
trùng lặp và file sẽ phình (đã từng lên 4.400 token, hơn cả CLAUDE.md). Mỗi mục "Đang dở" tối đa
3–4 dòng; "Đã xong" chỉ liệt kê tên chức năng.
## Quy tắc
 Thêm chức năng mới = tạo module mới, không nhét vào module có sẵn
## Quy ước đặt tên

- **Module server**: `modules/<camelCase>/<cùng tên>.routes.ts` + `.service.ts` + `.schemas.ts`. Chỉ tách `.service.ts` khi có logic nghiệp vụ thật — module danh mục thuần CRUD chỉ có `.routes.ts`.
- **Đường dẫn API**: kebab-case, số nhiều — `/api/sales-orders`, `/api/product-supplier-prices`.
- **Route web**: thư mục kebab-case trong `app/(app)/`.
- **Component**: thư mục camelCase theo nghiệp vụ, file PascalCase. Hậu tố `*Client.tsx` = component `"use client"` giữ state (`OrderDetailClient`, `StockCheckFormClient`); `*Shell.tsx` = khung dùng lại (`ReportPageShell`).
- **Hook**: `use<PascalCase>.ts`, mỗi file gom query + mutation của một nghiệp vụ.
- **`lib/`**: phần lớn camelCase (`dateRange.ts`, `excelExport.ts`), vài file cũ kebab (`api-client.ts`, `query-client.tsx`) — **không đồng nhất**, file mới dùng camelCase.
- **Prisma**: model PascalCase số ít, trường camelCase, giá trị enum SCREAMING_SNAKE.
- **Ngôn ngữ**: định danh trong code tiếng Anh; chuỗi hiển thị và thông báo lỗi trả về người dùng bằng tiếng Việt; chú thích trộn cả hai.

**Mã chứng từ** sinh qua `generateCode(prefix)`:

| | | | |
|---|---|---|---|
| `PN` nhập kho | `DH` đơn hàng | `KT` kiểm kê quán | `PH` huỷ nguyên liệu |
| `DC` điều chuyển | `CC` Check Cost | | |
| `DX` đề xuất chi | `DB` đơn bánh | `HD` Invoice processing | `NB` order nội bộ |

**Ngoại lệ: phiếu nhập kho nhận mã do NGƯỜI DÙNG đặt** khi nhập Excel — cột "Mã phiếu" trong file là
mã thật, lưu thẳng vào DB; để trống hoặc tạo từ form thì mới tự sinh `PN…`. Mã vẫn **duy nhất toàn
hệ thống** (`StockImport.code @unique`), và đó là điều kiện để **đính ảnh chứng từ hàng loạt theo tên
file** chạy được — một tên ảnh phải ra đúng một phiếu. Vì vậy: trùng mã là **lỗi 400 nêu đúng mã**,
không phải cảnh báo mềm; `PUT /:id` **không** đổi mã (mã đã in ra chứng từ và dùng làm tên file ảnh);
và đừng ràng buộc hình dạng mã ở bất cứ đâu — chỉ cấm ký tự mở đầu `- = + @` vì `sanitizeExcelRow`
sẽ làm biến dạng ô đó khi xuất ra. **Phiếu điều chuyển vẫn dùng mã tạm đúng nghĩa tạm**, cố ý lệch.

## Quyết định thiết kế đã chốt

Những điều dưới đây đều có lý do cụ thể — đổi mà không nắm lý do sẽ làm hỏng thứ khác.

### Liên kết dễ bỏ sót giữa các module

Đọc mục này trước khi sửa một chức năng — đây là những ràng buộc grep không tự chỉ ra, vì chúng là
**quy tắc phải tuân theo**, không phải lời gọi có sẵn trong code.

- Sửa hoặc xoá phiếu ở `stockChecks` | `materialWaste` | `materialTransfers` | `stockImports` →
  **phải gọi** `utils/costCheckImpact` để cảnh báo admin tạo lại phiếu Check Cost bị ảnh hưởng.
  Riêng **xoá phiếu kiểm thì CHẶN (409)** chứ không cảnh báo, nếu còn phiếu Check Cost nào — kể cả phiếu đã
  huỷ — lấy nó làm mốc đầu/cuối kỳ (`findAllCostChecksReferencingStockCheck`): khoá ngoại không cascade, và
  mất mốc thì phiếu Check Cost đó không còn kỳ để tạo lại. Xoá phiếu điều chuyển không gỡ hàng đã gán cho quán nhận.
- **Phiếu nào được cộng vào cột Nhận / Xuất / Đã huỷ của Check Cost nằm đúng một chỗ: `utils/costCheckSources.ts`**
  — `computeCostCheckReport` và module `costCheckSources` (bấm ô số xem phiếu gốc) cùng gọi. Đổi nguồn thì sửa ở đó;
  viết `where` tại chỗ là danh sách phiếu hiện ra lệch với số trên phiếu. Quy đổi đơn vị thì vẫn chép ở cả hai.
  **Điều chuyển chỉ tính phiếu `COMPLETED` và đọc SL NHẬN (`received*`) ở CẢ HAI chiều** — gửi 10 nhận 8 thì Xuất bên
  gửi = Nhận bên nhận = 8, 2 thiếu thành chênh lệch của quán gửi. Đọc nhầm `wholeQuantity`/`quantity` (số gửi) là lệch.
- `costChecks` đọc dữ liệu của 5 module khác (`StockCheck`, `MaterialWasteItem`,
  `MaterialTransferItem` + `MaterialTransferFinishedItem`, `StockImportItem`, `FinishedGoodRecipeItem`) — đổi schema mấy bảng đó thì
  phải ngó lại Check Cost. Dòng huỷ chỉ được trừ khi `deductInCostCheck = true` (ô "Trừ CC", quyền
  `MATERIAL_WASTE.DEDUCT`); đổi ô đó cũng phải gọi `costCheckImpact`.
- **Cột "Nhận trong kỳ" của Check Cost = phiếu nhập kho của kho quán**, nối qua
  `Warehouse.shopUserId` (một quán một kho). Mốc kỳ là `StockImport.transactionAt`, có **cả giờ** —
  ô web phải là `datetime-local`, ngày trần 00:00 làm hàng nhập cùng ngày với phiếu kiểm đầu kỳ rơi
  ra ngoài kỳ. Quán chưa có kho thì `createCostCheck` trả 409 thay vì cho ra cột bằng 0.
- **Không còn module nào gọi service của module khác.** Trước đây `salesOrders` và `productStock`
  cùng gọi `reports.service.getInventoryCountReport()` để kiểm tồn; cả ba đã bị xoá cùng nhóm báo
  cáo Kiểm toán — tồn kho sổ sách vô nghĩa khi không ai nhập/xuất kho tổng.
- **Đơn hàng chỉ là ĐỀ XUẤT của quán**: DRAFT (đã đặt) → CANCELLED, không có "hoàn thành", không lưu
  giá, không nói gì về hàng đã về. Admin chỉ tích ô **"Đã xử lý"** (`PATCH /:id/processed`, cột
  `processedAt`) để biết đơn nào đã làm — ô này **cố ý không dính gì tới tồn kho hay Check Cost**.
  Gắn nghiệp vụ vào nó là dựng lại bước "xử lý đơn" cũ dưới một cái tên khác.
  Dấu "đã báo quán một lần" là `processedById`, nên **bỏ tích cố ý KHÔNG xoá cột đó** — xoá thì bỏ
  tích rồi tick lại là bắn thông báo lần hai.
- **Đơn bánh (`bakeryOrders`) KHÁC đơn hàng: nó TỰ SINH phiếu nhập kho** cho kho quán ở bước quán nhận
  (`StockImport.bakeryOrderId`), tức là đi thẳng vào "Nhận trong kỳ" của Check Cost. Phiếu đó **bị
  khoá sửa/xoá ở `stockImports`** — chỉ đổi qua `PUT /bakery-orders/:id/received` (admin), để số
  trên đơn và trên phiếu không lệch. Không sinh "Bánh bán ra" (tiệm bánh tự nhập). Tiệm bánh nào nhận
  đơn suy từ **`Supplier.bakeryUserId`** (một tiệm bánh một NCC); đổi nối bị chặn khi NCC còn đơn dở.
  Lập tay phiếu nhập từ NCC tiệm bánh **chỉ cảnh báo** trên form (quán có lúc mua bánh lẻ) — lập trùng
  đợt hàng là Check Cost tính nhận hai lần. Mỗi bước có quyền riêng **và** chốt đúng phía (tiệm bánh
  xác nhận, quán nhận) trong service, vì quyền theo action không phân biệt được quán với tiệm bánh.
- **Order nội bộ (`internalOrders`) cũng TỰ SINH phiếu nhập kho** cho kho quán MUA lúc quán mua bấm "Đã nhận"
  (`StockImport.internalOrderId`, khoá sửa/xoá ở `stockImports` y như phiếu Order bánh; sửa qua `PUT /internal-orders/:id/received`),
  **và đi vào Check Cost của quán BÁN**: `computeCostCheckReport` cộng `receivedQty × unitPrice` vào doanh thu (nhóm theo
  `Product.type` của hàng bên mua: NVL/Cốc → Trà, ĐAV → ĐAV, Bánh → Bánh, cộng cả `revenueInternal`) và cộng định mức NVL theo
  công thức đồ thành phẩm của quán bán vào `theoretical`. Cùng mốc `receivedAt` gte/lte như phiếu nhập, nên một order rơi đúng một
  kỳ ở cả hai bên. Hàng đặt được qua **cặp** `InternalOrderPair` (một đồ thành phẩm `THANH_PHAM` ↔ một hàng hoá, cùng đơn vị); giá
  nội bộ = `Product.costPrice`, chốt vào dòng lúc quán bán xác nhận. **Quán bán không được là tiệm bánh** — Check Cost tiệm bánh
  đọc "Bánh bán ra" thay cho POS và bỏ qua order nội bộ. Đổi schema `InternalOrderItem` thì ngó lại Check Cost.
- **GIÁ NHẬP chỉ trả cho người có `SUPPLIER_PRICES.VIEW`** ("Giá theo NCC") — `StockImportItem.costPrice`/`costAmount`,
  tổng tiền vốn của danh sách phiếu nhập, `ProductSupplierPrice.importPrice`, đơn giá/thành tiền Tổng hợp đặt NCC.
  Server tự xoá (`utils/importPrice.ts` → `hideImportPrices`, `canSeeImportPrices`); endpoint mới trả giá nhập mà quên
  gọi là hở. Cố ý KHÔNG áp ở Invoice processing, Order bánh và tool MCP. Giá xuất vẫn hiện.
- **Phiếu nhập: người dùng chỉ gõ GIÁ XUẤT, giá nhập do server tính** (`resolveImportPrices`, cả POST/PUT/Excel).
  `StockImportItem.exportPrice` **chốt vào dòng**: trống thì lấy `Product.costPrice`. `costPrice` = giá nhập theo NCC của
  phiếu, NCC chưa khai giá thì **bằng giá xuất**; server bỏ qua mọi `costPrice` client gửi. PUT tạo lại dòng nên dòng còn
  nguyên hàng + giá xuất + NCC phải **giữ giá nhập cũ**, không thì sửa ghi chú phiếu cũ là tiền vốn nhảy theo giá NCC mới.
  Phiếu tự sinh (`bakeryOrders`, `internalOrders`) lấy giá nhập từ đơn, giá xuất qua `withCatalogExportPrice`.
  **Ngoại lệ duy nhất: `PUT /:id` nhận `importPrice`** (giá nhập gõ tay, form SỬA web) từ người có `SUPPLIER_PRICES.VIEW` — số
  đó thắng cả giá giữ lại lẫn giá NCC; POST, bulk-import và người không có quyền bị route bỏ trường (`dropImportPrice`).
  Tên trường **cố ý không phải `costPrice`**: app cũ còn gửi `costPrice`, có bản điền sẵn bằng giá danh mục = giá XUẤT.
- **`StockImportItem.vatPercent` CHỐT vào dòng** (chỉ để hiển thị giá/thành tiền có VAT; Check Cost không đọc).
  Mọi đường ghi dòng phiếu nhập — POST/PUT/bulk-import ở `stockImports` **và** phiếu tự sinh ở `bakeryOrders` —
  phải đi qua `withCatalogVat` (`utils/vat.ts`): thiếu trường thì lấy VAT danh mục, `null` = cố ý không VAT.
  PUT tạo lại dòng nên client sửa phiếu phải gửi lại số cũ.
- SL lẻ ở `stockChecks`, `materialWaste`, `materialTransfers` đi qua `utils/tareWeight`: đường TẠO
  (POST, Excel) trừ vỏ cả phiếu bằng `subtractTareWeight`; **PUT chỉ trừ dòng có SL lẻ ĐỔI**
  (`subtractTareWeightOnChanged`, so theo giá trị vì payload không có id dòng). DB lưu lượng tịnh, form
  sửa nạp nguyên số đó — trừ cả phiếu ở PUT là mỗi lần lưu số teo đi một tare (đã xảy ra thật). Đừng
  chữa bằng cách cộng bù tare ở form sửa.
- **Menu món và danh sách nguyên liệu theo quán nằm ở `utils/shopMenu.ts`** — quy ước duy nhất:
  **chưa gán quán nào = MỌI quán đều thấy** (`FinishedGoodItemShop`, `ProductShop` rỗng). Đừng viết
  lại mảnh `where` đó ở chỗ khác. Đường ĐỌC thu hẹp qua `resolveMenuShopId` (ép theo tài khoản, bỏ
  qua tham số của client khi `scope = SELF`; trả rỗng cho tài khoản **không phải quán** — "SELF"
  không đồng nghĩa "là quán"). Đường GHI phải gọi `assertItemsInShopMenu`/`assertProductsInShopList`
  ở `stockChecks`, `materialWaste`, `materialTransfers` (cả đường Excel) và `posSales`; ở **PUT chỉ
  kiểm dòng MỚI thêm** (`assertAdded*`) — kiểm cả phiếu là sửa phiếu cũ không nổi sau khi đổi menu.
  Thêm bề mặt mới = thêm lời gọi, grep không chỉ ra được.
- **Phiếu điều chuyển có hai bước: quán GỬI lập (`PENDING`) → quán NHẬN xác nhận SL thực nhận
  (`POST /:id/receive`, quyền `MATERIAL_TRANSFERS.RECEIVE`) → `COMPLETED`.** Phiếu chờ: chỉ quán gửi (hoặc phạm vi ALL)
  sửa/xoá, và chưa vào Check Cost nên sửa/xoá không cảnh báo gì. Phiếu xong: khoá với quán; chỉ phạm vi ALL sửa SL nhận
  (`PUT /:id/received`) hoặc xoá — hai đường đó và bước nhận mới gọi `costCheckImpact`. Tài khoản SELF chỉ lập được phiếu
  **mình là quán gửi** (`assertSender`, cả Excel): quán nhận tự lập là tự khai số mình nhận, mất bước đối chiếu. SL lẻ
  lúc nhận chỉ trừ vỏ ở dòng KHÁC số nạp sẵn (số gửi khi nhận, số nhận cũ khi sửa) — cùng ý `subtractTareWeightOnChanged`.
- **Điều chuyển neo theo QUÁN GỬI, và tự gán hàng cho QUÁN NHẬN.** Không gửi được thứ mình không
  có là ràng buộc của dữ liệu, không phụ thuộc ai gõ phiếu — neo theo người lập thì cùng một phiếu
  A→B lại được khi A gõ và bị chặn khi B gõ. Và phải gọi `grantProductsToShop` cho `toUserId` trong
  cùng transaction ở **cả ba** đường ghi (POST, PUT, Excel): thiếu nó là quán giữ hàng thật mà phiếu
  kiểm không hiện dòng, nên Check Cost tính tồn cuối kỳ bằng 0. Hàm đó **chỉ gán cho hàng ĐÃ có danh
  sách quán** — hàng chưa gán quán nào vốn đã hiện ở mọi quán, thêm một dòng gán là THU HẸP nó về
  đúng quán nhận và làm mọi quán khác mất hàng.
  **Đồ thành phẩm điều chuyển** (`MaterialTransferFinishedItem`) theo đúng bộ luật đó với menu món:
  kiểm menu quán gửi, `grantFinishedItemsToShop` cho quán nhận ở POST/PUT; **chỉ nhóm `THANH_PHAM`**
  (chặn ở server — món nhóm khác không có trong phiếu kiểm nên quán nhận có "Nhận" mà không bao giờ có
  tồn để trừ). Check Cost quy về nguyên liệu bằng công thức **của quán được check** lúc chuyển. Đường
  Excel cố ý chưa nhận dòng thành phẩm (trả 400).
- **Ẩn một hàng hoá khỏi quán KHÔNG phải "bỏ qua"**: Check Cost không thấy dòng kiểm kê thì tính tồn
  đầu/cuối kỳ bằng **0**, nên `actualUsed` phồng lên bằng cả lượng tồn. Đường ghi `ProductShop` vì
  vậy trả 409 kèm `hasHistory` (hàng quán đó đã từng kiểm khác 0) ngoài `willBecomeGlobal`.
- **Công thức và giá bán có bản RIÊNG theo quán** (`shopUserId` nullable, NULL = chung). Phân giải
  nằm trong `utils/recipeVersions.ts` + `utils/priceHistory.ts`, **luật: thay cả dòng thời gian, đắp
  bù phần trước mốc riêng đầu tiên** — chú thích trong file giải thích vì sao hai luật ngây thơ khác
  đều sai. Gọi `load(ids, shopUserId)` ở `costChecks` (cả hai loader) và `dashboard`; thêm call site
  mới mà quên truyền quán là lặng lẽ tính bằng bản chung. `CostCheck.reportSnapshot` chốt cứng nên
  phiếu đã lập không đổi. `findCostChecksUsingEffectiveDate` nay nhận `shopUserId` — mốc riêng chỉ
  cảnh báo phiếu của chính quán đó.
- **Đồ thành phẩm có HAI schema ghi**: `PUT /finished-good-items/:id` và `POST /bulk-import` bị
  `finishedGoodPrices` **tiếp quản** (mount trước trên cùng path, để giữ lịch sử giá đồng bộ) và parse
  bằng `finishedGoodItemSchema` trong `finishedGoodPrices.schemas.ts`, không phải schema ở
  `finishedGoodItems.routes.ts` (schema đó chỉ còn lo POST đơn lẻ). Thêm trường mới vào `FinishedGoodItem`
  thì **phải thêm ở cả hai** — thiếu bên `finishedGoodPrices` là Zod gạt lặng lẽ, API trả 200 mà không
  lưu, form sửa lẫn nhập Excel đều trông như thành công (đã xảy ra với `vatPercent`). Chỉ curl thật mới
  bắt được. `/api/products` thì `productMenuScopeRouter` chỉ tiếp quản GET.
- **`schema.partial()` của Zod 4 vẫn điền `.default()`**: `PUT /products/:id` gửi thiếu trường là reset
  `costPrice` = 0, `type` = NVL, `active` = true. Form web/app gửi đủ trường nên không dính; script hay
  client mới gửi một phần là hỏng dữ liệu (đã hỏng 133 hàng trên `kho_dev_copy` lúc thử). Chưa sửa.
- **TIỆM BÁNH là một "quán" bật thêm cờ `Role.isBakery`** — nó dùng lại nguyên kho, phiếu nhập, phiếu
  kiểm, phiếu huỷ, điều chuyển, menu, chấm muộn. Chỉ **trục bán ra** là khác: `BakerySale`
  (ngày × người mua × bánh, `shopUserId = null` = **bán ngoài**) thay cho `PosSaleHour`. Bánh về quán
  đi đường **phiếu nhập kho từ NCC "Tiệm bánh"**, nên `costChecks` của quán không phải biết gì về
  tiệm bánh. Công thức nguyên liệu và giá xuất của bánh là **bản RIÊNG theo quán** trên chính món
  quán đang bán — không tạo bản ghi bánh mới.
- **Phiếu Check Cost tiệm bánh LÀ một dòng `CostCheck`**, phân biệt bằng `user.role.isBakery` (không
  có cột riêng). Nên `GET /api/cost-checks` phải lọc `isBakery: false` và `/api/bakery-cost-checks`
  lọc `true` — bỏ bộ lọc là hai loại phiếu lẫn vào nhau với hai khối tổng hợp khác nghĩa. Code nằm
  **trong module `costChecks`** (`bakeryCostChecks.*`) chứ không tách module: tách thì phải chép ~400
  dòng `computeCostCheckReport` hoặc gọi service module khác.
- **`computeCostCheckReport` tự chọn nguồn bán ra khi không được truyền `sales`** — phiếu tiệm bánh đi
  đọc `PosSaleHour` sẽ được tập RỖNG và ra `theoretical = 0` cho mọi nguyên liệu: một báo cáo trông
  bình thường nhưng sai sạch, **im lặng**. Chốt đó nằm TRONG hàm, đừng dời ra call site.
- **`invoiceProcessing` đọc `StockImportItem.costAmount`** (phiếu COMPLETED, bỏ phiếu tự sinh từ Order bánh và order nội bộ, quán = chủ
  kho) và **chụp** tổng (NCC, quán) vào phiếu lúc lập — sửa phiếu nhập về sau không làm đổi phiếu đó. Đổi schema phiếu nhập
  thì ngó lại. Cờ `User.isHouseholdBusiness` chỉ dùng ở đây; schema user để nó `optional()` **không default** vì app cũ không gửi.
- `utils/deadlines` được gọi lúc tạo đơn (`salesOrders`) và lúc tạo/sửa phiếu (`stockChecks`).
- **Thông báo đẩy** gắn ở route của `salesOrders` (tạo, tick "Đã xử lý" lần đầu, huỷ),
  `expenseProposals` (tạo, duyệt/từ chối, tạm ứng/tạm ứng thêm, hoàn thành) và `bakeryOrders`
  (mọi bước trừ admin sửa SL nhận — báo phía còn lại, cộng người vận chuyển khi cần vận chuyển), `internalOrders`
  (cùng luật: mọi bước trừ admin sửa SL nhận, báo phía còn lại), `materialTransfers` (lập phiếu — kể cả Excel — báo
  quán nhận; xác nhận nhận báo quán gửi kèm số dòng lệch; admin sửa SL nhận không báo)
  qua `modules/notifications`. Sửa các luồng
  đó phải giữ lời gọi, và luôn gọi **sau** khi ghi DB/commit, **không await** — xem chú thích
  `notifyInBackground`. Thêm loại mới = enum `NotificationType` + một dòng `NOTIFICATION_CATALOG`.
  Server local đặt `PUSH_ENABLED="false"`: token của điện thoại cài bản thật còn nằm trong DB local, bật
  thì đặt đơn thử cũng bắn thông báo sang máy đó.
- Người nhận thông báo "đơn cần duyệt" phải có **cả** `ORDERS.APPROVE` lẫn `DATA.SCOPE_ALL`: thiếu
  phạm vi thì `assertOwner` trả 404 và thông báo bấm vào không mở được đơn.
- **Tool MCP (`modules/mcp/tools/`) đọc thẳng bảng của nhiều module** — `SalesOrder`,
  `StockImportItem`, `ShiftExpense`, `ExpenseProposalSpentItem`, `OtherExpense`, `MaterialTransferItem` (+ `FinishedItem`), `StockCheck` (+ `Item`/`FinishedItem`),
  `CostCheck.reportSnapshot`, `Product` (+ `ProductShop`, tool `list_products` — chia trang bằng `offset`/`nextOffset` chứ không cắt ở `MAX_ROWS`). Đổi schema mấy bảng đó thì phải sửa tool tương ứng; claude.ai không báo
  lỗi gì, chỉ nhận số sai. **Không đổi tên tool đã phát hành** (token lưu theo tên): `order_lines` giờ
  đọc phiếu nhập kho chứ không còn đọc đơn hàng, chỉ phần mô tả đổi. Thành tiền phiếu kiểm
  không lưu: `tools/stockChecks.ts` tính lại y như `lineAmount` của `StockCheckDetailClient` — đổi một bên phải đổi bên kia.
- **Mọi thứ "giờ nào thuộc ca nào" nằm đúng một file**: `modules/posSales/shiftSlicing.ts`. Viết lại
  phép này ở chỗ khác là để hai bản lệch nhau về ca qua nửa đêm.
- **Cả hai đường nhập doanh số đều ghi đè theo đúng một độ mịn: ô `(quán, ngày, giờ, món)`** — đó cũng là
  khoá `@@unique` của `PosSaleHour`. Đừng để đường nào xoá theo phạm vi rộng hơn (theo ngày, theo ca):
  màn nhập tay có **phân trang** nên chỉ tải 20 dòng, và một phép xoá rộng sẽ xoá mất dữ liệu người dùng
  không nhìn thấy. Muốn xoá cả ngày thì có `DELETE /pos-sales/day` riêng.

### Xác thực và phân quyền

- **`next.config.ts` rewrite `/api/*` sang `API_ORIGIN`** để trình duyệt chỉ nói chuyện với một origin, giữ cookie xác thực ở dạng same-site (Safari ITP chặn cookie khác domain). Hệ quả khi gỡ lỗi: backend chết thì API trả **502 từ proxy**, không phải lỗi kết nối.
- **`proxy.ts` cố ý chỉ pass-through.** Chặn truy cập thật nằm ở `app/(app)/layout.tsx`, qua hook `useCurrentUser()` (`lib/auth.ts` → `/api/auth/me`) — middleware không đọc được cookie khác domain nên sẽ đá mọi request về `/login`. Lý do ghi sẵn trong file.
- **Phân quyền theo vai trò** (`Role.permissions` là mảng mã `RESOURCE.ACTION`, danh sách hợp lệ ở `modules/roles/permissions.ts`). `requireAuth` áp cho toàn bộ `/api`, đọc quyền **tươi từ DB mỗi request** — JWT chỉ mang `id` + `tokenVersion`, nên gỡ quyền có hiệu lực ngay. Vai trò `isSystem` (`role_admin`) bỏ qua mọi kiểm tra và không sửa/xoá được.
- **Thêm trang/nghiệp vụ mới = 3 bước**: khai resource trong `permissions.ts` · gắn `requirePermission("RESOURCE")` cho **mọi** route kể cả GET (action suy từ method, route nghiệp vụ truyền tường minh) · gắn `permission` cho mục trong `nav-config.ts` (layout dùng nó chặn trang). Quên bước 2 là hở API.
- **Ngoại lệ có chủ đích**: GET danh mục tra cứu (`publicRead` trong `crudFactory`, `deadlines`, `users/options`) chỉ cần đăng nhập, vì form của quán phải đọc chúng. Bảng giá NCC dùng `requireAnyPermission` cho các form cần giá. `/api/profile` và `/api/notifications` cũng chỉ cần đăng nhập vì mọi truy vấn lọc cứng theo `req.user.id`.
- **`/mcp` nằm ngoài `/api`, không qua `requireAuth`**: connector của claude.ai xác thực bằng `McpToken`
  (header Bearer, DB chỉ giữ SHA-256), mỗi token chỉ gọi được tool có tên trong `McpToken.tools`. Token
  đứng ngoài hệ vai trò và đọc được **mọi quán**, nên quản lý token đòi thêm phạm vi ALL. Thêm tool =
  một file trong `modules/mcp/tools/` + một dòng ở `tools/index.ts`; trang Token MCP tự hiện ô tick, nhưng
  token cũ phải tick thêm. Không đổi tên tool đã phát hành (token lưu theo tên). Tool chỉ được đọc.
- **App mobile mang phiên bằng `Authorization: Bearer`** (không đọc được cookie httpOnly). `requireAuth` nhận cả hai, cookie được ưu tiên; login trả thêm `token` trong body.
- **Không cấp được quyền mình không có**: sửa vai trò chỉ được thêm/bớt mã chính mình nắm (`sanitizePermissions`), gán vai trò chỉ được vai trò hẹp hơn mình. Không sửa được vai trò đang giữ.
- **Phạm vi dữ liệu theo quán ép ở server**: mã `DATA.SCOPE_ALL` quyết định thấy mọi quán hay chỉ bản ghi mình tạo — dùng `ownerWhere` (danh sách) + `assertOwner` (chi tiết/sửa/xoá, ngoài phạm vi trả **404**). Mã phạm vi **không** dùng trong `requirePermission`. Ẩn ô lọc trên giao diện chỉ là hiển thị, **không phải lớp bảo vệ**.
- **Ô lọc chọn nhiều quán/kho gửi một tham số nối dấu phẩy** (`?shopId=a,b`): server đọc bằng `utils/idList.ts`
  (`parseIdList` + `idFilter`), cột neo phạm vi thì `ownerWhereIn` (bản nhiều id của `ownerWhere`). Một id vẫn hợp lệ nên
  app cũ không hỏng. UI: `components/ui/MultiSelect.tsx` ở cả web lẫn mobile; trang giữ chuỗi `"a,b"` y như trước.
- **Ba chỗ neo phạm vi KHÔNG theo `createdById`** — vì admin/kế toán lập hộ quán là chuyện thường, neo
  theo người tạo thì quán không thấy phiếu của chính mình: phiếu nhập kho theo **chủ kho** (xem dưới),
  Check Cost theo `CostCheck.userId` (quán được check), phiếu điều chuyển theo `fromUserId` **hoặc**
  `toUserId` — một phiếu thuộc cả hai quán nên cả hai đều THẤY (`assertInScope`); còn ai SỬA được thì theo bước của
  phiếu (xem mục "Phiếu điều chuyển có hai bước").
- **Ngoại lệ: phiếu nhập kho lọc theo CHỦ KHO, không theo người tạo.** `stockImports` dùng
  `warehouseScope`/`findScopedImport` riêng trong module, so `warehouse.shopUserId` thay vì
  `createdById`. Lý do: admin/kế toán gõ hộ quán là chuyện thường, mà lọc theo người tạo thì quán
  không thấy phiếu của chính kho mình — đúng cái vết đang có ở `otherExpenses`. Nhờ vậy vai trò quán
  **không cần** `DATA.SCOPE_ALL` để dùng phiếu nhập.

### Dữ liệu và nghiệp vụ

- **Doanh số POS lưu ở mức GIỜ, không ở mức ca.** Ca chỉ là cấu hình (`ShiftDefinition`), nên lưu theo giờ
  thì đổi mốc chia ca về sau là **tính lại**, không phải nhập lại. Hai đường nhập — file Excel và gõ tay
  từng dòng — **cùng độ mịn**: người gõ tay tự khai giờ thật. `PosSaleHour.source` vì vậy chỉ mang nghĩa
  **xuất xứ** (`EXCEL` = POS xuất ra, `MANUAL` = người gõ), không phải độ tin; nó dùng khi một con số
  trông lạ, để biết nên soát lại file hay soát lại người nhập.
- **Ô chọn món ở phiếu huỷ KHÔNG lọc theo category** — web và mobile đều hiện cả `TRA`/`DAV`/
  `THANH_PHAM`. Huỷ một món ĐÃ PHA là chuyện thật: nguyên liệu đã rời kho mà không có doanh thu, nên
  không khai thì nó nằm im trong `actualUsed` và hiện thành chênh lệch dương không ai giải thích
  được; khai thì Check Cost quy ngược về nguyên liệu qua công thức (`wastedFg`) và dồn sang cột
  "Giá trị NVL huỷ". Không đếm hai lần vì món `TRA`/`DAV` không có trong phiếu kiểm kê quán lẫn
  doanh số POS. (Mobile từng lọc chỉ `THANH_PHAM`, lệch với web — đã gộp về một bên.)
- **POS chỉ bán món `TRA`/`DAV`.** `THANH_PHAM` là đồ pha sẵn đếm ở phiếu kiểm kê quán, không có doanh thu.
  Chặn ở **server** trong `saveShiftSales`, không chỉ lọc trên giao diện — dữ liệu thật đã có 12 dòng
  `CostCheckSoldItem` ghi nhầm đồ thành phẩm thành món đã bán, vì hai tên chỉ khác nhau chữ hoa
  ("Thạch matcha" vs "Thạch Matcha").

- **`utils/crudFactory.ts`** sinh nguyên router CRUD cho danh mục (`resource`, `publicRead`, `filterFields`, `bulkImportKey`, mặc định `orderBy: { name: "asc" }`). Thêm danh mục mới thì dùng nó, đừng viết tay.
- **Khối tổng hợp Check Cost có MỐC ĐỔI NGHĨA**: phiếu chốt sau khi tách ĐAV/Bánh có `revenueBanh`/`*Banh` (doanh thu bánh =
  món nhóm `BANH`, chi phí bánh = hàng loại `BANH`, chi phí ĐAV = hàng loại `DO_AN_VAT`); phiếu cũ KHÔNG có `*Banh` và `*Dav`
  của nó gộp cả bánh. Web/mobile chọn bố cục theo `revenueBanh !== undefined`; tool MCP `get_cost_check` trả nguyên `summary`.
- **Check Cost chốt cứng số liệu**: `CostCheck.reportSnapshot` ghi lúc tạo phiếu, nên sửa giá vốn hay công thức về sau không làm đổi phiếu đã tạo. Vì vậy khi sửa/xoá phiếu kiểm kê, huỷ, điều chuyển **phải gọi `utils/costCheckImpact.ts`** để cảnh báo admin tạo lại phiếu Check Cost bị ảnh hưởng.
- **Đánh dấu muộn chốt lúc tạo**: `dueAt`/`isLate` đóng dấu ngay khi tạo bản ghi, không tính lại lúc hiển thị — nhờ đó lọc được bằng SQL và đổi lịch không viết lại lịch sử. Kỳ của phiếu kiểm suy từ `checkedAt` (quán tự khai), còn hạn lấy từ lịch admin đặt; đo muộn bằng `createdAt` vì hai cột kia người dùng sửa được. Bản ghi chưa từng được đánh giá thì `dueAt = null` và hiển thị **chấm xám**, không phải xanh.
- **Include cho danh sách tách khỏi include cho chi tiết**: `salesOrderListInclude` cố ý nhẹ hơn `salesOrderDetailInclude`. Dùng chung từng làm payload danh sách phình lên 187 KB cho 20 đơn.
- **Độ trễ Neon**: gộp nhiều lệnh ghi thành một `UPDATE ... FROM (VALUES ...)` (xem `salesOrders.service.ts`) và đặt `$transaction(ops, { timeout: 20000 })` — mặc định 5 giây không đủ cho đơn nhiều dòng.

### Múi giờ — đã gây sai lệch dữ liệu thật

- **Không bao giờ cắt chuỗi ISO** để đổ vào ô `datetime-local`. Dùng `toDatetimeLocal()` trong `lib/dateRange.ts`. Cắt chuỗi khiến mốc thời gian **trừ mất 7 tiếng mỗi lần lưu**, và đó là ranh giới kỳ Check Cost.
- **Giờ cấu hình lưu bằng hai cột số nguyên** (giờ, phút), không phải `DateTime`, cùng lý do trên.
- **Mọi phép tính hạn đi qua hằng UTC+7** trong `utils/deadlines.ts` — Render chạy giờ UTC, để nguyên thì "22:00" thành 5 giờ sáng hôm sau.

### Migration

- `prisma migrate deploy` chạy theo **thứ tự tên thư mục**, không theo thứ tự tạo ra. Đặt tên bằng `date` của shell cho mốc **lệch 5 tiếng** so với đồng hồ UTC mà Prisma dùng, nên migration viết sau có thể mang tên sắp trước — đã từng khiến migration chèn dữ liệu chạy trước migration tạo cột.
- Migration nào **chèn hoặc sửa dữ liệu** thì bắt buộc thử `migrate deploy` trên một **database trắng** trước khi push. Máy dev áp migration theo thứ tự viết ra nên che mất lỗi này.
- **Không sửa file migration đã áp** — Prisma lưu checksum, deploy sẽ hỏng ở nơi migration đó đã chạy. Muốn chữa thì thêm migration mới.
- Dữ liệu khởi tạo bắt buộc phải nằm trong **migration**, không phải `prisma/seed.ts`: Render chỉ chạy `migrate deploy` lúc khởi động, không chạy seed.
- **`prisma migrate dev` không chạy được** ở chế độ không tương tác (nó là lệnh tương tác). Cách đang
  dùng để sinh SQL: dựng một DB shadow, `migrate deploy` lên đó, rồi
  `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` với
  `DATABASE_URL` trỏ vào shadow. Prisma 7 đã bỏ `--from-url` và đổi `--to-schema-datamodel` thành
  `--to-schema` — gõ cờ cũ thì nó **in ra trang help** thay vì báo lỗi, rất dễ tưởng là lệnh chạy xong.
- **Kiểm drift** bằng `npx prisma migrate dev --create-only --name drift_check`: ra migration **rỗng**
  là SQL viết tay khớp đúng schema. Nhớ xoá thư mục migration tạm đó.

### Index viết tay (Prisma không khai báo được)

**Ba** index **UNIQUE một phần** được tạo bằng SQL thô, không có trong `schema.prisma`:

| Index | Bảng | Dùng để |
|---|---|---|
| `FinishedGoodPrice_shared_effective_key` | `FinishedGoodPrice` | chặn hai mốc giá **CHUNG** cùng ngày |
| `FinishedGoodRecipeVersion_shared_effective_key` | `FinishedGoodRecipeVersion` | chặn hai version công thức **CHUNG** cùng ngày |
| `BakerySale_external_key` | `BakerySale` | chặn hai dòng **BÁN NGOÀI** cùng (ngày, bánh) |

Lý do: ba bảng đó có một cột **nullable trong khoá unique** (`shopUserId`: NULL = bản chung, hoặc
NULL = bán ngoài), mà PostgreSQL coi `NULL` là **khác nhau** trong UNIQUE — nên `@@unique` khai trong
PSL chỉ chặn được các dòng có giá trị. Prisma 7.8 không khai báo được `NULLS NOT DISTINCT` lẫn index
một phần.

**Đã đo trên Prisma 7.8: `migrate dev --create-only` KHÔNG đòi xoá mấy index này** (nó bỏ qua index mà
PSL không diễn tả được). Nhưng Prisma cũng không biết chúng tồn tại, nên **mỗi lần sinh migration vẫn
phải grep `_shared_effective_key` và `_external_key` trong file mới** rồi xoá câu `DROP INDEX` nếu có.

Hệ quả thứ hai, đã cắn **hai** lần (một lần ở code, một lần ở script seed): **`upsert`/`findUnique`
theo compound unique có cột nullable không dùng được** — Prisma từ chối thẳng với
*"Argument `shopUserId` must not be null"*, và nếu lách được thì SQL cũng không khớp `NULL = NULL` nên
cứ tạo dòng mới. Ba đường ghi đã đổi sang `findFirst` + `create`/`update`: `recordPriceChange`,
`PUT /finished-good-prices/:id`, `PUT /finished-good-recipes/:id`. `BakerySale` thì dùng
`deleteMany` + `createMany` nên không dính — **đừng đổi nó sang `upsert`**.

### Prisma client trên Windows

`tsx watch` giữ khoá file khiến `prisma generate` **im lặng không cập nhật**, gây lỗi 500 rất khó lần. Dừng hết tiến trình server trước khi migrate/generate — và nhớ giết cả tiến trình con, không chỉ vỏ npm.

### Excel

- Mọi ô xuất ra đều qua `sanitizeExcelRow` (`lib/excelExport.ts`) — chống chèn công thức.
- **Mọi file tải về đi qua `downloadWorkbook`** (`lib/excelExport.ts`): nó kẻ viền mọi ô trong bảng và đặt chữ Times New
  Roman ngay trước khi ghi. Tự gọi `writeBuffer` ở chỗ khác là file đó thiếu viền và sai font so với phần còn lại.
- Chỉ số cột gom vào **một hằng số dùng chung** cho mẫu trắng, xuất và nhập.
- Phần nhập **kiểm tra hàng tiêu đề trước khi đọc**. Đổi bố cục cột mà không kiểm sẽ đọc nhầm cột giá thành cột số lượng — phiếu trông vẫn bình thường nhưng số liệu đã hỏng.
- **Một quy ước số duy nhất: `lib/excelParse.ts` → `parseNumber`.** Ô số thật trả nguyên giá trị (đa số
  tuyệt đối, vì Excel locale vi-VN tự biến `8.000` thành ô số 8000). Ô **chữ** đọc theo **kiểu máy**:
  dấu chấm là thập phân, không có phân cách nghìn — `"1.5"` = 1,5 và `"8.000"` = 8. Vẫn nhận dấu phẩy
  (`"0,5"`). Ca nhập nhằng (`"8.000.000"`, `"1.234,5"`) trả `null` để phần nhập **báo lỗi đúng dòng**
  thay vì đoán im lặng. Đừng viết lại `Number()` tại chỗ — repo từng có hai bản quy ước đối nhau.
  Mọi modal nhập phải nói quy ước này cho người dùng.

## Deploy

**Production chạy trên VPS từ 25/12/2026**: https://indoor.pro.vn (API `https://api.indoor.pro.vn`), code ở `~/quanlykho`, PostgreSQL
trên chính VPS, backup 3h sáng lên R2. Cách làm ở `deploy/README.md`. **Push `main` KHÔNG tự deploy** — phải chạy `deploy/deploy.sh` trên VPS.
Service Render `quanlykhoindoor1` đã tắt, dữ liệu Neon production dừng ở 25/12/2026: **đừng bật lại**, bật là dữ liệu bị tách hai nơi.

Staging: Render **`quanlykhoindoortest`** ← nhánh `staging`. Luồng làm việc: làm trên `dev` → merge fast-forward lên `staging` → rồi lên `main`.

| Nhánh | Deploy | Profile EAS = channel OTA | App mobile gọi tới |
|---|---|---|---|
| `dev` | không (không service nào theo) | `development` — JS tải từ Metro | server local (IP LAN) |
| `staging` | Render `quanlykhoindoortest` | `preview` — APK | `quanlykhoindoortest.onrender.com` |
| `main` | VPS, chạy tay `deploy.sh` | `production` — AAB lên CH Play | `api.indoor.pro.vn` |

- **App gọi database nào là do profile EAS, không phải nhánh** — URL đã ghi cứng trong `apps/mobile/eas.json`,
  đừng sửa tay trước mỗi lần build. Build bằng `npm run build:preview` / `npm run build:production` trong
  `apps/mobile`: script `scripts/checkBuildBranch.js` từ chối chạy nếu sai nhánh hoặc còn file chưa commit.
- App hiện nhãn `LOCAL`/`STAGING` ở màn đăng nhập và đầu trang (suy từ URL thật, `src/lib/apiEnvironment.ts`);
  bản production không có nhãn.

### Cập nhật OTA (EAS Update) — đổi JS không cần store duyệt

Tên channel **trùng tên profile**, nên nhánh nào ra channel nào thì xem bảng trên.

**`npm run update:preview` / `update:production` trong `package.json` CHẠY KHÔNG ĐƯỢC** ở chế độ
không tương tác — thiếu ba cờ. Gõ thẳng, **mỗi nền tảng một lệnh**, sau khi đã ở đúng nhánh:

```bash
cd apps/mobile
node scripts/checkBuildBranch.js main   # gác nhánh + cây sạch, y như lệnh build
npx eas-cli update --branch production --environment production --platform android --message "..."
npx eas-cli update --branch production --environment production --platform ios     --message "..."
```

- `--message` **bắt buộc** khi không tương tác; thiếu là lệnh bỏ ngang.
- `--environment` cũng bắt buộc.
- `--platform` phải chỉ rõ: mặc định `all` **gồm cả web**, mà repo cố ý không cài `react-native-web`
  → bundle web vỡ và cả lệnh hỏng.

**`--environment production` KHÔNG đọc `env` trong `eas.json`** — khối đó chỉ dành cho *build*.
`eas update` lấy biến từ **environment trên máy chủ EAS** (`npx eas-cli env:list production`). Ba biến
`EXPO_PUBLIC_*` đã được khai ở cả `production` và `preview`; **thêm biến mới thì phải khai cả hai nơi**,
không thì bundle OTA ra đời thiếu biến đó. Hậu quả đã xảy ra thật (15/10/2026): environment rỗng →
bundle không có `EXPO_PUBLIC_API_URL` → `apiClient.ts` rơi về `defaultApiUrl()`, mà app cài thật không có
`hostUri` nên thành `http://localhost:4000/api`; **mọi** request chết, app đứng ở "Chưa tải được dữ liệu",
cả Android lẫn iOS. Dấu hiệu nhìn thấy được: màn đăng nhập hiện nhãn vàng `LOCAL · localhost`.

Vì vậy **soát bundle trước khi tin là xong** — `eas update` để lại đúng bundle vừa tải lên ở
`apps/mobile/dist`:

```bash
grep -ao "localhost:4000/api" dist/_expo/static/js/android/*.hbc   # phải KHÔNG thấy
grep -ao "api.indoor.pro.vn/api" dist/_expo/static/js/android/*.hbc   # phải thấy
```

Soát bằng `npx expo export` cục bộ thì nhớ `--clear`: Metro giữ cache theo nội dung file nên đổi biến
môi trường mà không xoá cache sẽ ra **bundle cũ**, nhìn tưởng biến không có tác dụng.

**`eas.json` cũng nằm trong fingerprint** (đã đo). Nó CÒN ghi URL Render cũ ở profile `production`: **bắt buộc đổi sang
`https://api.indoor.pro.vn/api` ngay trước lần build native kế tiếp**, đừng đổi sớm hơn kẻo OTA không tới bản 1.0.5.

**ĐỪNG sửa `apps/mobile/package.json` để thêm mấy cờ đó.** Fingerprint băm **cả file**, không chỉ
phần `dependencies`: thêm một dòng `scripts` cũng đổi fingerprint (đã đo — `b1d0e9bd…` thành
`2eed1463…`), và từ đó mọi `eas update` trỏ vào một runtime **không máy nào có**, nên bản update
**lặng lẽ không tới ai**. Chỉ sửa được ở đợt nào có build native mới. Cùng lý do, trước mỗi lần đẩy
OTA nên đối chiếu `npx eas-cli fingerprint:generate --platform android` với `Runtime version` của
bản build đang phát hành (`npx eas-cli build:list`); lệch là dừng lại, đừng đẩy.

- **Chỉ chở được JS và asset.** Thêm package native, nâng SDK, sửa `plugins`/quyền/icon/tên gói trong
  `app.json` → vẫn phải build và qua store. Đẩy OTA cần module mà binary không có là app vỡ lúc mở.
- **`runtimeVersion` policy `fingerprint`** là thứ chặn đúng cái bẫy đó: bản update chỉ tới được binary
  có cùng fingerprint, mà thêm/bớt package native là fingerprint tự đổi. Đừng chuyển sang `appVersion` —
  policy đó không biết gì về phần native.
- **Bản update áp dụng ở lần mở NGUỘI tiếp theo**, không phải ngay lúc đang dùng.
  `fallbackToCacheTimeout: 0` đặt tường minh để màn chờ khởi động không phải đợi tải update — màn đó
  đã chặn vào app để nạp dữ liệu Trang chủ rồi, cộng thêm một lần chờ mạng nữa là quá lâu.
- **App 1.0.4 và cũ hơn không bao giờ nhận OTA** (không có `expo-updates` bên trong). Đường duy nhất
  ra khỏi chúng là cài bản mới từ store, nên bản cũ có thể sống thêm hàng tuần sau ngày phát hành.
  Khi xoá một endpoint mà app cũ còn gọi, cách đã dùng: giữ lại một shim có `console.warn("[legacy] …")`,
  theo log Render tới khi im hẳn rồi mới xoá. **"Đã duyệt xong" không phải tín hiệu** — người dùng vẫn
  ở lại bản cũ. Đặc biệt nguy hiểm với endpoint mà `useAppStartup` chờ: thiếu nó là app **không mở
  được**, chứ không phải hỏng một ô.

- **Chẩn đoán sự cố thì kiểm staging trước**, rồi mới tới production.
- Header `x-render-routing` cho biết trạng thái (`hibernate-wake-error`, `no-deploy`); `status.render.com/api/v2/status.json` cho biết có phải sự cố toàn hệ thống Render không.
- Gói free ngủ sau 15 phút không hoạt động → request đầu tiên chờ 30–60 giây, và **không có gì đánh thức nên không dùng được job chạy nền**.
- Lệnh khởi động là `prisma migrate deploy && tsx src/index.ts` — **migration lỗi thì service không bao giờ lên**.

## Xem thêm

`apps/web/CLAUDE.md` — Next.js 16 có nhiều thay đổi phá vỡ so với dữ liệu huấn luyện; đọc `apps/web/node_modules/next/dist/docs/` trước khi viết code web.
