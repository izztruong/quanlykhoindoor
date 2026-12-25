# Tiến độ dự án

Cập nhật: 2026-12-25

Ghi **đúng những gì git không tự trả lời được**. Lý do thiết kế đã nằm trong commit message, đừng
chép lại vào đây. Mỗi mục "Đang dở" tối đa 3–4 dòng, và dòng quan trọng nhất luôn là: *đã kiểm thử
trên trình duyệt chưa, đã lên `main` chưa.*

Mục "Còn lại" chỉ gồm việc đã nêu ra rồi chủ động gác lại — không phải lộ trình tự nghĩ ra.

---

## Đã xong

Đang chạy trên `main`, đã bấm thử và đã tick quyền trên production. Chi tiết chức năng xem
`nav-config.ts` và `apps/server/src/modules/`.

- **Danh mục** — hàng hoá (có cờ `active`), nhóm, đơn vị, kho (gắn quán sở hữu), NCC, đồ thành phẩm (cột "Công thức áp cho"; bảng công thức có cột Mã NVL)
- **Kho** — phiếu nhập kho (ô chọn hàng hiện kèm mã, sửa/xoá, nhập Excel nhiều phiếu với **mã phiếu tự đặt**, đính ảnh chứng
  từ hàng loạt theo tên file), điều chuyển (nhập Excel), Check Cost; giá theo từng NCC
- **Order** — danh sách, tạo đơn, Order nhanh, Tổng hợp đặt NCC. Đơn chỉ là **đề xuất**: Đã đặt → Huỷ,
  cộng ô tích "Đã xử lý" để admin đánh dấu đơn đã làm
- **Kiểm kê quán** — phiếu kiểm (tuần/tháng), phiếu huỷ nguyên liệu (ô tích "Trừ CC" từng dòng), tự trừ vỏ
- **Check Cost** — báo cáo NVL + tổng hợp tài chính, snapshot chốt cứng, huỷ mềm, công thức BOM và giá
  bán theo mốc hiệu lực, SL món đã bán lấy từ POS, cột "% chênh lệch thực", gộp báo cáo theo loại.
  Cột "Nhận trong kỳ" lấy từ phiếu nhập kho của kho quán
- **Doanh số POS** — nhập Excel, gõ tay từng dòng, nhập thẳng từ file nhật ký order của POS; Ánh xạ
  món POS; Khung giờ ca
- **Tài chính** — Đề xuất chi (tạm ứng nhiều lần, duyệt bổ sung hạng mục, hoàn thành + chứng từ),
  Chi chốt ca (Loại chi, ảnh R2, cột Đã chi + Ngày lập phiếu), Chi ngoài
- **Đánh dấu nộp muộn** — chấm xanh/đỏ/xám trên đơn hàng và phiếu kiểm, cấu hình hạn ở Quản trị
- **Trang chủ** — phiếu nhập kho 7 ngày, huỷ hàng 7 ngày, chi phí NVL tháng + biểu đồ tỷ lệ theo năm,
  lọc theo quán
- **MCP** — `/mcp` chỉ đọc 12 tool + trang Token MCP; connector claude.ai đã nối được trên production
- **App mobile** — 3 tab, màn hình chờ khởi động, thông báo đẩy 7 loại, Check Cost, công thức theo mốc,
  ghi nhớ đăng nhập, nhãn LOCAL/STAGING. **EAS Update**: đổi JS phát hành thẳng, không qua store
- **Phát hành** — **1.0.5 đã lên cả CH Play và App Store**; iOS ẩn nút Google (Guideline 4.8), tắt iPad,
  phát hành dạng Unlisted
- **Nền tảng** — JWT cookie có `tokenVersion`, vai trò tuỳ biến + cờ "Là quán", phạm vi dữ liệu theo
  quán ép ở server (phiếu nhập kho theo **chủ kho**, Check Cost theo quán được check, điều chuyển cho
  **cả quán gửi lẫn quán nhận**), đăng nhập Google (web + mobile) + đổi email,
  rate limit đăng nhập theo IP thật, phân trang 20 dòng, chống chèn công thức Excel,
  trang `/privacy-policy`, nhánh `dev` + chặn build/OTA sai nhánh

---

## Đang dở

### Web: nâng Next.js 16.2.9 → 16.5.3 vá lỗ hổng chạy mã từ xa (25/12) — lên `staging` + `main` + VPS
Đã kiểm: typecheck, lint, build Docker, mở đủ 36 trang bằng Chrome trên dữ liệu dev (không lỗi JS/API). Không có migration.

### Đồ thành phẩm: thêm ô lọc theo NHÓM; ô lọc quán đổi từ theo công thức sang theo MENU quán — lên `staging` (25/12), chỉ web + server
Món chưa gán quán nào vẫn hiện ở mọi quán. Đã kiểm: typecheck; gọi API trên `kho_dev_copy`, số khớp SQL. CHƯA bấm thử trên trình duyệt, chưa lên `main`. App chưa có ô lọc này.

### Production chuyển sang VPS (25/12) — https://indoor.pro.vn, PostgreSQL trên VPS; Render production đã tắt
Database chép từ Neon khớp 59 bảng / 95.879 dòng; backup 3h sáng lên R2, báo hỏng qua healthchecks.io, đã khôi phục thử (bản staging).
Người dùng đã bấm thử bản staging trên trình duyệt, CHƯA bấm thử bản production. App 1.0.5 sang địa chỉ mới bằng OTA, CHƯA thử trên máy.
Còn lại: đổi URL trong `eas.json` ở lần build native tới; trang chính sách còn ghi Vercel/Render.

### MCP: tool `list_products` — cả bảng hàng hoá (lọc quán / loại / đang dùng / tìm mã-tên, chia trang 500 dòng) — lên `staging` + `main` (22/12)
Đã kiểm: typecheck; gọi `/mcp` trên `kho_dev_copy` (173 hàng, mọi bộ lọc khớp SQL, lọc quán qua 2 dòng gán tạm). Đã dọn.
Chưa thử trang > 500 dòng trên dữ liệu thật. Sau deploy phải tick `list_products` cho token đang dùng ở trang Token MCP.

### Phiếu nhập kho: người có quyền "Giá theo NCC" sửa được GIÁ NHẬP ở form sửa (web) — lên `staging` + `main` (17/12), chỉ web + server
Form tạo, Excel, app giữ nguyên (giá nhập tự tính). Đã kiểm: typecheck server + web; curl trên `kho_db` (POST kèm giá bị bỏ, PUT lưu đúng giá,
PUT không gửi giữ giá cũ, tài khoản không quyền gửi giá bị bỏ). Đã dọn. CHƯA bấm thử trên trình duyệt.

### Ô lọc "Quán" chọn được nhiều quán (ô tích bên phải) — web + app, lên `staging` + `main` (17/12), CHƯA OTA
Khoản chi khác, Chi chốt ca, Đề xuất chi (Quán chi), Order bánh, Tổng hợp đặt NCC, ô "Kho" phiếu nhập. Doanh số POS giữ một quán.
Đã kiểm trên `kho_dev_copy`: API 0/1/2 id (2 quán = tổng từng quán, cả tổng tiền; SELF không lọc lấn được) + bấm thử web headless.
App: typecheck + bundle, CHƯA thử trên máy. Server phải lên trước rồi mới OTA (server cũ đọc `a,b` thành một id → rỗng).

