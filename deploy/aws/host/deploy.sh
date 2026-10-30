#!/bin/bash
# ═══════════════════════════════════════════════════════════════
#  متجر آيريس على AWS — ينشر إصداراً مفكوكاً على الخادم. يستدعيه /opt/iris/bin/iris-deploy (أنشأه قالب CloudFormation):
#    iris-deploy                      أحدث إصدار في s3://<bucket>/releases/latest.tar.gz
#    iris-deploy releases/<name>.tar.gz   إصدار بعينه
#    iris-deploy --rollback           الإصدار السابق على هذا الخادم
#  الخطوات: كلمة المرور الأولى من SSM ← iris.env ← بناء الصورة وتشغيل الحاويتين ← فحص ← تحديث current.
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

src="$(cd "${1:?usage: deploy.sh <extracted-release-dir>}" && pwd)"
# shellcheck disable=SC1091
. /etc/iris/stack.env
: "${AWS_REGION:?}" "${IRIS_DOMAIN:?}" "${IRIS_STORAGE:?}" "${IRIS_LOG_GROUP:?}"

releases=/opt/iris/releases
version="$(head -n 1 "$src/VERSION" 2>/dev/null | tr -cd 'A-Za-z0-9._-' || true)"
if [ ! -f "$src/compose.yaml" ] || [ ! -f "$src/Dockerfile" ] || [ ! -d "$src/site" ]; then
  echo "iris: $src is not a release bundle" >&2
  exit 1
fi

# 1) الإصدار في مكانه النهائي (الإرجاع يعيد تشغيل مجلد موجود هناك أصلاً)
case "$src" in
  "$releases"/*) dir="$src" ;;
  *)
    dir="$releases/$(date -u +%Y%m%d-%H%M%S)-${version:-unknown}"
    mkdir -p "$releases"
    mv "$src" "$dir"
    ;;
esac
name="$(basename "$dir")"

# 2) مجلدات البيانات (قرص منفصل مشفّر) بملكية www-data داخل الحاوية (uid 33)
install -d -o 33 -g 33 -m 750 "$IRIS_STORAGE/data" "$IRIS_STORAGE/uploads"
install -d -m 700 "$IRIS_STORAGE/caddy/data" "$IRIS_STORAGE/caddy/config"
[ -f "$IRIS_STORAGE/data/.lock" ] || install -o 33 -g 33 -m 640 /dev/null "$IRIS_STORAGE/data/.lock"

# 3) كلمة المرور الأولى من SSM (SecureString) إلى ملف سري يقرؤه www-data وحده؛ فارغ إن لم يُنشأ المعامل
umask 077
install -d -m 700 /opt/iris/secrets
password=""
if [ -n "${IRIS_ADMIN_PASSWORD_PARAM:-}" ]; then
  password="$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption --name "$IRIS_ADMIN_PASSWORD_PARAM" \
    --query Parameter.Value --output text 2>/dev/null)" || password=""
fi
printf '%s' "$password" > /opt/iris/secrets/admin_password.new
unset password
chown 33:33 /opt/iris/secrets/admin_password.new
chmod 400 /opt/iris/secrets/admin_password.new
mv -f /opt/iris/secrets/admin_password.new /opt/iris/secrets/admin_password

# نسخة التجربة لا تُفهرس أبداً: بلا site_url يرد الخادم noindex على كل صفحة وrobots.txt يمنع كل شيء
site_url=""
[ "${IRIS_STAGE:-production}" = "production" ] && site_url="https://$IRIS_DOMAIN"

cat > /opt/iris/iris.env <<EOF
AWS_REGION=$AWS_REGION
IRIS_LOG_GROUP=$IRIS_LOG_GROUP
IRIS_DOMAIN=$IRIS_DOMAIN
IRIS_SITE_URL=$site_url
IRIS_ADMIN_USER=${IRIS_ADMIN_USER:-owner}
IRIS_NOTIFY_EMAIL=${IRIS_NOTIFY_EMAIL:-}
IRIS_STORAGE=$IRIS_STORAGE
IRIS_SECRETS=/opt/iris/secrets
IRIS_RELEASE=$name
EOF
umask 022

# 4) بناء الصورة (PHP مثبت بالبصمة) وتشغيل الحاويتين؛ --wait ينتظر فحص صحة Apache
cd "$dir"
compose=(docker compose --project-name iris --env-file /opt/iris/iris.env -f compose.yaml -f compose.aws.yaml)
"${compose[@]}" build --pull
"${compose[@]}" up -d --remove-orphans --wait --wait-timeout 180

# 5) فحص من الخادم نفسه: Apache يرد، وCaddy يحوّل HTTP إلى HTTPS
"${compose[@]}" exec -T app curl -fsS -o /dev/null 'http://127.0.0.1:8080/api/index.php?r=health'
code="$(curl -sS -o /dev/null -w '%{http_code}' --resolve "$IRIS_DOMAIN:80:127.0.0.1" "http://$IRIS_DOMAIN/" || true)"
[ "$code" = "308" ] || [ "$code" = "301" ] || { echo "iris: Caddy did not redirect HTTP (got $code)" >&2; exit 1; }
https_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 --resolve "$IRIS_DOMAIN:443:127.0.0.1" "https://$IRIS_DOMAIN/" || true)"
if [ "$https_code" != "200" ]; then
  echo "iris: HTTPS not ready yet (got ${https_code:-none}). Normal until the DNS A record points here and Caddy gets the certificate." >&2
fi

# 6) هذا الإصدار هو الحالي؛ نُبقي آخر 5 إصدارات للإرجاع
ln -sfn "$dir" /opt/iris/current.new && mv -Tf /opt/iris/current.new /opt/iris/current
find "$releases" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -5 | while read -r old; do
  docker image rm -f "iris-store-app:$(basename "$old")" >/dev/null 2>&1 || true
  rm -rf "$old"
done
docker image prune -f >/dev/null
echo "iris: deployed $name"
