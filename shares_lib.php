<?php
// shares_lib.php - Links públicos (data/shares.json): validade, senha, permissão de download, acessos

function shares_file() {
    return __DIR__ . '/data/shares.json';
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

function share_expired($share) {
    return $share['expires'] !== null && $share['expires'] < time();
}

/** Secret used to sign the "password ok" cookie of a protected link. */
function shares_secret() {
    $keyFile = __DIR__ . '/.key';
    $key = file_exists($keyFile) ? (string)file_get_contents($keyFile) : '';
    return hash('sha256', 'kwx-share|' . $key);
}

function share_unlock_cookie_value($code, $share) {
    return hash_hmac('sha256', $code . '|' . $share['password'], shares_secret());
}
