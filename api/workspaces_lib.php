<?php
// api/workspaces_lib.php - Workspaces list (data/workspaces.json): name, path and last use.
// The default folder (parent of the Explorer) is always on the list.

const KWX_WS_MAX = 50;

function kwx_ws_file() {
    $dir = dirname(__DIR__) . '/data';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    return $dir . '/workspaces.json';
}

/** Forward slashes, no trailing slash (but keeps "C:/" and "/"). */
function kwx_ws_norm($path) {
    $p = str_replace(['\\', '"', "\r", "\n", "\0"], ['/', '', '', '', ''], trim((string)$path));
    if ($p === '') return '';
    $p = preg_replace('#/+#', '/', $p);
    $p = rtrim($p, '/');
    if ($p === '') return '/';
    if (preg_match('/^[A-Za-z]:$/', $p)) $p .= '/';
    return $p;
}

/** Key used to compare two paths (resolved, and case-insensitive on Windows). */
function kwx_ws_key($path) {
    $real = @realpath($path);
    $p = kwx_ws_norm($real !== false ? $real : $path);
    return DIRECTORY_SEPARATOR === '\\' ? strtolower($p) : $p;
}

function kwx_ws_default_path() {
    $p = dirname(__DIR__, 2);
    $real = @realpath($p);
    return kwx_ws_norm($real !== false ? $real : $p);
}

function kwx_ws_label($path) {
    $base = basename(rtrim($path, '/'));
    return $base !== '' ? $base : $path;
}

/** Loads the list; the old format (array of paths) becomes [{name, path, last_used}]. */
function kwx_ws_load() {
    $file = kwx_ws_file();
    $raw = is_file($file) ? json_decode((string)@file_get_contents($file), true) : [];
    if (!is_array($raw)) $raw = [];
    $items = [];
    $seen = [];
    foreach ($raw as $entry) {
        if (is_string($entry)) $entry = ['path' => $entry];
        if (!is_array($entry) || !isset($entry['path']) || !is_string($entry['path'])) continue;
        $path = kwx_ws_norm($entry['path']);
        if ($path === '') continue;
        $key = kwx_ws_key($path);
        if (isset($seen[$key])) continue;
        $seen[$key] = true;
        $items[] = [
            'name' => trim((string)($entry['name'] ?? '')),
            'path' => $path,
            'last_used' => (int)($entry['last_used'] ?? 0),
        ];
    }
    return $items;
}

function kwx_ws_save($items) {
    $out = [];
    foreach ($items as $it) {
        $row = ['path' => $it['path']];
        if ($it['name'] !== '') $row['name'] = $it['name'];
        if ($it['last_used']) $row['last_used'] = $it['last_used'];
        $out[] = $row;
    }
    if (@file_put_contents(kwx_ws_file(), json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX) === false) {
        throw new Exception("Falha ao salvar a lista de workspaces. Verifique as permissões da pasta data.");
    }
}

/** List for the screen: default first, then the active one, then by last use. */
function kwx_ws_list($activeRoot) {
    $items = kwx_ws_load();
    $defaultPath = kwx_ws_default_path();
    $defaultKey = kwx_ws_key($defaultPath);
    $activeKey = kwx_ws_key($activeRoot);
    $keys = array_map(fn($it) => kwx_ws_key($it['path']), $items);
    if (!in_array($defaultKey, $keys, true)) {
        array_unshift($items, ['name' => '', 'path' => $defaultPath, 'last_used' => 0]);
    }
    if ($activeKey !== $defaultKey && !in_array($activeKey, $keys, true)) {
        $items[] = ['name' => '', 'path' => kwx_ws_norm($activeRoot), 'last_used' => time()];
    }
    $out = [];
    foreach ($items as $it) {
        $key = kwx_ws_key($it['path']);
        $out[] = [
            'name' => $it['name'] !== '' ? $it['name'] : kwx_ws_label($it['path']),
            'custom_name' => $it['name'],
            'path' => $it['path'],
            'last_used' => $it['last_used'],
            'is_default' => $key === $defaultKey,
            'is_active' => $key === $activeKey,
            'exists' => is_dir($it['path']),
        ];
    }
    usort($out, function ($a, $b) {
        if ($a['is_default'] !== $b['is_default']) return $a['is_default'] ? -1 : 1;
        if ($a['is_active'] !== $b['is_active']) return $a['is_active'] ? -1 : 1;
        return $b['last_used'] <=> $a['last_used'] ?: strcasecmp($a['name'], $b['name']);
    });
    return $out;
}