### Mọi file Excel xuất ra (kể cả file mẫu) có viền mọi ô + chữ Times New Roman — lên `staging` + `main` (17/12), chỉ web
Gom 17 chỗ tự tải file về một hàm `downloadWorkbook`. Đã tải thử headless 17 file trên `kho_dev_copy`: mọi ô đúng font + đủ viền;
nhập ngược file mẫu đơn hàng vẫn đọc được. Chưa tải được "Tổng hợp đặt NCC" (bản copy không có đơn trong kỳ).

### Phiếu nhập kho: gõ giá xuất trên phiếu (gợi ý từ hàng hoá), giá nhập tự tính (giá NCC → không có thì bằng giá xuất) — lên `staging` + `main` (17/12), CÓ MIGRATION, ĐÃ OTA Android/iOS (17/12)
Web + app + Excel (cột 4 đổi "Giá vốn" → "Giá xuất", file mẫu cũ bị từ chối). Phiếu cũ chốt giá xuất theo giá hàng hoá lúc migrate.
Đã kiểm: migrate DB trắng + drift rỗng; 24 ca API trên `kho_dev_copy` (cả order bánh / nội bộ); bấm thử headless web tạo, sửa, mẫu, nhập, xuất; người dùng đã thử web. App: typecheck + bundle, CHƯA thử trên máy.

### Order bánh: tiệm bánh xác nhận SL từng bánh (điền sẵn số đặt, 0 = không làm), thay nút xác nhận cả đơn — lên `staging` + `main` (16/12), OTA Android/iOS ngay sau đó
Thông báo cho quán nêu số bánh khác số đặt. Không migration, API không đổi. Đã kiểm trên `kho_dev_copy`: API đủ luồng tới phiếu nhập tự sinh +
bấm thử web headless (quán, tiệm bánh, vận chuyển), `expo export` Android. Đã dọn. CHƯA thử app trên máy.

### Đề xuất chi: Quản trị viên xoá được phiếu ở mọi trạng thái (vai trò khác vẫn chỉ xoá phiếu Chờ duyệt) — ĐÃ lên `staging` + `main` + OTA Android/iOS (14/12)
Đã kiểm: typecheck 3 app + gọi API đủ trạng thái × vai trò trên `kho_dev_copy`. CHƯA bấm thử trên trình duyệt/máy, CHƯA thử xoá file R2 thật.

### Đề xuất chi: cột "Tổng tiền" + dải tổng theo bộ lọc hiện THỰC CHI khi phiếu đã hoàn thành — ĐÃ lên `staging` + `main` (13/12), ĐÃ OTA Android/iOS (14/12), CHƯA thử trên máy
Đã kiểm: typecheck 3 app + curl danh sách trên `kho_dev_copy` (khớp SQL, cả lọc trạng thái + phân trang). CHƯA bấm thử trên trình duyệt.

### App: ô tìm hàng hoá / đồ thành phẩm mở tấm trượt, hết bị bàn phím che gợi ý — ĐÃ lên `staging` + `main` + OTA Android/iOS (11/12), chỉ app, CHƯA thử trên máy
`stock/ItemAdder` dùng chung cho phiếu điều chuyển (hàng hoá + đồ thành phẩm) và phiếu nhập kho; chọn xong tấm trượt vẫn mở để thêm tiếp.
Đã kiểm: typecheck + `expo export` Android.

### Xuất Excel chi tiết phiếu kiểm kê: mỗi bảng một sheet (Tổng hợp, từng loại, Đồ thành phẩm), ô tiền có phân cách nghìn — ĐÃ lên `staging` + `main` (11/12), chỉ web
File này không còn nhập lại được ở form (mẫu nhập là file riêng ở form). Đã tải thử headless + đọc lại file trên `kho_dev_copy`.

### Chi tiết phiếu kiểm kê: tách bảng nguyên liệu theo loại hàng hoá, mỗi bảng một dòng tổng tiền — ĐÃ lên `staging` + `main` (09/12), chỉ web
Thêm khối "Tổng tiền theo loại" + tổng cả phiếu ở cột phải. Đã bấm thử headless trên `kho_dev_copy`.

### Giá nhập chỉ cho quyền "Giá theo NCC"; phiếu nhập chỉ cần số lượng (trống giá → giá NCC → 0) — ĐÃ lên `staging` + `main` (09/12), ĐÃ OTA Android/iOS (11/12)
Áp ở phiếu nhập kho (danh sách, chi tiết, form, Excel, app), bảng giá NCC, Tổng hợp đặt NCC; KHÔNG áp ở Invoice và Order bánh.
Đã thử: 22 ca curl + bấm thử headless web trên `kho_dev_copy`. App: typecheck + bundle, CHƯA thử trên máy, ĐÃ OTA Android/iOS (11/12).

### Phiếu điều chuyển: quán gửi lập → quán nhận xác nhận SL → hoàn thành — ĐÃ lên `staging` + `main` (09/12), CÓ MIGRATION, ĐÃ OTA Android/iOS (11/12)
Phiếu cũ thành "Hoàn thành", SL nhận = SL gửi (Check Cost cũ tính lại ra đúng như code cũ). Web + app + thông báo đẩy 2 loại + MCP.
Đã thử: migrate deploy DB trắng + drift rỗng; 24 ca curl + lọc nguồn Check Cost + bấm thử headless web trên `kho_dev_copy`. App: typecheck + bundle, CHƯA thử trên máy, ĐÃ OTA Android/iOS (11/12).
**Sau deploy phải tick cho vai trò Quán**: Phiếu điều chuyển → Thêm, Cập nhật, Xoá, Xác nhận nhận hàng (hiện chỉ có Xem).

### Phiếu nhập kho: xuất Excel đủ cột + không cắt ở 500 phiếu — ĐÃ lên `staging` + `main` (09/12), chỉ web
Đã bấm thử headless trên `kho_dev_copy` (ép 50 phiếu/lượt): 182 phiếu / 932 dòng, tổng vốn và tổng xuất khớp DB.

### Chi ngoài: trường "Loại chi" (9 loại cố định) — ĐÃ lên `staging` + `main` (09/12), CÓ MIGRATION, ĐÃ OTA Android/iOS (11/12)
Khoản chi cũ thành "Khác" (DEFAULT của cột). Web + app + Excel (cột 8) bắt buộc chọn; server nhận thiếu vì app cũ.
Đã thử: migrate deploy DB trắng + drift rỗng; curl + bấm thử headless web trên `kho_dev_copy` (form, lọc, Excel). App: typecheck + bundle, CHƯA thử trên máy.

### Danh mục (Đồ thành phẩm, Hàng hoá, NCC, Nhóm, Đơn vị, Kho) giữ trang + ô tìm + bộ lọc khi quay lại — ĐÃ lên `staging` + `main` (09/12), chỉ web
Đã bấm thử headless trên `kho_dev_copy`: Trở lại trình duyệt, link "← Đồ thành phẩm", F5 đều về đúng trang/bộ lọc/ô tìm.

### Phiếu điều chuyển: lọc theo quán gửi và quán nhận (hai ô riêng) — ĐÃ lên `staging` + `main` (09/12), chỉ web, CHƯA bấm thử
Server nhận `fromUserId` / `toUserId` ở `GET /material-transfers`, AND với phạm vi quán. Đã curl trên `kho_dev_copy` khớp SQL; CHƯA bấm thử.

