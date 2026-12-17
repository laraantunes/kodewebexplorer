<?php
// api/shares.php - Tela "Links compartilhados": listar, criar, revogar, renovar
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/shares_lib.php';

function share_expiry_from_days($days) {
    $days = (int)$days;
    return $days > 0 ? time() + $days * 86400 : null;
}

try {
    switch ($action) {
        case 'list':
            $items = [];
            $current = share_base(['root' => null], WORKSPACE_ROOT);
            foreach (shares_load() as $hash => $s) {
                $base = share_base($s, WORKSPACE_ROOT);
                $other = strcasecmp($base, $current) !== 0;
                $abs = $other ? $base . ($s['path'] === '' ? '' : '/' . $s['path']) : get_absolute_path($s['path']);
                $items[] = [
                    'code' => $hash,
                    'path' => $s['path'],
                    'name' => $s['path'] === '' ? 'Raiz' : basename($s['path']),
                    'is_dir' => is_dir($abs),
                    'exists' => file_exists($abs),
                    'created' => $s['created'] ? date('d/m/Y', $s['created']) : '',
                    'expires' => $s['expires'] ? date('d/m/Y', $s['expires']) : null,
                    'expired' => share_expired($s),
                    'has_password' => !empty($s['password']),
                    'allow_download' => $s['allow_download'],
                    'allow_zip' => $s['allow_zip'],
                    'hits' => $s['hits'],
                    // Link of another workspace: shown with its folder name
                    'workspace' => $other ? (basename($base) ?: $base) : '',
                ];
            }
            usort($items, fn($a, $b) => ($a['expired'] <=> $b['expired']) ?: strcmp($a['name'], $b['name']));
            echo json_encode(['success' => true, 'items' => $items]);
            break;

        case 'create':
            $path = get_decoded_param_simple('path');
            $abs = get_absolute_path($path);
            if (!file_exists($abs)) throw new Exception("Item não encontrado.");
            $rel = get_relative_path($abs);
            $password = (string)($_POST['password'] ?? '');
            $shares = shares_load();
            $code = bin2hex(random_bytes(12));
            $shares[$code] = [
                'path' => $rel,
                'root' => share_base(['root' => null], WORKSPACE_ROOT),
                'created' => time(),
                'expires' => share_expiry_from_days($_POST['days'] ?? 7),
                'password' => $password !== '' ? password_hash($password, PASSWORD_DEFAULT) : null,
                'allow_download' => ($_POST['allow_download'] ?? '1') === '1',
                'allow_zip' => ($_POST['allow_zip'] ?? '0') === '1',
                'hits' => 0,
            ];
            if (!shares_save($shares)) throw new Exception("Falha ao salvar o link. Verifique as permissões da pasta data.");
            echo json_encode(['success' => true, 'code' => $code]);
            break;

        case 'revoke':
            $code = (string)($_POST['code'] ?? '');
            $shares = shares_load();
            if (!isset($shares[$code])) throw new Exception("Link não encontrado.");
            unset($shares[$code]);
            shares_save($shares);
            echo json_encode(['success' => true, 'message' => 'Link revogado: ele não abre mais.']);
            break;

        case 'renew':
            $code = (string)($_POST['code'] ?? '');
            $shares = shares_load();
            if (!isset($shares[$code])) throw new Exception("Link não encontrado.");
            $shares[$code]['expires'] = share_expiry_from_days($_POST['days'] ?? 7);
            shares_save($shares);
            echo json_encode(['success' => true, 'message' => 'Validade renovada.']);
            break;

        default:
            throw new Exception("Ação desconhecida em shares.php");
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

function get_decoded_param_simple($key) {
    if (isset($_POST[$key . '_b64'])) {
        $d = base64_decode($_POST[$key . '_b64'], true);
        if ($d === false) throw new Exception("Parâmetro inválido.");
        return $d;
    }
    return (string)($_POST[$key] ?? '');
}
