<?php
// api/thumb.php - Thumbnails for photos (GD) and videos (ffmpeg, when installed), cached in data/thumbs
// GET ?path=<file>&size=<width>. Answers with the image, or 404 when there is no thumbnail.
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/media_lib.php';

const KWX_THUMB_SIZES = [160, 320, 480, 720];
const KWX_THUMB_MAX_PIXELS = 40000000;   // larger photos are skipped to protect the memory
const KWX_THUMB_CACHE_MAX = 300 * 1048576;
const KWX_THUMB_CACHE_KEEP = 220 * 1048576;

// Thumbnails don't touch the session: several of them load at the same time
session_write_close();

function thumb_fail($status, $msg) {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: private, max-age=300');
    echo json_encode(['success' => false, 'error' => $msg]);
    exit;
}

try {
    $abs = get_absolute_path($_GET['path'] ?? '');
} catch (KwxPathException $e) {
    thumb_fail(400, $e->getMessage());
}
if (!is_file($abs)) thumb_fail(404, 'Arquivo não localizado.');

$ext = strtolower(pathinfo($abs, PATHINFO_EXTENSION));
if (!kwx_can_thumb($ext)) thumb_fail(404, 'Miniatura indisponível para este tipo de arquivo.');

$want = (int)($_GET['size'] ?? 320);
$width = KWX_THUMB_SIZES[count(KWX_THUMB_SIZES) - 1];
foreach (KWX_THUMB_SIZES as $s) {
    if ($want <= $s) { $width = $s; break; }
}

$size = (int)@filesize($abs);
$mtime = (int)@filemtime($abs);
$key = sha1(get_relative_path($abs) . '|' . $mtime . '|' . $size . '|' . $width);
$dir = kwx_data_dir() . '/thumbs/' . substr($key, 0, 2);
$fmt = function_exists('imagewebp') ? 'webp' : 'jpg';
$file = "$dir/$key.$fmt";
$failFile = "$dir/$key.fail";
$etag = '"' . $key . '"';

function thumb_send($file, $fmt, $etag) {
    header('Content-Type: ' . ($fmt === 'webp' ? 'image/webp' : 'image/jpeg'));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=604800');
    header('ETag: ' . $etag);
    if (trim($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) {
        http_response_code(304);
        exit;
    }
    header('Content-Length: ' . filesize($file));
    readfile($file);
    exit;
}

if (is_file($file)) thumb_send($file, $fmt, $etag);
// A file that failed once isn't tried again until it changes (the key has its date and size)
if (is_file($failFile)) thumb_fail(404, 'Não foi possível gerar a miniatura deste arquivo.');

if (!is_dir($dir)) @mkdir($dir, 0700, true);
@set_time_limit(60);

// One thumbnail at a time: a folder full of photos must not take all the memory or CPU
$lock = @fopen(kwx_data_dir() . '/thumbs/.lock', 'c');
if ($lock) flock($lock, LOCK_EX);
if (is_file($file)) {
    if ($lock) flock($lock, LOCK_UN);
    thumb_send($file, $fmt, $etag);
}

$ok = kwx_thumb_kind($ext) === 'video'
    ? thumb_video($abs, $file, $width, $fmt)
    : thumb_image($abs, $ext, $file, $width, $fmt);

if (!$ok) {
    @file_put_contents($failFile, '');
    if ($lock) flock($lock, LOCK_UN);
    thumb_fail(404, 'Não foi possível gerar a miniatura deste arquivo.');
}
if ($lock) flock($lock, LOCK_UN);

if (mt_rand(1, 40) === 1) thumb_prune(kwx_data_dir() . '/thumbs');
thumb_send($file, $fmt, $etag);

// ----------------------------------------------------------------

function kwx_thumb_kind($ext) {
    return kwx_kind_of($ext) === 'video' ? 'video' : 'image';
}

function thumb_image($abs, $ext, $out, $width, $fmt) {
    $info = @getimagesize($abs);
    if (!$info || $info[0] < 1 || $info[1] < 1) return false;
    [$w, $h] = $info;
    if ($w * $h > KWX_THUMB_MAX_PIXELS) return false;

    // GD keeps 4-5 bytes per pixel: raise the limit for big photos when the host allows it
    $need = (int)($w * $h * 5 + $width * $width * 5 + 32 * 1048576);
    $limit = thumb_bytes(ini_get('memory_limit'));
    if ($limit > 0 && $need > $limit) {
        if (@ini_set('memory_limit', (string)$need) === false) return false;
    }

    switch ($ext) {
        case 'jpg': case 'jpeg': $src = @imagecreatefromjpeg($abs); break;
        case 'png': $src = @imagecreatefrompng($abs); break;
        case 'gif': $src = @imagecreatefromgif($abs); break;
        case 'webp': $src = @imagecreatefromwebp($abs); break;
        case 'bmp': $src = function_exists('imagecreatefrombmp') ? @imagecreatefrombmp($abs) : false; break;
        case 'avif': $src = function_exists('imagecreatefromavif') ? @imagecreatefromavif($abs) : false; break;
        default: $src = false;
    }
    if (!$src) return false;

    // Phone photos are stored sideways with an EXIF orientation tag
    if (($ext === 'jpg' || $ext === 'jpeg') && function_exists('exif_read_data')) {
        $exif = @exif_read_data($abs);
        $o = (int)($exif['Orientation'] ?? 1);
        if (in_array($o, [2, 4, 5, 7], true)) imageflip($src, IMG_FLIP_HORIZONTAL);
        if ($o === 3 || $o === 4) $src = imagerotate($src, 180, 0);
        elseif ($o === 5 || $o === 6) $src = imagerotate($src, -90, 0);
        elseif ($o === 7 || $o === 8) $src = imagerotate($src, 90, 0);
    }

    $sw = imagesx($src);
    $sh = imagesy($src);
    $tw = min($width, $sw);
    $th = max(1, (int)round($sh * $tw / $sw));
    // Very tall images (screenshots of whole pages) are cut at 3x the width
    $cropH = $sh;
    if ($th > $tw * 3) {
        $th = $tw * 3;
        $cropH = (int)round($sw * 3);
    }

    $dst = imagecreatetruecolor($tw, $th);
    if ($fmt === 'webp') {
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
    } else {
        imagefill($dst, 0, 0, imagecolorallocate($dst, 32, 34, 40));
    }
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $tw, $th, $sw, $cropH);
    imagedestroy($src);

    $tmp = $out . '.' . getmypid() . '.tmp';
    $ok = $fmt === 'webp' ? @imagewebp($dst, $tmp, 78) : @imagejpeg($dst, $tmp, 78);
    imagedestroy($dst);
    return thumb_commit($ok, $tmp, $out);
}