### Nút Xoá cho phiếu kiểm kê quán + phiếu điều chuyển (web + app) — ĐÃ lên `staging` + `main` (09/12), ĐÃ OTA Android/iOS (11/12)
Quyền mới `STOCK_CHECKS.DELETE` / `MATERIAL_TRANSFERS.DELETE`: vai trò cũ không tự có, phải tick thêm (admin hệ thống xoá được ngay).
Đã curl trên `kho_db`: xoá phiếu kiểm thường 200; phiếu làm mốc Check Cost 409 nêu mã; xoá điều chuyển trả Check Cost của cả hai quán; thiếu quyền 403. CHƯA bấm thử web/app.

### Phiếu nhập kho: cột "Tổng tiền vốn VAT" + dòng tổng theo bộ lọc — ĐÃ lên `staging` + `main` (09/12), chỉ web
VAT% đọc từ dòng phiếu, làm tròn từng dòng như "Tổng tiền có VAT" ở chi tiết. Server thêm `sumCostAmountVat` ở `GET /stock-imports`.
Đã kiểm: typecheck + lint; curl trên `kho_dev_copy` khớp SQL (không lọc / lọc NCC) và khớp cộng cột từng phiếu. CHƯA bấm thử trên trình duyệt.

### Phiếu nhập kho: cột "Giá xuất" / "Tổng tiền xuất" + dòng tổng theo bộ lọc — ĐÃ lên `main` (08/12), chỉ web
Bản này đọc giá vốn hiện tại của hàng hoá; mục 17/12 ở trên đổi thành chốt vào dòng. Server thêm `sumExportAmount` ở `GET /stock-imports`.
Đã kiểm: typecheck + lint; curl trên `kho_dev_copy` khớp SQL (không lọc / lọc NCC) và khớp tổng cộng tay (lọc ngày); chụp headless.

### Order nội bộ (quán bán đồ thành phẩm cho quán khác, vd sốt Bếp nóng TS → MĐ) — ĐÃ lên `main` (08/12), migration đã chạy trên prod, ĐÃ OTA Android/iOS (11/12)
Module `internalOrders` + Quản trị › Cặp hàng order nội bộ (chỉ web). App: danh sách/đặt/chi tiết + 3 loại thông báo đẩy. Nhận hàng sinh
phiếu nhập kho bên mua; Check Cost bên bán cộng doanh thu + định mức. **Server lên `main` trước rồi mới OTA.** Đã kiểm: typecheck 3 app, lint,
`expo export`; migrate DB trắng + 2 DB local, drift rỗng; 48 ca curl + Check Cost hai bên + thông báo; Playwright web. App CHƯA thử trên máy.

### Menu web kéo rộng / thu gọn (thanh trái) — ĐÃ lên `main` (08/12), chỉ web
Kéo mép phải để đổi độ rộng, kéo hẹp hoặc bấm "Thu gọn" thành dải icon (rê chuột hiện menu con); nhớ theo `localStorage`. Đã thử headless.

### Phiếu nhập kho: dòng "Tổng tiền (theo bộ lọc)" dưới danh sách — ĐÃ lên `main` (08/12), chỉ web
Tổng cột "Tổng tiền vốn" của cả bộ lọc (`sumCostAmount` ở `GET /stock-imports`), không phải 20 dòng đang xem. App chưa có.
Đã kiểm: typecheck server + web, lint; curl trên `kho_db` khớp SQL (không lọc / lọc ngày / lọc NCC / pageSize=1); chụp headless.

### Đề xuất chi: dải tổng = tổng cột "Tổng tiền" + chiết khấu bằng đơn giá âm — ĐÃ lên `main` + OTA Android/iOS, CHƯA bấm thử
Chân bảng danh sách (web + app) thay "Tiền quỹ đã xuất" bằng tổng cột Tổng tiền theo bộ lọc (`sumTotalAmount`).
Bảng chi thực tế nhận dòng đơn giá âm (chiết khấu), tổng phải > 0; bảng dự kiến vẫn chặn âm. **Server lên trước rồi OTA**
— app cũ đọc `paidOutTotal` nên thẻ tổng hiện 0đ tới khi nhận OTA. Đã kiểm: typecheck 3 app, lint, `expo export`, 19 ca curl.

### Xuất Excel phiếu đề xuất chi (chỉ bảng chi thực tế) — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Nút "Xuất Excel" ở trang danh sách, theo bộ lọc đã áp, chỉ phiếu Hoàn thành; mỗi dòng một hạng mục thực chi + dòng Tổng.
Server chỉ thêm cờ `?withSpentItems=1` ở `GET /expense-proposals`. Đã kiểm: typecheck + lint, 12 ca script trên hàm dựng dòng
và file Excel đọc lại, 11 ca curl trên `kho_db` (lọc ngày/quán chi, chỉ phiếu Hoàn thành, phạm vi SELF). Dữ liệu thử đã dọn.

### Order bánh: lọc NHIỀU trạng thái (web ô tick, app chip) — ĐÃ lên `main` (08/12), CHƯA thử trên máy, ĐÃ OTA Android/iOS (11/12)
Server nhận `status=A,B`; tổng hợp / Excel cộng đơn huỷ khi bộ lọc có "Đã huỷ". **Server lên `main` trước rồi mới OTA.**
Đã kiểm: typecheck 3 app, lint web, `expo export`; curl + hàm cộng trên `kho_dev_copy` khớp SQL; Playwright web (tick 2 ô → 4 đơn, tải lại giữ tick).

### Phiếu điều chuyển chuyển được đồ thành phẩm (chỉ nhóm Thành phẩm) — ĐÃ lên `main` (08/12), migration đã chạy trên prod, ĐÃ OTA Android/iOS (11/12)
Server + web + app (form, chi tiết); Check Cost + ô xem phiếu gốc + tool MCP `list_material_transfers`. Excel chưa nhận dòng thành phẩm.
Đã kiểm: typecheck 3 app, lint web, `expo export`; migrate DB trắng + `kho_db` + `kho_dev_copy`, drift rỗng; 11 ca curl trên `kho_db`,
Check Cost 2 quán lệch đúng 10 × 500 g, Playwright tạo/sửa phiếu trên web. Đã dọn. Chưa thử app trên máy.

### App: nút "Tổng hợp đơn" ở danh sách Order bánh — ĐÃ lên `main` + OTA Android/iOS (04/12), CHƯA thử trên máy
Tổng SL đặt từng bánh (chia theo quán) của mọi đơn khớp bộ lọc màn danh sách; đơn huỷ không cộng trừ khi lọc "Đã huỷ". Chỉ app, không đổi server.
Đã kiểm: typecheck + `expo export`; script gọi API thật trên `kho_dev_copy` với 5 bộ lọc, khớp SQL cộng tay. Đã dọn.

### Doanh số POS: nhập file hoá đơn JSON của iPOS + sửa 2 lỗi đếm thừa ở nhật ký order — ĐÃ lên `staging` + `main` (04/12), CHƯA bấm thử trên trình duyệt
Chỉ web. Đã kiểm: typecheck + lint web; file Việt Trì T11 đọc ra 18.978 = báo cáo nhóm hàng iPOS ở cả 59 món; nhật ký sau sửa 19.000 (trước 19.023). Chưa nhập thử vào DB.

### Check Cost tách ĐAV / Bánh (loại hàng "Đồ ăn vặt", nhóm món "Bánh", khuyến mãi bánh) — lên `main` + OTA Android/iOS 04/12, CHƯA bấm thử trên trình duyệt, có migration
Server + web + app. Đã kiểm: typecheck 3 app, lint, `expo export`, migrate `kho_db` + `kho_dev_copy`, drift rỗng, so bản cũ/mới 10 phiếu,
curl tạo hàng/đổi nhóm món/lập phiếu có KM bánh trên `kho_db` (đã dọn). Sau deploy: đổi nhóm các món bánh sang "Bánh" và loại
các hàng đồ ăn vặt sang "Đồ ăn vặt", không thì số vẫn dồn như cũ.

