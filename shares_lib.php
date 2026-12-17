<?php
// shares_lib.php - Links públicos (data/shares.json): validade, senha, permissão de download, acessos

require_once __DIR__ . '/config.php';

function shares_file() {
    return kwx_data_dir() . '/shares.json';
}

/** Loads the links; old entries ("hash": "path") become the new format. */
function shares_load() {
    $file = shares_file();
    $raw = file_exists($file) ? json_decode((string)file_get_contents($file), true) : [];
    if (!is_array($raw)) $raw = [];
    $out = [];
    foreach ($raw as $hash => $v) {
        if (is_string($v)) {
            $v = ['path' => $v];
        }
        if (!is_array($v) || !isset($v['path'])) continue;
        $out[$hash] = [
            'path' => (string)$v['path'],
            // Root folder (workspace) the path is relative to; null = older links, use the current root
            'root' => isset($v['root']) && is_string($v['root']) && $v['root'] !== '' ? $v['root'] : null,
            'created' => (int)($v['created'] ?? 0),
            'expires' => isset($v['expires']) && $v['expires'] ? (int)$v['expires'] : null,
            'password' => $v['password'] ?? null, // password_hash()
            'allow_download' => array_key_exists('allow_download', $v) ? (bool)$v['allow_download'] : true,
            'allow_zip' => array_key_exists('allow_zip', $v) ? (bool)$v['allow_zip'] : true,
            'hits' => (int)($v['hits'] ?? 0),
        ];
    }
    return $out;
}

function shares_save($shares) {
    return file_put_contents(shares_file(), json_encode($shares, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX) !== false;
}

/** Folder the link's path is relative to: its own root, or the current one for older links. */
function share_base($share, $currentRoot) {
    $base = rtrim(str_replace('\\', '/', $share['root'] ?? $currentRoot), '/');
    if ($base === '') return '/';
    if (preg_match('/^[A-Za-z]:$/', $base)) return $base . '/';
    return $base;
}

/**
 * Older links (without root) get the given root when their item exists there, so switching
 * workspaces doesn't change what they show. Links whose item isn't there are left as they were.
 */
function shares_stamp_root($root) {
    $base = share_base(['root' => null], $root);
    $shares = shares_load();
    $changed = false;
    foreach ($shares as &$s) {
        if ($s['root'] !== null) continue;
        $dir = trim(str_replace('\\', '/', $s['path']), '/');
        if (file_exists(rtrim($base, '/') . '/' . $dir)) { $s['root'] = $base; $changed = true; }
    }
    unset($s);
    if ($changed) shares_save($shares);
}

function share_expired($share) {
    return $share['expires'] !== null && $share['expires'] < time();
}

/** Secret used to sign the "password ok" cookie of a protected link. */
function shares_secret() {
    $keyFile = kwx_key_file();
    $key = file_exists($keyFile) ? (string)file_get_contents($keyFile) : '';
    return hash('sha256', 'kwx-share|' . $key);
}

function share_unlock_cookie_value($code, $share) {
    return hash_hmac('sha256', $code . '|' . $share['password'], shares_secret());
}
