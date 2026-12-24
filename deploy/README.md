# Triển khai lên VPS

Web + API chạy trên VPS (Docker, HTTPS tự động bằng Caddy), database **vẫn ở Neon**. Render và Vercel giữ
chạy song song tới khi app mobile đã chuyển hẳn; cả hai nơi dùng chung một database nên dữ liệu không bị tách.

Thay `IP_VPS` bằng IP thật của VPS.

## 1. DNS

Trong trang quản lý DNS của Vietnix, thêm ba bản ghi **A** trỏ về IP VPS: `@`, `www`, `api`.
Kiểm bằng `nslookup api.indoor.pro.vn`. Phải trỏ đúng **trước** khi chạy bước 5, không thì Caddy chưa xin được chứng chỉ.

Dùng Cloudflare thì để "DNS only" (mây xám): bật mây cam là thêm một tầng proxy, giới hạn đăng nhập theo IP
sẽ gộp nhiều quán làm một.

## 2. SSH key (trên máy Windows, PowerShell)

```powershell
ssh-keygen -t ed25519          # đã có key thì bỏ qua
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh root@IP_VPS "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```

## 3. Cài VPS (trên máy Windows, từ thư mục gốc của repo)

```powershell
scp deploy/setup-vps.sh root@IP_VPS:/root/
ssh root@IP_VPS "bash /root/setup-vps.sh"
ssh deploy@IP_VPS "docker ps"                          # phải vào được, không hỏi mật khẩu của VPS
ssh root@IP_VPS "bash /root/setup-vps.sh --lock-ssh"   # chỉ chạy khi dòng trên đã được
```

## 4. Lấy code và điền `.env` (trên VPS, user `deploy`)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub      # dán vào GitHub › repo › Settings › Deploy keys, KHÔNG tích "Allow write access"
git clone -b staging git@github.com:izztruong/quanlykhoindoor.git ~/quanlykho
cd ~/quanlykho/deploy
cp .env.example .env && chmod 600 .env && nano .env
```

**Lần đầu điền toàn bộ giá trị của service staging** (`quanlykhoindoortest`), không phải production: bấm thử trên
VPS là ghi và xoá dữ liệu thật, kể cả ảnh trên R2.

## 5. Chạy và kiểm tra

```bash
bash deploy.sh
curl https://api.indoor.pro.vn/api/health      # {"status":"ok"}
docker compose logs -f server                # xem log
```

Mở `https://indoor.pro.vn`, đăng nhập, xem danh sách, đính một ảnh chứng từ, xuất một file Excel.

Đăng nhập Google: thêm `https://indoor.pro.vn` vào *Authorized JavaScript origins* của OAuth client loại Web
(project Google Cloud `indoor`). Không cần sửa client Android.

## 6. Chuyển sang production

1. `git checkout main`
2. Sửa `.env` sang giá trị của `quanlykhoindoor1`, đặt `PUSH_ENABLED=true`. `JWT_SECRET` phải trùng Render.
3. `bash deploy.sh`, kiểm lại như bước 5 (chỉ xem, đừng tạo dữ liệu thử).
4. Báo các quán dùng địa chỉ mới; ai đăng nhập ở địa chỉ mới lần đầu sẽ phải đăng nhập lại.
5. Đổi URL connector trên claude.ai sang `https://api.indoor.pro.vn/mcp`.

**Quay lại:** Render và Vercel vẫn chạy trên cùng database, chỉ cần báo mọi người dùng địa chỉ cũ.

## 7. App mobile (làm sau, khi VPS đã ổn)

App đang gọi `quanlykhoindoor1.onrender.com`. Để chuyển: đổi `EXPO_PUBLIC_API_URL` ở `eas.json` **và** trên máy chủ
EAS, thêm tên miền mới vào `src/lib/apiEnvironment.ts` (thiếu là app hiện nhãn `LOCAL`), đối chiếu fingerprint rồi OTA.
**Giữ Render production** tới khi không còn máy nào gọi vào đó.

## Cập nhật về sau

`git push` **không** tự deploy lên VPS: vào `~/quanlykho/deploy` chạy `bash deploy.sh`. Trong lúc chạy song song,
cập nhật VPS ngay sau khi Render deploy xong. Bên nào lên trước sẽ áp migration cho cả hai, nên migration xoá hoặc
đổi tên cột sẽ làm bên còn chạy code cũ bị lỗi.

Đổi `GOOGLE_CLIENT_ID` phải chạy lại `deploy.sh` (nướng vào web lúc build). Biến khác chỉ cần `docker compose up -d`.