### Order bánh: thông báo ở mọi bước (đặt, xác nhận/từ chối, cần vận chuyển, đang giao, đã nhận, huỷ) — ĐÃ lên `staging` + `main` + OTA Android/iOS (03/12), có migration, CHƯA thử trên máy
Server + app (icon, kiểu). Đã kiểm: typecheck server + mobile, curl đủ 4 luồng trên `kho_db` (11 thông báo đúng người nhận, đã dọn).

### Danh sách phiếu kiểm: cột Ghi chú xuống dòng — ĐÃ lên `staging` + `main`, CHƯA bấm thử
Chỉ web. Đã kiểm: typecheck + lint web.

### Invoice processing + cờ "Hộ kinh doanh" trên tài khoản quán — ĐÃ lên `main` (08/12), CHƯA bấm thử trên trình duyệt, có migration
Trang Quản trị › Invoice processing (quyền mới `INVOICE_PROCESSING`, phải tick cho vai trò không phải admin). Chọn/bỏ NCC trên
phiếu (bỏ = không tính ở đâu cả). Cờ HKD ở form tạo/sửa tài khoản web + app (app đã OTA 11/12). 2 migration. Đã kiểm: typecheck 3 app, lint web; migrate DB trắng + `kho_db`, drift rỗng; curl
trên `kho_db` (tổng NCC × quán khớp SQL, PUT user thiếu trường giữ cờ, PUT phiếu lưu đúng); 3 trang web trả 200. Đã dọn.

### Chi chốt ca: admin sửa được khoản ĐÃ CHI — ĐÃ lên `staging` + `main` + OTA Android/iOS (03/12), CHƯA curl, CHƯA bấm thử
Chỉ `isSystem`; sửa cả nội dung lẫn ảnh chứng từ, dấu đã chi giữ nguyên. Xoá vẫn khoá với mọi người. Web + mobile.
Đã kiểm: typecheck 3 app, lint web. Chưa thử API vì Docker tắt.

### Order bánh: xác nhận cả đơn một nút, "Chi tiết đơn" hiện dần theo bước, xuất Excel tổng hợp, lọc theo ngày lập — ĐÃ lên `staging` + `main` + OTA Android/iOS (01/12), ĐÃ bấm thử web (headless), CHƯA thử app trên máy
Server: XN không gửi `items` = SL đặt (app cũ gửi `items` vẫn chạy); `from/to` danh sách nay lọc `createdAt` theo ngày VN; `?withItems=1`.
Excel (web): bánh × quán, SL đặt, bỏ đơn huỷ, hàng Tổng. App: lọc ngày lập (mặc định tắt). Nhãn "Chờ quán nhận" cho đơn không VC.
Đã kiểm: typecheck 3 app, lint + build web, `expo export`; curl + Playwright trên `kho_dev_copy` (ma trận Excel khớp tính tay). Đã dọn.
Cố ý để lại trên `kho_dev_copy` để bấm thử: đơn `DB261201480660001` (10 bánh) + 8 dòng giá NCC id `zz-price-*`.

### Tạo đơn hàng + Đặt bánh bày sẵn mọi hàng như phiếu kiểm (web + app) — ĐÃ lên `staging` + `main` + OTA Android/iOS (30/11), ĐÃ bấm thử web (headless), CHƯA thử app trên máy
Đơn hàng chia bảng theo loại, Order bánh một bảng; mỗi bảng có ô tìm riêng (không dấu). Server/payload không đổi.
Đã kiểm: typecheck 3 app, lint + build web, `expo export`; Playwright trên `kho_dev_copy` tạo được đơn 2 hàng ở 2 loại (SL "2,5")
và order bánh có ghi chú dòng, SL gõ sai báo đúng tên hàng. Đã dọn. Nhập/xuất Excel đơn hàng chưa bấm thử.

### Order bánh: tiệm bánh chọn "Cần vận chuyển" lúc xác nhận — ĐÃ lên `staging` + `main` + OTA Android/iOS (30/11), có migration, CHƯA thử app trên máy
Bỏ tích thì đơn đi CONFIRMED → quán nhận luôn (vẫn sinh phiếu nhập kho); app cũ không gửi trường = có vận chuyển. Có migration.
Đã kiểm: typecheck 3 app, lint web, `expo export`; migrate DB trắng + `kho_db` + `kho_dev_copy`, drift rỗng; curl trên
`kho_dev_copy` (không VC: pickup 409, nhận → phiếu nhập đúng SL/giá, nhận lần 2 409; không gửi trường → luồng 4 bước cũ). Đã dọn.

### Nhập doanh số POS: tách topping gọi thêm khỏi tên món — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
POS ghi `Non ngàn (Kem Mặn (1))`; trước đây tên gộp không có ánh xạ nên CẢ FILE không nhập được dòng nào. Giờ tách ở
`lib/posToppings.ts` thành món gốc + topping (tên POS riêng, tự khai "bỏ qua" nếu là đồ pha sẵn); SL topping lấy nguyên
số trong ngoặc. Tên có size `(L)` cố ý không tách. Server không đổi. Đã kiểm: typecheck + lint web; parse file thật
`sale_change_log (15)` ra đúng 2 dòng tách, file không topping giữ nguyên 184 dòng, "Bỏ món" SL âm trừ đúng cả topping;
curl import trên `kho_dev_copy` ghi được 18 ô, `ignoredNames` nêu đúng topping khai bỏ qua, topping "Trân châu đen" trùng
ánh xạ CÓ SẴN nên tự vào món M069. Đã dọn. Còn lại: bấm thử trên trình duyệt.

### Loại hàng hoá "Nguyên vật liệu tiêu hao" (`NVL_TIEU_HAO`) — ĐÃ lên `staging` + `main` (26/11), ĐÃ OTA Android/iOS (11/12), CHƯA bấm thử
Không tính vào Check Cost (như Dụng cụ/Khác). Có migration; web + mobile có nhãn và nhóm trong phiếu kiểm/huỷ (mobile đã OTA 11/12).
Đã kiểm: typecheck 3 app, lint web, `expo export`; migrate DB trắng + `kho_db` + `kho_dev_copy`, drift rỗng.
**26/11 đã nạp prod** 130 NVL (`NVLBANH01–49` → Tiệm bánh; `NVLBEP…` → Bếp nóng TS + MD; Bột mì 11/13, Trứng gà dùng mã
bánh gán cả 3; Táo dùng `NL83` có sẵn), 12 nhóm, 2 đơn vị, 6 NCC, 52 giá NCC; giá vốn = giá file ÷ 1,08, VAT trống.

### Phiếu nhập kho: lọc theo NCC (web + app) + ô chọn hàng gõ tìm được (web) — ĐÃ lên `main`, CHƯA bấm thử
Ô tìm là component chung `ui/SearchSelect` (không dấu, theo từ, ↑/↓/Enter). Đã kiểm: typecheck 3 app, lint, build web,
`expo export`; curl `?supplierId=` trên `kho_dev_copy` khớp SQL, tài khoản quán chỉ ra phiếu kho mình. Mobile đã OTA 11/12.