function thumb_video($abs, $out, $width, $fmt) {
    $ffmpeg = kwx_ffmpeg_path();
    if ($ffmpeg === '') return false;
    $jpg = $out . '.' . getmypid() . '.jpg';
    // A frame a little after the start (the first one is often black); short videos fall back to 0
    foreach (['3', '0'] as $at) {
        $r = kwx_run([$ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-ss', $at, '-i', $abs,
            '-frames:v', '1', '-vf', "scale='min($width,iw)':-2", '-q:v', '4', $jpg], 20);
        if ($r['code'] === 0 && is_file($jpg) && filesize($jpg) > 0) break;
        @unlink($jpg);
    }
    if (!is_file($jpg)) return false;

    if ($fmt === 'jpg') return @rename($jpg, $out);
    $img = @imagecreatefromjpeg($jpg);
    @unlink($jpg);
    if (!$img) return false;
    $tmp = $out . '.' . getmypid() . '.tmp';
    $ok = @imagewebp($img, $tmp, 78);
    imagedestroy($img);
    return thumb_commit($ok, $tmp, $out);
}

/** Moves the finished file into place (a reader never sees half a file). */
function thumb_commit($ok, $tmp, $out) {
    if ($ok && @rename($tmp, $out)) return true;
    @unlink($tmp);
    return false;
}

function thumb_bytes($v) {
    $v = trim((string)$v);
    if ($v === '' || $v === '-1') return -1;
    $n = (int)$v;
    switch (strtolower(substr($v, -1))) {
        case 'g': return $n * 1073741824;
        case 'm': return $n * 1048576;
        case 'k': return $n * 1024;
    }
    return $n;
}

/** Keeps the cache under KWX_THUMB_CACHE_MAX, removing the thumbnails used least recently. */
function thumb_prune($root) {
    $files = [];
    $total = 0;
    foreach (glob($root . '/*', GLOB_ONLYDIR) ?: [] as $sub) {
        foreach (glob($sub . '/*') ?: [] as $f) {
            $st = @stat($f);
            if (!$st) continue;
            $files[] = [$f, max($st['atime'], $st['mtime']), $st['size']];
            $total += $st['size'];
        }
    }
    if ($total <= KWX_THUMB_CACHE_MAX) return;
    usort($files, function ($a, $b) { return $a[1] <=> $b[1]; });
    foreach ($files as [$f, , $sz]) {
        if ($total <= KWX_THUMB_CACHE_KEEP) break;
        if (@unlink($f)) $total -= $sz;
    }
}
