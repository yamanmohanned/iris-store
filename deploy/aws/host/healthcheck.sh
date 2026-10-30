#!/bin/bash
# متجر آيريس على AWS — فحص صحة كل 5 دقائق (iris-health.timer): نفس ما يراه الزبون عبر HTTPS
# (شهادة صالحة، Caddy، Apache، PHP، قرص البيانات قابل للكتابة)، والنتيجة 1 أو 0 في CloudWatch.
# المنبّه SiteDownAlarm في القالب يرسل بريداً بعد فحصين فاشلين متتاليين.
set -uo pipefail
# shellcheck disable=SC1091
. /etc/iris/stack.env

healthy=0
body="$(curl -sS --max-time 15 --resolve "$IRIS_DOMAIN:443:127.0.0.1" "https://$IRIS_DOMAIN/api/index.php?r=health" 2>&1)"
if printf '%s' "$body" | grep -q '"ok":true' && printf '%s' "$body" | grep -q '"writable":true'; then
  healthy=1
else
  echo "iris: health check failed: $(printf '%s' "$body" | head -c 300)" >&2
fi
aws cloudwatch put-metric-data --region "$AWS_REGION" --namespace IrisStore --metric-name SiteHealthy \
  --dimensions "Stack=$IRIS_STACK" --unit Count --value "$healthy"
