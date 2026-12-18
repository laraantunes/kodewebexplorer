<?php
// server_lib.php - KodeWeb Explorer Server (instalador do Windows): versão, estado e atualização do Server inteiro

const KWX_SERVER_REPO = 'laraantunes/kodeweb-explorer-server';
const KWX_SERVER_TASK = 'KodeWeb Explorer Server - Atualização';

/** Pasta do programa, informada pelo serviço em KWX_SERVER_ROOT; '' fora do Server. */
function kwx_server_root() {
    $root = getenv('KWX_SERVER_ROOT');
    return $root === false ? '' : rtrim(str_replace('\\', '/', trim($root)), '/');
}

/** null fora do Server. Senão, a versão instalada e o resultado da última atualização (server-update.json). */
function kwx_server_info() {
    $root = kwx_server_root();
    if ($root === '') return null;
    $version = is_file($root . '/VERSION') ? trim((string)@file_get_contents($root . '/VERSION')) : '';
    $update = null;
    $statusFile = kwx_data_dir() . '/server-update.json';
    if (is_file($statusFile)) {
        $raw = preg_replace('/^\xEF\xBB\xBF/', '', (string)@file_get_contents($statusFile));
        $data = json_decode($raw, true);
        if (is_array($data)) {
            $update = [
                'state' => (string)($data['state'] ?? ''),
                'latest' => (string)($data['latest'] ?? ''),
                'from' => (string)($data['from'] ?? ''),
                'error' => (string)($data['error'] ?? ''),
                'rolled_back' => !empty($data['rolled_back']),
                'at' => (string)($data['at'] ?? ''),
            ];
        }
    }
    return [
        'version' => $version,
        'can_update' => PHP_OS_FAMILY === 'Windows',
        'update' => $update,
    ];
}

/** Última versão publicada do Server, sem o "v" (ex.: 1.0.2). */
function kwx_server_latest_version($userAgent) {
    if (!function_exists('curl_init')) {
        throw new Exception('A biblioteca cURL do PHP é necessária para buscar atualizações do GitHub.');
    }
    $ch = curl_init('https://api.github.com/repos/' . KWX_SERVER_REPO . '/releases/latest');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_USERAGENT, $userAgent);
    curl_setopt($ch, CURLOPT_TIMEOUT, 15);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($body === false || $code === 0) {
        throw new Exception('Não foi possível falar com o GitHub' . ($err !== '' ? ": $err" : '.'));
    }
    if ($code === 403 || $code === 429) {
        throw new Exception('O GitHub limitou as consultas deste endereço por um tempo. Tente de novo mais tarde.');
    }
    $tag = (string)(json_decode((string)$body, true)['tag_name'] ?? '');
    if ($code !== 200 || $tag === '') {
        throw new Exception("Não foi encontrada uma release do KodeWeb Explorer Server no GitHub (HTTP $code).");
    }
    return ltrim($tag, 'v');
}

/**
 * Inicia a tarefa agendada que roda o update.ps1 como sistema. O serviço não instala nada sozinho:
 * ele só tem permissão de iniciar essa tarefa. O comando vai codificado porque o nome tem acentos.
 */
function kwx_server_start_update() {
    if (PHP_OS_FAMILY !== 'Windows') {
        throw new Exception('A atualização do Server pelo Explorer ainda não está disponível neste sistema.');
    }
    $ps = "\$ErrorActionPreference = 'Stop'\n"
        . "\$out = & schtasks.exe /Run /TN '" . KWX_SERVER_TASK . "' 2>&1\n"
        . "if (\$LASTEXITCODE -ne 0) { [Console]::Out.Write((\$out | Out-String).Trim()); exit 1 }";
    $encoded = base64_encode(mb_convert_encoding($ps, 'UTF-16LE', 'UTF-8'));
    $cmd = 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ' . $encoded;
    $output = [];
    $code = 1;
    exec($cmd . ' 2>&1', $output, $code);
    if ($code !== 0) {
        $detail = trim(implode(' ', $output));
        if (!mb_check_encoding($detail, 'UTF-8')) $detail = mb_convert_encoding($detail, 'UTF-8', 'CP850');
        throw new Exception('Não foi possível iniciar a tarefa "' . KWX_SERVER_TASK . '". '
            . 'Reinstale o KodeWeb Explorer Server para recriá-la.' . ($detail !== '' ? " Detalhe: $detail" : ''));
    }
}
