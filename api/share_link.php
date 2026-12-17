<?php
// api/share_link.php - Link público rápido (sem validade) para um caminho; reaproveita o existente
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/shares_lib.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new Exception('Método inválido');
    $input = json_decode(file_get_contents('php://input'), true) ?: [];
    $abs = get_absolute_path($input['path'] ?? '');
    if (!file_exists($abs)) throw new Exception('Item não encontrado.');
    $path = get_relative_path($abs);

    $root = share_base(['root' => null], WORKSPACE_ROOT);
    $shares = shares_load();
    foreach ($shares as $hash => $s) {
        if ($s['path'] === $path && strcasecmp(share_base($s, WORKSPACE_ROOT), $root) === 0 && !share_expired($s) && empty($s['password'])) {
            echo json_encode(['success' => true, 'hash' => $hash, 'path' => $path]);
            exit;
        }
    }
    $hash = bin2hex(random_bytes(12));
    $shares[$hash] = ['path' => $path, 'root' => $root, 'created' => time(), 'expires' => null, 'password' => null, 'allow_download' => true, 'allow_zip' => true, 'hits' => 0];
    if (!shares_save($shares)) throw new Exception('Falha ao salvar o link de compartilhamento. Verifique permissões da pasta data.');
    echo json_encode(['success' => true, 'hash' => $hash, 'path' => $path]);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
}
