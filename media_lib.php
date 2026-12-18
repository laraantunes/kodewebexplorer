<?php
// media_lib.php - File streaming with HTTP Range, file kinds and accent-insensitive text
// Shared by api/serve.php, public.php, api/thumb.php and api/tv.php.

/** Mime types the browser needs to play or show a file inline. */
function kwx_mime_map() {
    return [
        'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif',
        'svg' => 'image/svg+xml', 'webp' => 'image/webp', 'ico' => 'image/x-icon', 'bmp' => 'image/bmp',
        'avif' => 'image/avif',
        'pdf' => 'application/pdf',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'csv' => 'text/csv',
        'mp4' => 'video/mp4', 'm4v' => 'video/mp4', 'webm' => 'video/webm', 'mov' => 'video/quicktime',
        'mkv' => 'video/x-matroska', 'ogv' => 'video/ogg', 'avi' => 'video/x-msvideo',
        'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'aac' => 'audio/aac', 'ogg' => 'audio/ogg',
        'oga' => 'audio/ogg', 'opus' => 'audio/ogg', 'wav' => 'audio/wav', 'flac' => 'audio/flac',
        'vtt' => 'text/vtt', 'srt' => 'text/plain; charset=utf-8',
    ];
}

function kwx_mime_of($absPath) {
    $ext = strtolower(pathinfo($absPath, PATHINFO_EXTENSION));
    $map = kwx_mime_map();
    if (isset($map[$ext])) return $map[$ext];
    // mime_content_type returns false (not null) when it fails
    return @mime_content_type($absPath) ?: 'application/octet-stream';
}

