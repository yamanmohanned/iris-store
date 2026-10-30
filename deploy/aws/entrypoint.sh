#!/bin/sh
# متجر آيريس على AWS: api/data و uploads مجلدان على قرص البيانات يحجبان ما في الصورة،
# فنعيد قبل كل تشغيل ملفات الحماية والكتالوج الأولي من هذا الإصدار (لا تُمس بيانات المالك).
set -eu

root=/var/www/html
for f in .htaccess index.html catalog.seed.json; do
  cp -f "/usr/src/iris/data/$f" "$root/api/data/$f"
done
for f in .htaccess index.html; do
  cp -f "/usr/src/iris/uploads/$f" "$root/uploads/$f"
done

# بلا كلمة مرور أولى لا يمكن دخول اللوحة (الخادم يرد 503 برسالة واضحة)؛ نذكّر في السجل فقط
secret="${IRIS_ADMIN_PASSWORD_FILE:-}"
if [ -z "${IRIS_ADMIN_PASSWORD:-}" ] && { [ -z "$secret" ] || [ ! -s "$secret" ]; } && [ ! -f "$root/api/data/auth.php" ]; then
  echo "iris: no first owner password (SSM parameter) and none saved yet - admin login is disabled" >&2
fi

exec "$@"
