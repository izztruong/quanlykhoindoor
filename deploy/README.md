# Triển khai lên VPS

Web, API và PostgreSQL chạy trên VPS (Docker, HTTPS tự động bằng Caddy).

**Từ lúc production dùng database trên VPS, Render và Neon không còn thấy dữ liệu mới.** Phải chuyển web cũ (Vercel) và app
mobile sang API của VPS cùng lúc, nếu không dữ liệu bị tách làm hai nơi.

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

Caddy dùng chung cho mọi app nằm riêng ở `~/proxy`, chỉ cài **một lần**:

```bash
cp -r ~/quanlykho/deploy/proxy ~/proxy && mkdir -p ~/proxy/conf/sites
cd ~/proxy && docker compose up -d
```

Rồi chạy app:

```bash
cd ~/quanlykho/deploy
bash deploy.sh
curl https://api.indoor.pro.vn/api/health      # {"status":"ok"}
docker compose logs -f server                # xem log
```

Mở `https://indoor.pro.vn`, đăng nhập, xem danh sách, đính một ảnh chứng từ, xuất một file Excel.

Đăng nhập Google: thêm `https://indoor.pro.vn` vào *Authorized JavaScript origins* của OAuth client loại Web
(project Google Cloud `indoor`). Không cần sửa client Android.

## 6. Chuyển database từ Neon sang

`import-db.sh` chỉ đọc ở Neon, không ghi đè database đã có, và so số dòng từng bảng sau khi chép:

```bash
docker compose stop server                       # không ai được ghi trong lúc chép
SOURCE_URL='<DATABASE_URL của Neon>' bash import-db.sh kho_production
```

Rồi sửa `DATABASE_URL` trong `.env` thành `postgresql://kho:<POSTGRES_PASSWORD>@kho-db:5432/kho_production` và
`bash deploy.sh`. Với production phải dừng cả service trên Render trước khi chép.

## 7. App mobile (làm sau, khi VPS đã ổn)

App đang gọi `quanlykhoindoor1.onrender.com`. Để chuyển: đổi `EXPO_PUBLIC_API_URL` ở `eas.json` **và** trên máy chủ
EAS, thêm tên miền mới vào `src/lib/apiEnvironment.ts` (thiếu là app hiện nhãn `LOCAL`), đối chiếu fingerprint rồi OTA.
**Giữ Render production** tới khi không còn máy nào gọi vào đó.

## Backup lên Cloudflare R2

3 giờ sáng mỗi ngày: `backup.sh` chép database app đang dùng, đọc lại trọn file để chắc không hỏng, rồi đẩy lên bucket
R2 riêng cho backup. Giữ 30 bản hằng ngày, 12 bản đầu tháng, và 7 ngày gần nhất trên VPS.
Ảnh chứng từ nằm ở bucket R2 khác, **không** có trong backup này.

Cài lần đầu (root): cài rclone, chép `backup/kho-backup.*` vào `/etc/systemd/system/`, `systemctl enable --now kho-backup.timer`.
Nối R2: tạo bucket private riêng, tạo API token *Object Read & Write* chỉ cho bucket đó, rồi chạy
`bash backup/connect-r2.sh`. Key lưu ở `deploy/.env.backup`, tách khỏi `.env` để container của app không đọc được.

```bash
systemctl list-timers kho-backup.timer     # lần chạy kế tiếp
journalctl -u kho-backup -n 20             # kết quả các lần trước
bash backup/backup.sh                      # sao lưu ngay
```

Khôi phục vào một database MỚI, xem ổn rồi mới trỏ `DATABASE_URL` sang:

```bash
docker compose exec -T db createdb -U kho kho_khoi_phuc
docker compose exec -T db pg_restore -U kho -d kho_khoi_phuc --exit-on-error --single-transaction < file.dump
```

## Xem database từ máy dev

`ssh -N -L 5435:127.0.0.1:5432 deploy@IP_VPS` rồi nối `localhost:5435`, user `kho`. Tunnel làm database thật trông như
`localhost`, nên **đừng** đặt nó vào `PROD_COPY_DATABASE_URL`: lớp chặn của `dev:copy` không nhận ra.

## Cập nhật về sau

`git push` **không** tự deploy lên VPS: vào `~/quanlykho/deploy` chạy `bash deploy.sh`. 

Đổi `GOOGLE_CLIENT_ID` phải chạy lại `deploy.sh` (nướng vào web lúc build). Biến khác chỉ cần `docker compose up -d`.

## Thêm một app khác trên cùng VPS

Mỗi app một thư mục, một `.env`, một database và một tên miền con riêng (ví dụ `hrm.indoor.pro.vn`).

1. Thêm bản ghi A cho tên miền con, trỏ về IP VPS.
2. Trong `docker-compose.yml` của app: đặt `name:` riêng, **không** khai `ports`, đặt `mem_limit`, và nối phần cần ra
   internet vào mạng chung bằng một **bí danh riêng** (tên service như `server`, `web` dễ trùng với app khác):

   ```yaml
   services:
     web:
       networks:
         default:
         proxy: { aliases: [hrm-web] }
   networks:
     proxy: { external: true }
   ```

   Database của app thì chỉ để ở mạng `default`, đừng nối vào `proxy`.
3. Tạo `~/proxy/conf/sites/hrm.caddy`:

   ```
   hrm.indoor.pro.vn {
   	reverse_proxy hrm-web:3000
   }
   ```

4. Kiểm rồi nạp lại. Một file hỏng làm Caddy không khởi động lại được, kéo theo **mọi** app:

   ```bash
   cd ~/proxy
   docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile
   docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
   ```