/** folder, image, video, audio, pdf, doc, text or other. */
function kwx_kind_of($ext, $isDir = false) {
    if ($isDir) return 'folder';
    static $kinds = null;
    if ($kinds === null) {
        $kinds = [];
        $groups = [
            'image' => ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif', 'heic', 'heif', 'tif', 'tiff'],
            'video' => ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogv', 'avi', 'wmv', 'flv', '3gp'],
            'audio' => ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac', 'wma'],
            'pdf' => ['pdf'],
            'doc' => ['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'epub'],
            'text' => ['txt', 'md', 'markdown', 'log', 'csv', 'json', 'xml', 'yml', 'yaml', 'ini', 'env', 'conf',
                'html', 'htm', 'css', 'scss', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'php', 'py', 'rb', 'go', 'rs',
                'java', 'kt', 'c', 'h', 'cpp', 'cs', 'sh', 'ps1', 'bat', 'sql', 'vue', 'svelte', 'srt', 'vtt'],
        ];
        foreach ($groups as $kind => $exts) {
            foreach ($exts as $e) $kinds[$e] = $kind;
        }
    }
    return $kinds[strtolower((string)$ext)] ?? 'other';
}

/** Lower case without accents, so "orcamento" finds "Orçamento". */
function kwx_fold($s) {
    $s = mb_strtolower((string)$s, 'UTF-8');
    if (class_exists('Normalizer')) {
        $n = Normalizer::normalize($s, Normalizer::FORM_D);
        if ($n !== false) return preg_replace('/\p{Mn}+/u', '', $n);
    }
    static $map = null;
    if ($map === null) {
        $from = ['á','à','â','ã','ä','å','é','è','ê','ë','í','ì','î','ï','ó','ò','ô','õ','ö','ú','ù','û','ü','ç','ñ','ý','ÿ'];
        $to   = ['a','a','a','a','a','a','e','e','e','e','i','i','i','i','o','o','o','o','o','u','u','u','u','c','n','y','y'];
        $map = array_combine($from, $to);
    }
    return strtr($s, $map);
}

/**
 * Sends a file with support for a single HTTP Range (video and audio seeking, resumed downloads).
 * $opts: headers (extra header lines), cache (Cache-Control value), disposition ('inline' or 'attachment').
 */
function kwx_send_file($absPath, $mime, array $opts = []) {
    // A long download must not hold the session lock: other requests of the same user would wait
    if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
    @set_time_limit(0);
    while (ob_get_level() > 0) @ob_end_clean();

    clearstatcache(true, $absPath);
    $size = @filesize($absPath);
    $mtime = @filemtime($absPath);
    if ($size === false) {
        http_response_code(404);
        exit('Arquivo não localizado.');
    }
    $etag = '"' . dechex($size) . '-' . dechex((int)$mtime) . '"';
    $lastMod = gmdate('D, d M Y H:i:s', (int)$mtime) . ' GMT';

    header('Content-Type: ' . $mime);
    header('X-Content-Type-Options: nosniff');
    header('Accept-Ranges: bytes');
    header('ETag: ' . $etag);
    header('Last-Modified: ' . $lastMod);
    if (isset($opts['cache'])) header('Cache-Control: ' . $opts['cache']);
    if (!empty($opts['disposition'])) {
        $name = basename($absPath);
        header('Content-Disposition: ' . $opts['disposition'] . '; filename="'
            . str_replace(['"', "\r", "\n"], '', $name) . '"; filename*=UTF-8\'\'' . rawurlencode($name));
    }
    foreach ($opts['headers'] ?? [] as $line) header($line);

    $inm = $_SERVER['HTTP_IF_NONE_MATCH'] ?? '';
    if ($inm !== '' && trim($inm) === $etag && empty($_SERVER['HTTP_RANGE'])) {
        http_response_code(304);
        exit;
    }

    $start = 0;
    $end = $size - 1;
    $range = $_SERVER['HTTP_RANGE'] ?? '';
    $ifRange = $_SERVER['HTTP_IF_RANGE'] ?? '';
    // If-Range with an old validator: the file changed, so it goes whole
    if ($range !== '' && $ifRange !== '' && $ifRange !== $etag && $ifRange !== $lastMod) $range = '';

    $partial = false;
    // Only one range: for several, the whole file is a valid answer
    if ($range !== '' && preg_match('/^bytes=(\d*)-(\d*)$/', trim($range), $m) && ($m[1] !== '' || $m[2] !== '')) {
        if ($m[1] === '') {
            $suffix = (int)$m[2];
            $start = max(0, $size - $suffix);
        } else {
            $start = (int)$m[1];
            if ($m[2] !== '') $end = min((int)$m[2], $size - 1);
        }
        if ($size === 0 || $start >= $size || $start > $end || ($m[1] === '' && (int)$m[2] === 0)) {
            http_response_code(416);
            header('Content-Range: bytes */' . $size);
            exit;
        }
        $partial = true;
    }

    $length = $size === 0 ? 0 : $end - $start + 1;
    if ($partial) {
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header('Content-Length: ' . $length);
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'HEAD' || $length === 0) exit;

    $fh = @fopen($absPath, 'rb');
    if (!$fh) exit;
    if ($start > 0) fseek($fh, $start);
    $left = $length;
    while ($left > 0 && !feof($fh)) {
        $chunk = fread($fh, min(1048576, $left));
        if ($chunk === false || $chunk === '') break;
        echo $chunk;
        $left -= strlen($chunk);
        flush();
        if (connection_aborted()) break;
    }
    fclose($fh);
    exit;
}

// ---------------------------------------------------------------- thumbnails

/** ffmpeg path ('' when not installed). FFMPEG_PATH in .env wins; the lookup is cached for a day. */
function kwx_ffmpeg_path() {
    static $path = null;
    if ($path !== null) return $path;
    global $env;
    $custom = trim((string)($env['FFMPEG_PATH'] ?? ''));
    if ($custom !== '') return $path = (is_file($custom) ? $custom : '');
    if (!function_exists('proc_open')) return $path = '';

    $cacheFile = kwx_data_dir() . '/thumbs/.ffmpeg';
    if (is_file($cacheFile) && time() - filemtime($cacheFile) < 86400) {
        $cached = trim((string)@file_get_contents($cacheFile));
        if ($cached === '' || is_file($cached)) return $path = $cached;
    }
    $found = '';
    $cmd = DIRECTORY_SEPARATOR === '\\' ? ['where', 'ffmpeg'] : ['sh', '-c', 'command -v ffmpeg'];
    $out = kwx_run($cmd, 5);
    if ($out['code'] === 0) {
        foreach (preg_split('/\r?\n/', trim($out['stdout'])) as $line) {
            $line = trim($line);
            if ($line !== '' && is_file($line)) { $found = $line; break; }
        }
    }
    @mkdir(dirname($cacheFile), 0700, true);
    @file_put_contents($cacheFile, $found);
    return $path = $found;
}

/** Runs a command without a shell and with a time limit. Returns code (-1 on timeout) and stdout. */
function kwx_run(array $cmd, $timeout) {
    $null = DIRECTORY_SEPARATOR === '\\' ? 'NUL' : '/dev/null';
    $proc = @proc_open($cmd, [0 => ['file', $null, 'r'], 1 => ['pipe', 'w'], 2 => ['file', $null, 'w']], $pipes, null, null, ['bypass_shell' => true]);
    if (!is_resource($proc)) return ['code' => -1, 'stdout' => ''];
    stream_set_blocking($pipes[1], false);
    $stdout = '';
    $deadline = microtime(true) + $timeout;
    $code = -1;
    while (true) {
        $stdout .= (string)stream_get_contents($pipes[1]);
        $st = proc_get_status($proc);
        if (!$st['running']) {
            $code = $st['exitcode'];
            break;
        }
        if (microtime(true) > $deadline) {
            proc_terminate($proc);
            break;
        }
        usleep(50000);
    }
    $stdout .= (string)stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    proc_close($proc);
    return ['code' => $code, 'stdout' => $stdout];
}

/** Whether a thumbnail can be made for this extension on this server. */
function kwx_can_thumb($ext) {
    $ext = strtolower((string)$ext);
    $kind = kwx_kind_of($ext);
    if ($kind === 'video') return kwx_ffmpeg_path() !== '';
    if ($kind !== 'image' || !function_exists('imagecreatetruecolor')) return false;
    static $types = null;
    if ($types === null) $types = imagetypes();
    switch ($ext) {
        case 'jpg': case 'jpeg': return (bool)($types & IMG_JPG);
        case 'png': return (bool)($types & IMG_PNG);
        case 'gif': return (bool)($types & IMG_GIF);
        case 'webp': return (bool)($types & IMG_WEBP);
        case 'bmp': return defined('IMG_BMP') && ($types & IMG_BMP);
        case 'avif': return defined('IMG_AVIF') && ($types & IMG_AVIF);
    }
    return false;
}
