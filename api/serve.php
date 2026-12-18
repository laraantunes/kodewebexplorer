<?php
// api/serve.php - Servidor de mídias e documentos protegidos para visualização em modal
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/media_lib.php';

$path = $_GET['path'] ?? '';
$absPath = get_absolute_path($path);

if (!file_exists($absPath) || is_dir($absPath)) {
    http_response_code(404);
    die("Arquivo não localizado.");
}

$ext = strtolower(pathinfo($absPath, PATHINFO_EXTENSION));
$headers = [];
// SVG/HTML abertos pelo visualizador não podem rodar script com a sessão do Explorer
if (in_array($ext, ['svg', 'html', 'htm', 'xhtml', 'xml'], true)) {
    $headers[] = "Content-Security-Policy: sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'";
}

// Range lets videos and songs jump to any point without downloading everything first
kwx_send_file($absPath, kwx_mime_of($absPath), [
    'cache' => 'private, max-age=3600',
    'headers' => $headers,
]);
