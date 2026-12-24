#!/usr/bin/env bash
# Cài VPS Ubuntu 24.04 mới tinh. Chạy bằng root, chạy lại nhiều lần được.
#   bash setup-vps.sh              cài đặt
#   bash setup-vps.sh --lock-ssh   tắt đăng nhập bằng mật khẩu (sau khi đã thử vào được bằng key)
set -euo pipefail
APP_USER=deploy

[ "$(id -u)" = 0 ] || { echo "Phải chạy bằng root."; exit 1; }

if [ "${1:-}" = "--lock-ssh" ]; then
  [ -s "/home/$APP_USER/.ssh/authorized_keys" ] || { echo "User $APP_USER chưa có SSH key, dừng lại để khỏi tự khoá mình ra ngoài."; exit 1; }
  # sshd lấy giá trị ĐẦU TIÊN gặp được, nên tên phải đứng trước 50-cloud-init.conf.
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-lock.conf
  sshd -t
  systemctl reload ssh
  echo "Đã tắt đăng nhập bằng mật khẩu. GIỮ cửa sổ này, mở cửa sổ khác thử vào lại trước khi thoát."
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get upgrade -y
apt-get install -y ca-certificates curl git ufw fail2ban unattended-upgrades

if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

# next build ngốn RAM; máy 2 GB không có swap là bị kill giữa chừng.
if [ -z "$(swapon --show)" ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

id "$APP_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$APP_USER"
usermod -aG docker "$APP_USER"
install -d -m 700 -o "$APP_USER" -g "$APP_USER" "/home/$APP_USER/.ssh"
if [ -s /root/.ssh/authorized_keys ] && [ ! -s "/home/$APP_USER/.ssh/authorized_keys" ]; then
  install -m 600 -o "$APP_USER" -g "$APP_USER" /root/.ssh/authorized_keys "/home/$APP_USER/.ssh/authorized_keys"
fi

# Cho qua đúng các cổng sshd đang nghe, phòng khi nhà cung cấp không dùng cổng 22.
sshd -T | awk '$1 == "port" { print $2 }' | while read -r port; do ufw allow "$port/tcp"; done
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

systemctl enable --now docker fail2ban unattended-upgrades
echo "Xong. Bước tiếp theo xem deploy/README.md."
