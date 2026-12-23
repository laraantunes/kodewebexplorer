<?php
// api/base.php - Base comum e segurança para todos os endpoints REST do KodeWeb Explorer
header('Content-Type: application/json; charset=utf-8');

define('IS_API', true);
$rootDir = dirname(__DIR__);

require_once $rootDir . '/auth.php';
require_once $rootDir . '/config.php';
require_once $rootDir . '/encryption.php';

// Define a pasta raiz de exploração (por padrão a pasta mãe de onde está o app, ex: htdocs ou www)
$workspace_path = dirname($rootDir);
if (isset($env['WORKSPACE_PATH']) && trim($env['WORKSPACE_PATH']) !== '') {
    $workspace_path = trim($env['WORKSPACE_PATH']);
}
$resolved = realpath($workspace_path);
define('WORKSPACE_ROOT', $resolved !== false ? $resolved : str_replace('\\', '/', $workspace_path));

class KwxPathException extends Exception {}

/**
 * Uses "/" in a local path. Only on Windows: on Linux "\" is a valid character in a name,
 * and turning a folder called "\" into "/" made "site/\" mean "site" (deleting one deleted the other).
 */
function kwx_slashes($path) {
    return DIRECTORY_SEPARATOR === '\\' ? str_replace('\\', '/', (string)$path) : (string)$path;
}

/**
 * Converte um caminho relativo do Explorer para o caminho absoluto no servidor.
 * Qualquer segmento ".." (ou só de pontos/espaços, que o Windows reduz) é recusado,
 * então o resultado nunca sai de WORKSPACE_ROOT.
 */
function get_absolute_path($relativePath) {
    $relativePath = (string)$relativePath;
    if (strpos($relativePath, "\0") !== false) {
        throw new KwxPathException("Caminho inválido.");
    }
    // ".." between backslashes is refused on every system, even where "\" is not a separator
    if (preg_match('#(^|[\\\\/])\.\.([\\\\/]|$)#', $relativePath)) {
        throw new KwxPathException("Caminho fora da raiz não é permitido.");
    }
    $segments = [];
    foreach (preg_split('#/+#', kwx_slashes($relativePath)) as $seg) {
        if ($seg === '' || $seg === '.') continue;
        if ($seg === '..' || preg_match('/^[.\s]+$/', $seg)) {
            throw new KwxPathException("Caminho fora da raiz não é permitido.");
        }
        $segments[] = $seg;
    }
    $root = rtrim(kwx_slashes(WORKSPACE_ROOT), '/');
    if (!$segments) {
        return $root === '' || substr($root, -1) === ':' ? $root . '/' : $root;
    }
    return $root . '/' . implode('/', $segments);
}

/** Igual a get_absolute_path(), mas recusa a própria raiz (excluir, renomear, mover...). */
function get_item_path($relativePath) {
    $abs = get_absolute_path($relativePath);
    if (get_relative_path($abs) === '') {
        throw new KwxPathException("Operação não permitida na pasta raiz.");
    }
    return $abs;
}

/** Nome de um único arquivo ou pasta: sem barras, sem "." / "..". */
function valid_item_name($name) {
    $name = trim((string)$name);
    if ($name === '' || preg_match('/^[.\s]+$/', $name) || preg_match('#[\\\\/\0]#', $name)) {
        throw new KwxPathException("Nome inválido: use só o nome, sem barras.");
    }
    return $name;
}

/**
 * Converte um caminho absoluto do servidor de volta para o caminho relativo da interface
 */
function get_relative_path($absPath) {
    $abs = rtrim(kwx_slashes($absPath), '/');
    $root = rtrim(kwx_slashes(WORKSPACE_ROOT), '/');
    
    if ($abs === $root) {
        return '';
    }
    
    $rel = ltrim(substr($abs, strlen($root)), '/');
    return $rel;
}

/**
 * Formatação amigável do tamanho em Bytes para KB / MB / GB
 */
function format_size($bytes) {
    if ($bytes == 0) return "0 B";
    $units = ["B", "KB", "MB", "GB", "TB"];
    $i = floor(log($bytes, 1024));
    return round($bytes / pow(1024, $i), 2) . " " . $units[$i];
}

/**
 * Leitura de permissões Unix/Windows formadas em octal (ex: 0755, 0644)
 */
function get_file_permissions($filepath) {
    $perms = @fileperms($filepath);
    if ($perms === false) return "0644";
    return substr(sprintf('%o', $perms), -4);
}

// Ação requisitada (GET ou POST)
$action = $_POST['action'] ?? $_GET['action'] ?? '';

// Só leituras rodam por GET. Todo o resto precisa ser POST com o token CSRF da sessão,
// para que um link ou outro site não consiga apagar, mover ou enviar arquivos.
$kwx_script = basename($_SERVER['SCRIPT_FILENAME'] ?? '');
$kwx_get_ok = in_array($kwx_script, ['search.php', 'serve.php', 'download.php', 'thumb.php', 'subtitle.php'], true)
    || ($kwx_script === 'tv.php' && in_array($action, ['list', 'folder_summary', 'progress'], true))
    || ($kwx_script === 'files.php' && in_array($action, ['list_files', 'list_tree', 'read_file'], true))
    || ($kwx_script === 'options.php' && $action === 'get_settings')
    || ($kwx_script === 'shares.php' && $action === 'list');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    if (!$kwx_get_ok) {
        http_response_code(405);
        echo json_encode(['success' => false, 'error' => 'Esta ação precisa ser enviada por POST.']);
        exit;
    }
} elseif (!kwx_csrf_valid()) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Sessão expirada ou requisição inválida. Recarregue a página.']);
    exit;
}
