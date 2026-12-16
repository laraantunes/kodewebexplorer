<?php
// config.php - Configurações vitais do KodeWeb Explorer

$app_version = "v2.8.1-ex";

$local = false;
$env_file = __DIR__ . '/.env';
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
