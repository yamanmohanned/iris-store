<?php
/**
 * إعدادات متجر آيريس على AWS — تحل محل api/config.php داخل الحاوية (deploy/aws/Dockerfile).
 * القيم من متغيرات البيئة التي يكتبها الخادم في /opt/iris/iris.env، وكلمة المرور الأولى من ملف سري
 * (Docker secret يكتبه iris-deploy من AWS SSM Parameter Store)، فلا تحمل الحزمة ولا الصورة أي سر.
 * نفس مفاتيح server/api/config.php.
 *
 * ▸ كلمة مرور المالك هنا لأول دخول فقط: بعد تغييرها من لوحة الإدارة تُحفظ مشفّرة في api/data ويُتجاهل ما هنا.
 * ▸ عنوان الزائر: Apache يأخذه من ترويسة X-Real-IP التي يكتبها Caddy (mod_remoteip)، فيبقى trusted_ip_header فارغاً.
 */

if (!defined('IRIS_API')) {
    http_response_code(403);
    exit;
}

$iris_env = function ($name, $default = '') {
    $value = getenv($name);
    return $value === false || trim($value) === '' ? $default : trim($value);
};

/** كلمة المرور الأولى: من الملف السري إن وُجد (لا تظهر في docker inspect)، وإلا من متغير البيئة. */
$iris_password = function () use ($iris_env) {
    $file = $iris_env('IRIS_ADMIN_PASSWORD_FILE');
    if ($file !== '' && is_file($file) && is_readable($file)) {
        $value = rtrim((string) file_get_contents($file), "\r\n");
        if ($value !== '') {
            return $value;
        }
    }
    return $iris_env('IRIS_ADMIN_PASSWORD', 'CHANGE-ME');
};

return array(
    'admin_username' => $iris_env('IRIS_ADMIN_USER', 'owner'),
    'admin_password' => $iris_password(),
    'admin_name' => $iris_env('IRIS_ADMIN_NAME', 'مالك المتجر'),
    'site_url' => $iris_env('IRIS_SITE_URL'),
    'trusted_ip_header' => '',
    'notify_email' => $iris_env('IRIS_NOTIFY_EMAIL'),
    'shipping_fee' => 5000,
    'free_shipping_threshold' => 50000,
);