### Phiếu nhập kho: VAT% chốt từng dòng + Giá VAT / Thành tiền VAT — ĐÃ lên `staging` + `main` (20/11, migration đã chạy trên prod: 487/1445 dòng nhận 8%), ĐÃ OTA Android/iOS (11/12), CHƯA bấm thử
Form tạo/sửa (web), form tạo (app), chi tiết (web + app), Excel xuất, tool MCP `order_lines` (vatPercent,
unitPriceVat, amountVat, totalAmountVat — đã chạy thử trên `kho_dev_copy`). Có migration (backfill VAT danh mục vào dòng cũ).
Đã kiểm: typecheck 3 app, lint web, `expo export`; migrate DB trắng + `kho_db` + `kho_dev_copy`, drift rỗng; curl trên
`kho_dev_copy` (POST/PUT/bulk-import/order bánh, chặn >100%, đổi VAT danh mục không đổi phiếu cũ). Đã dọn. Mobile đã OTA 11/12.

### Check Cost: bấm ô Nhận/Xuất/Đã huỷ xem phiếu gốc + xoá hẳn phiếu — ĐÃ lên `staging` + `main`, CHƯA bấm thử trên trình duyệt
Web, quán + tiệm bánh; mobile chưa làm. Xem phiếu gốc chỉ quản trị viên (`isSystem`). Đã kiểm: typecheck + lint, refactor bộ lọc
ra kết quả giống hệt bản cũ (12 phiếu), drill-down khớp số báo cáo 310/310 dòng, curl quyền/phạm vi/xoá trên `kho_dev_copy`.
Quyền `COST_CHECKS.DELETE` + `BAKERY_COST_CHECKS.DELETE` chưa tick trên prod — ngoài admin chưa ai thấy nút Xoá.

### Công thức + giá Mĩ Đình từ 01/11/2026 — ĐÃ nạp vào DB production (20/11), CHƯA bấm thử
Từ file "công thức đổi ra gram Indoor mỹ đình": 22 món + 9 TP có sẵn nhận công thức/giá RIÊNG Mĩ Đình; 21 món mới
`M080`–`M100` + 9 TP mới `TP0022`–`TP0030` công thức CHUNG; giá đồ uống = giá menu ÷ 1,08; giá TP = giá vốn/g từ công
thức. Gán thêm 68 NVL cho Mĩ Đình. Giá vốn 0 ở `VT02`/`VT03`/`VT05`/`VT09` làm giá TP0010/0013/0025 thấp hơn thật.
**Việt Trì** (file so sánh Lạc Hồng): 37 món có sẵn nhận công thức/giá RIÊNG từ 01/11, 8 món mới `M101`–`M108` công thức
CHUNG; giá ÷ 1,08. Menu theo quán gán CHỈ món mới (54 dòng): M080–M093, M099, M100 → MĐ + VT; M094–M098, TP0022–TP0030
→ MĐ; M101–M108 → VT. Món cũ vẫn chưa gán (mọi quán thấy).
**26/11:** 29 bản riêng MĐ/VT = bản chung thay NL15 → VT04 (giữ số gam). **27/11 Bếp nóng** (sheet "Cost menu Mỹ Đình"):
18 món `M109`–`M126` (Đồ ăn vặt, giá ảnh ÷ 1,08) + 10 TP `TP0031`–`TP0040` (giá 0), công thức chung, menu gán Bếp nóng TS + MD;
đặt đơn vị công thức Gam cho 64 hàng bếp; thêm `NVLBEP96/97/99`; Dấm gạo 130.000/chai = 4.900 g. Củ cải (`NVLBEP97`) giá vốn đang 0.
**27/11 Tiệm bánh** (file "Công thức bánh tổng hợp"): 13 món mới `BANH001`–`BANH013` (loại Trà, giá cột H ÷ 1,08), công thức
chung (bỏ muối), menu gán Tiệm bánh; đặt đơn vị công thức Gam cho 27 hàng bánh (chưa rõ → 1000); thêm `NVLBANH51` Chuối,
`NVLBANH52` Phẩm màu xanh (giá vốn 0). Món cũ M048–M067 không đổi.
**29/11:** 113 món đang "chưa gán quán" (mọi quán thấy) được gán cho Tây Sơn, Việt Trì, Mĩ Đình, Xuân La, Vũ Ngọc Phan
(565 dòng) — nay không còn món nào chưa gán; Văn Phòng không còn món nào trong menu.
**30/11:** xoá hàng hoá `BANH36` Bánh gối (chưa phát sinh ở đâu, chỉ gán Tây Sơn) — Tây Sơn được gán `NVLBEP51` thay thế.
**30/11:** xoá `NVLBANH17` Đường biên hòa — 7 dòng công thức chung BANH005–BANH011 chuyển sang `NL12` Đường kính (giữ số gam), Tiệm bánh được gán NL12.
**02/12:** giá dòng phiếu nhập kho (prod) đặt theo giá nhập NCC — 952 dòng (đa số đang giá tạm 1.000/0), thêm 21 giá NCC người dùng điền. Không đụng: NCC Hoa quả VT (giá thật theo ngày), phiếu đơn bánh, 184 phiếu không NCC (8 dòng trong đó còn giá tạm).
**03/12:** VAT 8% cho mọi dòng phiếu nhập có NCC trừ Hoa quả 4M / Hoa quả VT / Tiệm bánh (28 dòng Bảo Vân + Tuấn Hải đang trống). Phiếu không NCC giữ nguyên.
**03/12:** VAT danh mục 8% cho 15 hàng nhóm Cốc thủy tinh (CPK12–CPK26).
**04/12:** xoá toàn bộ doanh số POS từ 01/11 trở đi của 4 quán (22.315 dòng, tới 03/12) để nhập lại; trước 01/11 giữ nguyên.
**08/12:** doanh số POS Mĩ Đình tháng 11: chuyển 197 dòng (407 cái) từ BANH009 sang M059 Tiramisu truyền thống.
**08/12:** công thức M002 / M006 / TP0004: NL25 Cozy Đào → VT07 Peso ở version đang áp dụng (9 dòng: chung + Xuân La + VNP), giữ số tép; version 2000 của M002/M006 vẫn NL25.

### Giá VAT riêng cho Vũ Ngọc Phan và Xuân La từ 01/11/2026 — ĐÃ nạp vào DB production, CHƯA bấm thử
77 món TRA/THANH_PHAM mã `M`/`TP`+số: giá bán riêng = giá chung × 1,08 làm tròn đồng (vẫn giữ).
**20/11: đã xoá hết 78 hàng hoá mã đuôi `VAT` trên prod** — công thức riêng (703 dòng), phiếu kiểm `KT261117909720035`
(41 dòng) và đơn `DH261116905310028` (8 dòng) chuyển sang mã thường cùng tên; 78 mã thường đặt VAT 8%; mã thường được
gán thêm đúng quán mà bản VAT từng gán (VNP/Xuân La); `NL25` bật lại "Đang dùng" và giờ chỉ gán VNP + Xuân La.
Giá vốn có VAT của 2 quán nay đi qua nút "Dùng VAT" ở Check Cost. Bản sao lưu trước khi xoá chỉ nằm ở scratchpad máy dev.

