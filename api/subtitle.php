<?php
// api/subtitle.php - Subtitles for the TV video player
// GET ?video=<path>  JSON list of .srt / .vtt files next to the video ("Filme.srt", "Filme.pt-BR.srt", "Filme.en.vtt")
// GET ?path=<path>   the subtitle as WebVTT (SRT converted; files in Windows-1252 / Latin-1 become UTF-8)
require_once __DIR__ . '/base.php';

const KWX_SUB_MAX_BYTES = 5 * 1024 * 1024;

try {
    if (isset($_GET['video'])) {
        $video = get_absolute_path($_GET['video']);
        if (!is_file($video)) throw new Exception('Vídeo não encontrado.');
        $dir = dirname($video);
        $base = pathinfo($video, PATHINFO_FILENAME);
        $tracks = [];
        foreach (@scandir($dir) ?: [] as $name) {
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            if ($ext !== 'srt' && $ext !== 'vtt') continue;
            $stem = pathinfo($name, PATHINFO_FILENAME);
            // Same name as the video, optionally followed by ".<language>"
            if (strcasecmp($stem, $base) === 0) {
                $lang = '';
            } elseif (stripos($stem, $base . '.') === 0) {
                $lang = substr($stem, strlen($base) + 1);
            } else {
                continue;
            }
            $tracks[] = [
                'path' => get_relative_path($dir . '/' . $name),
                'lang' => preg_match('/^[a-z]{2,3}([-_][a-z0-9]{2,8})?$/i', $lang) ? str_replace('_', '-', $lang) : '',
                'label' => $lang !== '' ? $lang : 'Legenda',
            ];
        }
        usort($tracks, fn($a, $b) => strnatcasecmp($a['label'], $b['label']));
        echo json_encode(['success' => true, 'tracks' => $tracks], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $abs = get_absolute_path($_GET['path'] ?? '');
    $ext = strtolower(pathinfo($abs, PATHINFO_EXTENSION));
    if (!is_file($abs) || ($ext !== 'srt' && $ext !== 'vtt')) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Legenda não encontrada.']);
        exit;
    }
    if (filesize($abs) > KWX_SUB_MAX_BYTES) {
        http_response_code(413);
        echo json_encode(['success' => false, 'error' => 'Legenda grande demais.']);
        exit;
    }
    session_write_close();
    $text = (string)file_get_contents($abs);
    // BOM out; anything that is not valid UTF-8 is treated as Windows-1252 (the usual for .srt files in Portuguese)
    if (strncmp($text, "\xEF\xBB\xBF", 3) === 0) $text = substr($text, 3);
    if (!preg_match('//u', $text)) {
        if (function_exists('iconv')) $text = (string)@iconv('Windows-1252', 'UTF-8//IGNORE', $text);
        elseif (function_exists('mb_convert_encoding')) $text = mb_convert_encoding($text, 'UTF-8', 'ISO-8859-1');
        else $text = preg_replace_callback('/[\x80-\xFF]/', fn($m) => chr(0xC0 | (ord($m[0]) >> 6)) . chr(0x80 | (ord($m[0]) & 0x3F)), $text);
    }
    $text = str_replace(["\r\n", "\r"], "\n", $text);
    if ($ext === 'srt') {
        // 00:01:02,345 --> 00:01:04,000  becomes  00:01:02.345 --> 00:01:04.000
        $text = preg_replace('/(\d{1,2}:\d{2}:\d{2}),(\d{3})/', '$1.$2', $text);
        $text = "WEBVTT\n\n" . ltrim($text);
    } elseif (strncmp(ltrim($text), 'WEBVTT', 6) !== 0) {
        $text = "WEBVTT\n\n" . ltrim($text);
    }
    header('Content-Type: text/vtt; charset=utf-8');
    header('Cache-Control: private, max-age=300');
    header('X-Content-Type-Options: nosniff');
    echo $text;
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
