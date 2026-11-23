# syntax=docker/dockerfile:1
# ═══════════════════════════════════════════════════════════════
#  متجر آيريس على AWS — صورة الخادم: Apache + PHP مع الواجهة المبنية وواجهة PHP
#  تُبنى من مجلد الحزمة release/aws (npm run package:aws)، لا من جذر المستودع.
# ═══════════════════════════════════════════════════════════════

# النسخة مثبتة بالبصمة: لا تتغير الصورة تحت المتجر دون قصد. للتحديث: غيّر الوسم والبصمة معاً (docs/AWS-DEPLOYMENT.md §8).
FROM php:8.6.0RC7-apache@sha256:909de12becaed2b74c9188e4f152b63723d13708f2b08489c1ef44045bbfbaea

# PHP2Shell (CVE-2026-109618 وCVE-2026-109619): الإصلاح في 8.4.27 — لا يُبنى المتجر على محرك أقدم
RUN php -r 'exit(version_compare(PHP_VERSION, "8.4.27", ">=") ? 0 : 1);' \
 || (echo "PHP $(php -r 'echo PHP_VERSION;') lacks the PHP2Shell fix" >&2; exit 1)

# وحدات Apache التي يحتاجها .htaccess فقط، وإزالة ما لا يُستخدم (فهارس المجلدات، صفحة الحالة، CGI)
# (سجل الزيارات يكتبه Caddy بعنوان الزائر الحقيقي، فلا نكرره هنا؛ أخطاء Apache وPHP تبقى في سجل الحاوية)
RUN a2enmod rewrite headers setenvif deflate mime remoteip \
 && a2dismod -f autoindex status negotiation auth_basic authn_file authz_user access_compat \
 && a2disconf other-vhosts-access-log \
 && sed -ri 's/^Listen 80$/Listen 8080/' /etc/apache2/ports.conf \
 && sed -ri -e 's/<VirtualHost \*:80>/<VirtualHost *:8080>/' -e '/CustomLog/d' /etc/apache2/sites-available/000-default.conf \
 && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"

COPY php-iris.ini "$PHP_INI_DIR/conf.d/zz-iris.ini"
COPY apache-iris.conf /etc/apache2/conf-available/zz-iris.conf
RUN a2enconf zz-iris && apache2ctl -t

# المتجر: ملفات للقراءة فقط يملكها root؛ www-data يكتب في api/data و uploads وحدهما (مجلدان على قرص البيانات)
COPY site/ /var/www/html/
COPY config.php /var/www/html/api/config.php
COPY entrypoint.sh /usr/local/bin/iris-entrypoint
RUN set -eux; \
    chown -R root:root /var/www/html; \
    find /var/www/html -type d -exec chmod 755 {} +; \
    find /var/www/html -type f -exec chmod 644 {} +; \
    chmod 755 /usr/local/bin/iris-entrypoint; \
    # نسخ أصلية من ملفات الحماية والكتالوج الأولي: قرص البيانات يحجب ما في الصورة، فتعيدها iris-entrypoint عند كل تشغيل
    mkdir -p /usr/src/iris; \
    cp -a /var/www/html/api/data /usr/src/iris/data; \
    cp -a /var/www/html/uploads /usr/src/iris/uploads; \
    chown -R www-data:www-data /var/www/html/api/data /var/www/html/uploads; \
    chmod 750 /var/www/html/api/data; \
    php -l /var/www/html/api/config.php >/dev/null

# Apache كمستخدم عادي على منفذ 8080 (Caddy أمامه)، وملفات النظام للقراءة فقط (compose.yaml)
USER www-data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS -o /dev/null 'http://127.0.0.1:8080/api/index.php?r=health' || exit 1
ENTRYPOINT ["iris-entrypoint"]
CMD ["apache2-foreground"]
