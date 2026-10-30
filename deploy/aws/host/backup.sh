#!/bin/bash
# متجر آيريس على AWS — نسخة يومية من بيانات المتجر (الطلبات، الكتالوج، الحسابات، ربط إنستغرام) إلى S3،
# وقياس امتلاء قرص البيانات في CloudWatch. يشغّله iris-backup.timer (أنشأه قالب CloudFormation).
# الصور والفيديو تحميها لقطات قرص البيانات اليومية (DLM)؛ هذه النسخة صغيرة وسهلة الاسترجاع.
set -euo pipefail
# shellcheck disable=SC1091
. /etc/iris/stack.env
: "${AWS_REGION:?}" "${IRIS_BUCKET:?}" "${IRIS_STORAGE:?}" "${IRIS_STACK:?}"

data="$IRIS_STORAGE/data"
lock="$data/.lock"
[ -f "$lock" ] || install -o 33 -g 33 -m 640 /dev/null "$lock"
tmp="$(mktemp /tmp/iris-backup.XXXXXX)"
trap 'rm -f "$tmp"' EXIT

# نفس القفل الذي يأخذه PHP قبل كل كتابة (iris_locked): لقطة متسقة للطلبات والمخزون
flock "$lock" tar -czf "$tmp" -C "$IRIS_STORAGE" --exclude='data/sessions' --exclude='data/*.tmp' --exclude='data/.lock' data
aws s3 cp --only-show-errors --region "$AWS_REGION" --sse AES256 "$tmp" "s3://$IRIS_BUCKET/backups/$(date -u +%Y/%m/%d-%H%M%S)-data.tar.gz"

used="$(df --output=pcent "$IRIS_STORAGE" | tail -n 1 | tr -cd '0-9')"
aws cloudwatch put-metric-data --region "$AWS_REGION" --namespace IrisStore --metric-name DataDiskUsedPercent \
  --dimensions "Stack=$IRIS_STACK" --unit Percent --value "${used:-0}"
echo "iris: backup done, data disk ${used}% used"