/** Checks the folder and adds it. Returns the normalized path. */
function kwx_ws_add($name, $path) {
    $path = kwx_ws_norm($path);
    if ($path === '') throw new Exception("Informe o caminho da pasta.");
    if (!is_dir($path)) throw new Exception("A pasta '$path' não existe no servidor.");
    if (!is_readable($path)) throw new Exception("Sem permissão para ler a pasta '$path'.");
    $real = @realpath($path);
    if ($real !== false) $path = kwx_ws_norm($real);
    $name = trim(str_replace(["\r", "\n"], ' ', (string)$name));
    $name = function_exists('mb_substr') ? mb_substr($name, 0, 60) : substr($name, 0, 60);

    $items = kwx_ws_load();
    $key = kwx_ws_key($path);
    if ($key === kwx_ws_key(kwx_ws_default_path())) throw new Exception("Essa é a pasta padrão: ela já está na lista.");
    foreach ($items as $it) {
        if (kwx_ws_key($it['path']) === $key) throw new Exception("Essa pasta já está na lista.");
    }
    if (count($items) >= KWX_WS_MAX) throw new Exception("A lista chegou ao limite de " . KWX_WS_MAX . " workspaces.");
    $items[] = ['name' => $name, 'path' => $path, 'last_used' => 0];
    kwx_ws_save($items);
    return $path;
}

function kwx_ws_remove($path, $activeRoot) {
    $key = kwx_ws_key($path);
    if ($key === kwx_ws_key(kwx_ws_default_path())) throw new Exception("A pasta padrão fica sempre na lista.");
    if ($key === kwx_ws_key($activeRoot)) throw new Exception("Esse é o workspace aberto agora: troque de workspace antes de remover.");
    $items = kwx_ws_load();
    $left = array_values(array_filter($items, fn($it) => kwx_ws_key($it['path']) !== $key));
    if (count($left) === count($items)) throw new Exception("Workspace não encontrado na lista.");
    kwx_ws_save($left);
}

function kwx_ws_rename($path, $name) {
    $key = kwx_ws_key($path);
    $name = trim(str_replace(["\r", "\n"], ' ', (string)$name));
    $name = function_exists('mb_substr') ? mb_substr($name, 0, 60) : substr($name, 0, 60);
    $items = kwx_ws_load();
    $found = false;
    foreach ($items as &$it) {
        if (kwx_ws_key($it['path']) === $key) { $it['name'] = $name; $found = true; }
    }
    unset($it);
    if (!$found) {
        // The default (or the active one) may not be saved yet
        $items[] = ['name' => $name, 'path' => kwx_ws_norm($path), 'last_used' => 0];
    }
    kwx_ws_save($items);
}

/**
 * Marks the workspace as used and returns the value for WORKSPACE_PATH in .env
 * ('' for the default folder).
 */
function kwx_ws_use($path) {
    $key = kwx_ws_key($path);
    $isDefault = $key === kwx_ws_key(kwx_ws_default_path());
    $items = kwx_ws_load();
    $found = false;
    foreach ($items as &$it) {
        if (kwx_ws_key($it['path']) === $key) { $it['last_used'] = time(); $found = true; $path = $it['path']; }
    }
    unset($it);
    if (!$found && !$isDefault) throw new Exception("Workspace não encontrado na lista.");
    if (!is_dir($path)) throw new Exception("A pasta '$path' não existe mais no servidor.");
    if (!$found) $items[] = ['name' => '', 'path' => kwx_ws_default_path(), 'last_used' => time()];
    kwx_ws_save($items);
    return $isDefault ? '' : kwx_ws_norm($path);
}

/** Sets (or removes, with null/'') one key in a .env file, keeping the other lines. */
function kwx_env_set_key($envFile, $key, $value) {
    $lines = is_file($envFile) ? (@file($envFile, FILE_IGNORE_NEW_LINES) ?: []) : [];
    $out = [];
    foreach ($lines as $line) {
        if (preg_match('/^\s*' . preg_quote($key, '/') . '\s*=/', $line)) continue;
        if (trim($line) === '') continue;
        $out[] = $line;
    }
    if ($value !== null && $value !== '') {
        $out[] = $key . '="' . str_replace(['"', "\r", "\n"], '', $value) . '"';
    }
    if (@file_put_contents($envFile, implode("\n", $out) . "\n") === false) {
        throw new Exception("Falha ao salvar o arquivo .env.");
    }
}

/** Name shown for a root folder: the name given in the list, or the folder name. */
function kwx_ws_name_for($root) {
    $key = kwx_ws_key($root);
    foreach (kwx_ws_load() as $it) {
        if ($it['name'] !== '' && kwx_ws_key($it['path']) === $key) return $it['name'];
    }
    return kwx_ws_label(kwx_ws_norm($root));
}
