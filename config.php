<?php
// config.php - Configurações vitais do KodeWeb Explorer

$app_version = "v2.10.0-ex";

/** Folder set outside the app by KODEWEB_EXPLORER_DATA_DIR (server installer), or '' when not set. */
function kwx_custom_data_dir() {
    $custom = getenv('KODEWEB_EXPLORER_DATA_DIR');
    return $custom === false ? '' : rtrim(str_replace('\\', '/', trim($custom)), '/');
}

/** Where everything the app writes lives. By default, data/ inside the app. */
function kwx_data_dir() {
    static $dir = null;
    if ($dir !== null) return $dir;
    $custom = kwx_custom_data_dir();
    $path = $custom !== '' ? $custom : __DIR__ . '/data';
    if (!is_dir($path)) @mkdir($path, 0700, true);
    if ($custom !== '' && !is_dir($path)) {
        // Never falls back to another folder: without auth.enc the app would look not installed
        http_response_code(500);
        exit('A pasta de dados do KodeWeb Explorer não está acessível. Confira KODEWEB_EXPLORER_DATA_DIR.');
    }
    if (is_dir($path) && !file_exists($path . '/.htaccess')) {
        @file_put_contents($path . '/.htaccess', "Require all denied\nDeny from all");
    }
    return $dir = $path;
}

/** .env and .key follow the data folder when it is outside the app. */
function kwx_env_file() {
    return (kwx_custom_data_dir() !== '' ? kwx_data_dir() : __DIR__) . '/.env';
}

function kwx_key_file() {
    return (kwx_custom_data_dir() !== '' ? kwx_data_dir() : __DIR__) . '/.key';
}

$local = false;
$env_file = kwx_env_file();
$env = [];

if (file_exists($env_file)) {
    $env_data = @parse_ini_file($env_file);
    if (is_array($env_data)) {
        $env = $env_data;
        if (isset($env['LOCAL_ENV']) && $env['LOCAL_ENV'] == '1') {
            $local = true;
        }
    }
}

// URL de um asset com ?v= pela data de modificação: o navegador só baixa de novo quando o arquivo muda
function kwx_asset($rel) {
    $file = __DIR__ . '/' . $rel;
    return $rel . '?v=' . (is_file($file) ? filemtime($file) : '0');
}

/**
 * Who may use the terminal: 'on' (any signed-in access), 'local' (only on the server itself) or 'off'.
 * KODEWEB_EXPLORER_TERMINAL, set outside the app, wins over .env and can't be changed in Opções.
 */
function kwx_terminal_mode() {
    global $env;
    $value = getenv('KODEWEB_EXPLORER_TERMINAL');
    if ($value === false || trim($value) === '') {
        if (!isset($env['TERMINAL_MODE'])) return 'on';
        $value = $env['TERMINAL_MODE'];
    }
    $value = strtolower(trim((string)$value));
    if ($value === 'local') return 'local';
    // parse_ini_file turns an unquoted off/false/no into '' and on/true/yes into '1'
    return in_array($value, ['on', '1', 'true', 'yes'], true) ? 'on' : 'off';
}

function kwx_terminal_locked() {
    $value = getenv('KODEWEB_EXPLORER_TERMINAL');
    return $value !== false && trim($value) !== '';
}

function kwx_terminal_allowed() {
    require_once __DIR__ . '/request_lib.php';
    $mode = kwx_terminal_mode();
    return $mode === 'on' || ($mode === 'local' && kwx_is_local_request());
}