### Đồ thành phẩm có cờ "Đang dùng" + ẩn khỏi phiếu kiểm/huỷ, Menu theo quán — ĐÃ lên `staging` + `main`, CHƯA bấm thử, ĐÃ OTA Android/iOS (11/12)
Cột Trạng thái ở danh mục + Excel; trang Menu theo quán ẩn cả hàng hoá ngừng dùng; lưu menu với id đã bị xoá báo rõ thay vì
"dữ liệu đang được tham chiếu". Có migration. Đã kiểm: typecheck 3 app, lint, `expo export`, migrate DB trắng + `kho_db` +
`kho_dev_copy`, drift rỗng, ~18 ca curl trên `kho_dev_copy`. Phần đọc file Excel và các form chưa thử trên trình duyệt/máy.

### App: bỏ dòng "Phạm vi dữ liệu" ở tab Thêm — ĐÃ lên `staging` + `main`, ĐÃ OTA Android/iOS (11/12)

### Làm mới giao diện web (font Be Vietnam Pro, sidebar tối, ô tìm trang Ctrl+K, trang đăng nhập) — ĐÃ lên `staging` + `main`, CHƯA bấm thử hết
Chỉ đổi lớp dùng chung (`ui/`, `layout/`, `data-table/`, trang chủ, đăng nhập), không đụng nghiệp vụ. Bỏ điền sẵn email admin ở form đăng nhập.
Đã kiểm: `tsc`, lint, chụp headless trang chủ / phiếu nhập kho / đăng nhập / bản điện thoại. **Chưa bấm thử modal, toast, form dài trên trình duyệt thật.**

### Danh sách phiếu giữ trang + bộ lọc khi quay lại (12 trang, qua URL) — ĐÃ lên `staging` + `main`, CHƯA bấm thử hết
`hooks/useListUrlState` + `ui/BackToListLink`; Suspense ở `(app)/layout.tsx`. Đã kiểm: `tsc`, lint, `next build`, kịch bản
headless trên `kho_dev_copy` (sang trang 2 → chi tiết → Trở lại / link "← Danh sách" / F5; lọc nháp phiếu huỷ; Order bánh).
Chưa thử: xoá phiếu rồi về danh sách, và 9 trang còn lại ngoài 3 trang trên.

### App mobile: Order bánh + Bánh bán ra; đổi tên Đơn bánh → Order bánh — ĐÃ lên `main` + OTA Android/iOS, CHƯA thử trên máy
Order bánh (danh sách, đặt, chi tiết nhập SL từng bước + sửa SL nhận) ở nhóm Order; Bánh bán ra (danh sách
xoá từng dòng, màn nhập một lô cùng ngày + người mua) ở nhóm Quản trị. Chỉ JS, dùng API sẵn có → đi OTA được.
Đổi tên phủ cả web, app và chữ server trả về (nhãn quyền, lỗi, ghi chú phiếu nhập tự sinh — phiếu cũ giữ chữ cũ).
Đã kiểm: typecheck 3 app, `expo export` Android. Chưa curl/bấm thử.

### Cột VAT (%) cho hàng hoá / đồ thành phẩm + nút "Dùng VAT" ở Check Cost — ĐÃ lên `main` + OTA, CHƯA bấm thử
Bật thì phiếu tính bằng giá × (1 + VAT%), chốt cứng vào `CostCheck.useVat`; cả phiếu quán, tiệm bánh, web, app, Excel danh mục.
Đã kiểm: typecheck 3 app, lint + build web, `expo export`; migration trên DB trắng + `kho_db` + `kho_dev_copy`, drift rỗng; 47 ca curl
trên `kho_dev_copy` (cờ tắt trùng khít phiếu cũ, ×1,10/×1,08 đúng, VAT lẫn lộn khớp tính tay từng dòng, tiệm bánh, bulk-import). Đã dọn.
**Phần nhập/xuất Excel danh mục chưa chạy thử thật** — mới qua typecheck.

### Ảnh chứng minh cho phiếu huỷ (server + web + mobile) — ĐÃ lên `main` + OTA, CHƯA bấm thử
Tối đa 5 ảnh/phiếu, đính ngay lúc tạo (quyền Thêm là đủ) hoặc lúc sửa; gỡ ảnh đã lưu cần quyền Sửa; xem ở trang chi tiết. Xoá phiếu dọn cả file trên R2.
Đã kiểm typecheck 3 app, lint web, bundle Android, `migrate deploy` DB trắng + `kho_db` + `kho_dev_copy`, 9 ca curl với R2 thật.

### Đề xuất chi: hoàn thành thẳng từ "Đã duyệt", đề nghị tạm ứng được 0 — ĐÃ lên `main` + OTA Android/iOS, CHƯA bấm thử
Tạm ứng không còn bắt buộc trước Hoàn thành (server + web + mobile); ô đề nghị tạm ứng nhận 0, lần tạm ứng
thật vẫn phải > 0. **Server phải lên trước app/web** — server cũ trả 409 cho nút Hoàn thành ở phiếu Đã duyệt.
Đã kiểm: typecheck 3 app, lint web, `expo export`, 13 ca curl trên `kho_db`. Dữ liệu thử đã dọn.

### Lịch chọn ngày trên iOS bị cắt mất Thứ 6–CN — ĐÃ lên `main` + OTA iOS/Android, CHƯA thử trên máy thật
Lịch inline của iOS mở ngay dưới ô nên chỉ rộng bằng ô; ở bộ lọc khoảng ngày (8 màn) mỗi ô nửa màn hình
nên ngày Thứ 6–CN không chạm được. Giờ mở trong tấm trượt rộng cả màn hình (`ui/DateTimeField.tsx`).
OTA chở theo phần mobile của `8c62b79` (bỏ cộng bù vỏ ở form sửa điều chuyển) — đã tới cả Android (`d43fa04`).

### Order bánh (web, trước gọi là Đơn bánh) — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt (app: xem mục trên)
Quán đặt → tiệm bánh XN → vận chuyển lấy → quán nhận (tự sinh phiếu nhập kho); admin sửa SL/ngày nhận sau hoàn thành.
Đã kiểm: typecheck server + web, `next build`, migration trên DB trắng, 44 ca curl + route options (dữ liệu thử đã dọn).
**Trước khi dùng**: nối NCC với tài khoản tiệm bánh, khai giá NCC cho bánh, tạo vai trò Vận chuyển (VIEW + PICKUP + DATA.SCOPE_ALL), tick quyền Order bánh cho vai trò quán/tiệm bánh.

### Sửa phiếu chỉ trừ vỏ dòng có SL lẻ đổi — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
`main` đang có bản bỏ hẳn trừ vỏ ở PUT; bản này trừ lại cho dòng đổi, dòng không đụng tới giữ nguyên.
App cũ (cộng bù vỏ ở form sửa điều chuyển) nhờ vậy cũng ra đúng số — không cần OTA gấp.
Đã kiểm: typecheck server + web; 10 ca curl trên `kho_db` cho cả 3 loại phiếu (dữ liệu thử đã dọn).
Phiếu đã bị trừ lố trước bản sửa **không tự khôi phục** — phải soát tay.

### Màn Hoàn thành trên app hết treo khi chọn ảnh — ĐÃ lên `main` + OTA, CHƯA thử trên máy
Bước nén ảnh có trần 30 giây (`imagePicker.ts`, chỉ tính từ lúc bộ chọn ảnh trả về — thời gian lướt
thư viện vẫn vô hạn), và nút Hoàn thành không còn khoá theo cờ nén ảnh; bấm lúc ảnh đang nén thì hỏi
lại. Timeout nằm ở helper dùng chung nên Tạm ứng, Chi chốt ca, Chi ngoài cũng hết treo.
Đã kiểm: typecheck, `expo export`, và script tạm chạy thử 6 ca của helper (xong trước hạn, treo quá
hạn, lỗi thật, lỗi về muộn không sinh unhandled rejection, dọn hẹn giờ). Script đã xoá.
**Chưa biết chặng nào treo thật**: phần ghi log từng chặng đã đề xuất nhưng chưa làm.

