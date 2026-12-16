<?php
// session.php - Gerenciador de sessões e armazenamento seguro do KodeWeb Explorer

$session_path = __DIR__ . '/data/sessions';

// Fallback para Docker: se não conseguir escrever na pasta mapeada do Windows
if (file_exists('/.dockerenv')) {
    $session_path = '/tmp/kodeweb_sessions';
}

if (!is_dir($session_path)) {
    @mkdir($session_path, 0777, true);
    if (!file_exists(__DIR__ . '/data/.htaccess')) {
        @file_put_contents(__DIR__ . '/data/.htaccess', "Require all denied\nDeny from all");
    }
}
session_save_path($session_path);

$lifetime = 2592000; // 30 dias de permanência
ini_set('session.gc_maxlifetime', $lifetime);
ini_set('session.use_strict_mode', '1');
// Cookie próprio: outros apps no mesmo host (IDE, Lite) não podem compartilhar o mesmo nome
session_name('KWEXPLORERSESSID');

require_once __DIR__ . '/config.php';
$is_localhost = (isset($local) && $local) || in_array($_SERVER['HTTP_HOST'] ?? '', ['localhost', '127.0.0.1', '::1']) || in_array($_SERVER['SERVER_NAME'] ?? '', ['localhost', '127.0.0.1', '::1']);

$is_secure = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') || 
             (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');

// Se for localhost OU se a conexão atual não for HTTPS, não podemos forçar secure=true (o navegador rejeita o cookie)
if ($is_localhost || !$is_secure) {
    session_set_cookie_params([
        'lifetime' => $lifetime,
        'path' => '/',
        'secure' => false,
        'httponly' => true,
        'samesite' => 'Lax'
    ]);
} else {
    session_set_cookie_params([
        'lifetime' => $lifetime,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'None'
    ]);
}

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Token CSRF por sessão: o front-end envia no header X-CSRF-Token em todo POST.
if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

function kwx_csrf_token() {
    return $_SESSION['csrf_token'] ?? '';
}

function kwx_csrf_valid() {
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['_csrf'] ?? '');
    $expected = $_SESSION['csrf_token'] ?? '';
    return is_string($sent) && $expected !== '' && hash_equals($expected, $sent);
}
