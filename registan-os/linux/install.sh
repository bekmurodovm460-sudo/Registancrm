#!/bin/bash
# Registan OS (kompyuter uchun) o'rnatuvchisi.
#
# Oldin shart: kompyuterga oddiy Ubuntu yoki Debian O'RNATILGAN bo'lishi kerak
# (Windows bilan birga, "install alongside Windows" tanlovi bilan — bu Ubuntu
# o'rnatuvchisining o'z rasmiy imkoniyati, diskni butunlay o'chirmaydi).
# Shu skript O'SHA Linux ichida, bir marta, ishga tushiriladi.
#
# Natija: kompyuter yoqilganda GRUB menyusidan "Registan OS" tanlansa, to'g'ridan
# to'g'ri ushbu kiosk ekraniga kiradi (boshqa Linux ish stoli ko'rinmaydi).
# Windows bilan birga ishlashda davom etadi — GRUB menyusidan uni ham tanlash
# mumkin.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Bu skriptni root sifatida ishga tushiring: sudo bash install.sh" >&2
  exit 1
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR=/opt/registan-os

echo "== 1/5: Kerakli dasturlar o'rnatilmoqda =="
apt-get update -qq
apt-get install -y --no-install-recommends \
  chromium openbox lightdm unclutter python3 \
  cups printer-driver-gutenprint system-config-printer x11-xserver-utils \
  >/dev/null

echo "== 2/5: 'registan' foydalanuvchisi tayyorlanmoqda =="
id registan &>/dev/null || useradd -m -s /bin/bash -G lpadmin registan

echo "== 3/5: Registan OS fayllari joylashtirilmoqda =="
mkdir -p "$APP_DIR"
cp -r "$HERE/../desktop/." "$APP_DIR/"
cp "$HERE/registan-kiosk.sh" "$APP_DIR/kiosk.sh"
cp "$HERE/agent.py" "$APP_DIR/agent.py"
chmod +x "$APP_DIR/kiosk.sh" "$APP_DIR/agent.py"
chown -R registan:registan "$APP_DIR"

mkdir -p /etc/xdg/openbox
cp "$HERE/openbox-rc.xml" /etc/xdg/openbox/rc.xml

mkdir -p "/home/registan/.config/openbox"
cat > "/home/registan/.config/openbox/autostart" <<AUTOSTART
#!/bin/bash
"$APP_DIR/kiosk.sh" &
AUTOSTART
chown -R registan:registan /home/registan/.config

echo "== 4/5: 'registan' avtomatik tizimga kirishi sozlanmoqda =="
mkdir -p /etc/lightdm/lightdm.conf.d
cat > /etc/lightdm/lightdm.conf.d/50-registan-os.conf <<LIGHTDM
[Seat:*]
autologin-user=registan
autologin-session=openbox
user-session=openbox
LIGHTDM

echo "== 5/5: Markazga ulanish agenti (CRM nazorati) yoqilmoqda =="
cp "$HERE/registan.service" /etc/systemd/system/registan-os.service
systemctl daemon-reload
systemctl enable registan-os.service

echo
echo "Deyarli tayyor. Oxirgi qadam: CRM'dan ('📱💻 Qurilmalar' bo'limi,"
echo "'➕ Kompyuter qo'shish') olingan ULASH KODINI kiriting:"
read -rp "Ulash kodi: " CODE
sudo -u registan python3 "$APP_DIR/agent.py" enroll "$CODE"

echo
echo "O'rnatish tugadi. Kompyuterni qayta ishga tushiring: 'Registan OS'"
echo "endi GRUB menyusida ko'rinadi (Windows bilan bir qatorda)."