### Xoá phiếu huỷ nguyên liệu (server + web + mobile) — ĐÃ lên `main` + OTA, CHƯA bấm thử
Nút Xoá ở trang chi tiết, quyền mới `MATERIAL_WASTE.DELETE`; trả danh sách phiếu Check Cost bị ảnh hưởng như xoá phiếu nhập.
Đã kiểm typecheck 3 app, lint web, bundle Android, 5 ca curl (403 thiếu quyền, 200 + affectedCostChecks, dòng xoá theo, 404 xoá lại).
**Sau khi deploy phải tick "Xoá" ở mục Phiếu huỷ nguyên liệu** — không tick thì ngoài admin không ai thấy nút.

### Đề xuất chi: bỏ ô "Người chi" + lọc theo Quán chi — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Mọi phiếu đi luồng người lập chi (bắt buộc số tạm ứng + ngày trả hoá đơn); migration xoá cột `payer`.
Đã kiểm: typecheck 3 app, lint web, `expo export`; migrate trên DB trắng + `kho_db` + `kho_dev_copy`,
drift rỗng; 9 ca curl trên `kho_dev_copy` (thiếu tạm ứng/ngày → 400, app cũ gửi `payer` vẫn tạo được,
lọc `shopId` đúng, Duyệt → Tạm ứng → Hoàn thành). Dữ liệu thử đã dọn.

### Đề xuất chi: bỏ "Thêm hạng mục chi dự kiến", Hoàn thành được chi vượt — ĐÃ lên `main`, CHƯA bấm thử
Vượt dự kiến chỉ còn cảnh báo vàng. Migration chỉ trả phiếu `REAPPROVAL` về trạng thái trước; cột/enum giữ làm lịch sử.
Đã kiểm: typecheck 3 app, lint web, `expo export`; migrate DB trắng + `kho_db` + `kho_dev_copy`, drift rỗng;
curl trên `kho_dev_copy`: hoàn thành 180k trên phiếu dự kiến 100k → SPENT, `POST /revision` → 404. Đã dọn.

### Đính ảnh chứng từ ngay lúc Tạm ứng (đề xuất chi) — ĐÃ lên `main` (web + API), ĐÃ đẩy OTA, CHƯA bấm thử
Hộp Tạm ứng có ô ảnh; ảnh vào chung mục Chứng từ, mục này hiện từ lúc Đã tạm ứng. Trần 5 → 10 ảnh/phiếu.
Đã kiểm typecheck 3 app, lint web, `expo export`; curl trên `kho_dev_copy` chỉ qua được tới cổng R2
(`dev:copy` tắt R2) — **vòng tải ảnh thật chưa thử, thử trên staging trước**.

### Menu & nguyên liệu riêng theo quán — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Bốn migration: `FinishedGoodItemShop`, `ProductShop`, `shopUserId` trên `FinishedGoodPrice` và
`FinishedGoodRecipeVersion`. Quy ước **chưa gán quán nào = mọi quán đều thấy** nên chưa tích ô nào
thì toàn bộ là no-op. Trang `/admin/finished-good-menus` hai tab; ô chọn phạm vi "Chung / từng quán"
ở trang giá bán và trang công thức.
Đã kiểm: typecheck 3 app, lint web, build web, `expo export`; `migrate deploy` trên DB trắng +
`kho_db` + `kho_dev_copy`, drift check ra migration RỖNG; 17 ca script `tsx` cho luật đắp bù
riêng→chung (gồm `productIdsInWindow` không làm nguyên liệu sống lại) — script đã xoá; ~30 ca curl
(ép phạm vi, 409 widening + `hasHistory`, sửa phiếu cũ có món đã rời menu vẫn được, mirror KHÔNG xê
dịch khi khai giá riêng, `?active=true` vẫn lọc sau khi tiếp quản `GET /products`). Dữ liệu thử đã dọn.
**Lưu ý**: lúc dọn đã xoá luôn 1 mốc giá chung cũ của món M043 trên `kho_dev_copy` — nạp lại bản copy
nếu cần lịch sử giá của món đó.

### Tiệm bánh: cờ `isBakery`, Bánh bán ra, Check Cost riêng — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Tiệm bánh dùng lại toàn bộ đầu vào của quán (kho, phiếu nhập, phiếu kiểm, phiếu huỷ, điều chuyển);
chỉ trục bán ra là mới (`BakerySale`, độ mịn ngày × người mua × bánh, `shopUserId = null` = bán ngoài).
Công thức và giá xuất dùng **bản riêng theo quán** đã có nên **không tạo bản ghi bánh mới nào**.
Phiếu là một dòng `CostCheck`, phân biệt bằng `role.isBakery`; đặt trong module `costChecks` chứ không
tách module — tách thì phải chép 400 dòng tính báo cáo hoặc gọi service module khác.
Đã kiểm: typecheck 3 app, lint + build web; migrate trên DB trắng + `kho_db` + `kho_dev_copy`, drift
check rỗng; 10 ca curl với dữ liệu thử `ZZ-*` — mọi con số khớp tính tay (doanh thu 1.000.000 theo
GIÁ XUẤT chứ không phải giá bán lẻ, định mức 280.000/28%, thực 300.000/30%, lệch +20.000/2%), hàng
`ZZ-BANH` không sống lại từ bản công thức chung, đường TÍNH LẠI không truyền `sales` vẫn ra định mức
đúng, index một phần chặn trùng dòng bán ngoài. **Dữ liệu thử `ZZ-*` còn trên `kho_dev_copy`** để bấm thử.

### Điều chuyển tự gán hàng cho quán nhận — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Phép chặn ở `materialTransfers` đổi sang neo theo **quán gửi** (trước đó neo theo người đăng nhập nên
cùng một phiếu A→B được khi A gõ, bị chặn khi B gõ), và `grantProductsToShop` gán hàng cho quán nhận
trong cùng transaction ở cả POST/PUT/Excel — không gán thì quán giữ hàng mà phiếu kiểm không hiện
dòng, Check Cost tính tồn cuối kỳ bằng 0. Hàng **chưa gán quán nào** cố ý KHÔNG gán (gán sẽ thu hẹp
nó về đúng quán nhận). Đã kiểm 7 ca curl gồm đúng bẫy đó; dữ liệu thử đã dọn.

### Xuất Excel phiếu nhập kho có thêm cột "Tên NCC" — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Thêm ở **cả hai sheet**, nối sau khối cột mẫu nên phần nhập vẫn bỏ qua như "Người tạo"/"Tên hàng hoá" —
file xuất ra vẫn nhập lại được. Sheet "Dòng hàng" lặp tên NCC ở mọi dòng vì NCC là của cả phiếu.
Đã kiểm: typecheck + lint (0 lỗi/3 cảnh báo) + build web; 11 ca script `tsx` tạm dựng workbook rồi đọc
lại, gồm **headerMatchesPhieu/DongHang vẫn true** và phiếu không có NCC ra ô rỗng. Script đã xoá.

