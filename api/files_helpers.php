<?php
// api/files_helpers.php - Funções de pastas compartilhadas por files.php e trash.php

function delete_dir($dir) {
    if (is_link($dir)) return @unlink($dir) || @rmdir($dir);
    if (!is_dir($dir)) return @unlink($dir);
    $ok = true;
    $files = @array_diff(@scandir($dir) ?: [], ['.', '..']);
    foreach ($files as $file) {
        $path = "$dir/$file";
        $ok = ((is_dir($path) && !is_link($path)) ? delete_dir($path) : @unlink($path)) && $ok;
    }
    return @rmdir($dir) && $ok;
}

function copy_dir($src, $dst) {
    if (!@mkdir($dst, 0755, true) && !is_dir($dst)) return false;
    $ok = true;
    $files = @array_diff(@scandir($src) ?: [], ['.', '..']);
    foreach ($files as $file) {
        $srcPath = "$src/$file";
        $dstPath = "$dst/$file";
        if (is_link($srcPath)) continue; // links não são seguidos
        $ok = (is_dir($srcPath) ? copy_dir($srcPath, $dstPath) : @copy($srcPath, $dstPath)) && $ok;
    }
    return $ok;
}

function unique_target($dir, $name) {
    $dot = strrpos($name, '.');
    $base = ($dot > 0) ? substr($name, 0, $dot) : $name;
    $ext = ($dot > 0) ? substr($name, $dot) : '';
    for ($n = 1; $n < 1000; $n++) {
        $candidate = $dir . '/' . $base . ($n === 1 ? ' (cópia)' : " (cópia $n)") . $ext;
        if (!file_exists($candidate)) return $candidate;
    }
    return $dir . '/' . $base . ' (cópia ' . time() . ')' . $ext;
}

function folder_has_subfolder($dir) {
    $h = @opendir($dir);
    if (!$h) return false;
    while (($x = readdir($h)) !== false) {
        if ($x !== '.' && $x !== '..' && is_dir($dir . '/' . $x)) {
            closedir($h);
            return true;
        }
    }
    closedir($h);
    return false;
}

/** Parâmetro que pode vir em base64 (caminhos com acentos) ou em texto puro. */
function get_decoded_param($b64Key, $plainKey, $default = '') {
    $b64 = $_POST[$b64Key] ?? $_GET[$b64Key] ?? null;
    if ($b64 !== null) {
        $decoded = base64_decode($b64, true);
        if ($decoded === false) {
            throw new Exception("Parâmetro codificado inválido ($b64Key).");
        }
        return $decoded;
    }
    return $_POST[$plainKey] ?? $_GET[$plainKey] ?? $default;
}