### Dải "Tiền quỹ đã xuất" dưới danh sách phiếu đề xuất chi — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Server cộng cho cả bộ lọc: phiếu Hoàn thành tính theo thực chi, phiếu còn dở tính theo tiền đã tạm ứng.
Web có dải dưới bảng, mobile có thẻ ở đầu danh sách (màn này phải bỏ `useInfiniteList` vì hook đó không
mang được trường tổng).
Đã kiểm: typecheck 3 app, lint web, `expo export`, và 11 ca curl trên `kho_db` (lọc trạng thái/ngày/người
lập, sang trang 2 không đổi tổng, tài khoản quán chỉ cộng phiếu của mình). Dữ liệu thử đã dọn.

### Phiếu nhập kho chọn được hàng NCC chưa khai giá — ĐÃ lên `main`, CHƯA bấm thử trên trình duyệt
Hàng chưa khai giá thì giá vốn để **0**, nên "Tổng tiền vốn" thiếu phần đó — đã chốt chấp nhận.
Đã kiểm bằng typecheck/build/`expo export` và curl trên `kho_dev_copy` (kể cả một phiếu Check Cost thật
phủ kỳ có dòng giá 0). Còn thiếu đúng một lượt bấm trên trình duyệt production.

### Bản OTA 15/10 trỏ nhầm `localhost` — đã sửa xong, ĐÃ xác nhận trên máy thật (Android)
Bản đẩy buổi sáng thiếu `EXPO_PUBLIC_API_URL` (environment `production` trên EAS rỗng; `eas update`
không đọc `env` của `eas.json`), app rơi về `http://localhost:4000/api` nên đứng ở "Chưa tải được
dữ liệu" trên cả hai nền tảng. Đã khai 3 biến cho cả `production` lẫn `preview`, đẩy lại Android +
iOS và soát `dist` thấy đúng URL production. Người dùng đã mở nguội app trên Android và vào được.

### Phần mobile đã đẩy OTA tới điện thoại — CHƯA bấm thử trên máy thật
Đẩy lên channel `production` cho cả hai nền tảng, runtime khớp đúng fingerprint bản 1.0.5 đang cài
(`b1d0e9bd…` Android, `a9f58888…` iOS). **Bản update chỉ áp dụng ở lần mở NGUỘI kế tiếp.**
Phát hiện khi làm: 4 script `update:*` trong `apps/mobile/package.json` chạy không tương tác là hỏng
(thiếu `--message`, `--environment`, `--platform`), **nhưng không sửa được** — fingerprint băm cả
`package.json` nên thêm một dòng `scripts` cũng làm OTA không tới được máy nào. Cách gọi đúng đã ghi
vào `CLAUDE.md`; sửa script để dành cho đợt có build native mới.

---

## Còn lại

### Vết sẵn có, đã biết mà chủ động gác lại
- **18/11 đã xoá 50 món `MVT…` (Việt Trì) trên prod** cùng công thức + giá của chúng. Hàng hoá `VT01`–`VT25` để lại —
  chưa rà mã nào còn dùng, mã nào thành thừa.
- **`PUT /products/:id` gửi THIẾU trường là reset `costPrice` = 0, `type` = NVL, `active` = true**: `schema.partial()`
  của Zod 4 vẫn điền `.default()`. Web/app không dính vì form luôn gửi đủ; client nào gửi một phần là hỏng dữ liệu.
- **`kho_dev_copy`: 133 hàng hoá có `costPrice`/`type`/`active` đắp tạm từ `kho_prod_copy`** (bị vết trên làm hỏng lúc
  thử VAT, không đọc được production để khôi phục chính xác) — nên nạp lại bản copy trước khi dùng số liệu của nó.
- **`parseDateRange` lệch 7 tiếng**: `setHours` theo giờ máy chủ mà Render chạy UTC. Ảnh hưởng mọi ô
  lọc khoảng ngày, trong đó có phần xuất Excel theo bộ lọc.
- **Chưa làm Xuất Excel cho phiếu điều chuyển**: file bỏ cột SL lẻ; thêm cột thì xuất ra lượng
  TỊNH mà nhập lại bị trừ vỏ lần nữa — sai số liệu im lặng.
- **Sửa/xoá phiếu nhập kho và ảnh chứng từ chỉ có trên web**, app mobile chỉ xem và tạo.
- **Vòng ảnh R2 thật chưa kiểm được**: `dev:copy` cố ý làm rỗng 4 biến `R2_*` để không xoá file thật.
- **`expo-doctor` báo 3 lỗi sẵn có**: `newArchEnabled` ngoài schema SDK 57, thiếu peer `expo-font` +
  `react-native-worklets`, 7 package lệch bản patch.
- ~~Lệch web/mobile ở ô chọn món phiếu huỷ~~ — đã gộp: mobile bỏ bộ lọc `THANH_PHAM`, giống web.

### Danh sách đơn tự cập nhật khi có đơn mới
Phần chuẩn bị xong (payload giảm 187 KB → 11,3 KB cho 20 đơn). Còn hai quyết định người dùng muốn
cân nhắc thêm:

1. **Chu kỳ poll** — bật `refetchInterval` và `refetchOnWindowFocus` (đang tắt tường minh trong
   `lib/query-client.tsx`). Poll giữ Render không ngủ: tốt cho quán, nhưng ăn quota 750 giờ/tháng.
2. **Dấu hiệu "đơn mới"** — số liệu tự đổi mà không ai nhìn thì cũng vô ích.

### Doanh số POS cho 3 quán còn lại
Chỉ Xuân La đã có dữ liệu POS. Check Cost giờ lấy SL bán từ `PosSaleHour` nên kỳ không có POS trả
**409** — 3 quán kia phải nhập dữ liệu mới tạo được phiếu. Mobile cố ý không có trang nhập doanh số.

---

## Đã quyết định KHÔNG làm

Ghi lại để không ai làm lại rồi mới biết là đã bỏ.

### Thông báo Zalo cho đơn mới — đã code xong rồi gỡ
Dùng Zalo Bot Platform (không phải Zalo OA), đã chạy thật: bắt được chat ID, gửi được tin, đơn mới
báo admin, đơn `PENDING_CONFIRM` báo đúng quán đặt. Người dùng quyết định gỡ hẳn.

Hai migration `20260811045843_zalo_bot_notifications` và `20260811162542_remove_zalo_notifications`
**cố ý giữ lại** trong lịch sử (thêm cột rồi xoá) vì migration đầu đã chạy trên staging.

Nếu làm lại, ba điểm khác tài liệu cộng đồng, đã kiểm chứng bằng bot thật:
- `getUpdates` là long polling, tham số `timeout` **ngược với Telegram** — `0` nghĩa là chờ vô hạn
- `getUpdates` trả về **một object đơn**, không phải mảng
- Tin nhắn **không được xếp hàng**: chỉ bắt được tin đến trong lúc đang chờ

### Sắp xếp trong nhóm ở Order nhanh
API `/reorder-thresholds` không có `orderBy` nên thứ tự là thứ tự vật lý của database, có thể tự
đổi sau khi sửa dữ liệu. Người dùng xem xong và quyết định để nguyên.

### Phát hiện quán bỏ hẳn một kỳ kiểm kê
Cơ chế chấm muộn chỉ đánh dấu được bản ghi **có tồn tại**. Quán bỏ hẳn một tuần rồi dán nhãn phiếu
sang tuần sau thì không bắt được — đó là bài toán "thiếu phiếu", không phải "nộp muộn". Người dùng
xác nhận việc bỏ phiếu tuần sẽ không xảy ra nên không xử lý. Đã chặn được đường lách dễ nhất (khai
ngày kiểm ở tương lai).

### Ô lọc "đúng hạn / muộn"
Chỉ cần chấm màu, không cần lọc.
