<?php
// api/tv.php - Data for the TV (fullscreen) interface
// GET action=list&path=          folder contents with kind and thumbnail flag, plus what the server can do
// GET action=folder_summary&path= how many photos, videos, songs... a folder has (counted up to a limit)
// GET action=progress[&path=]    where each video / song stopped ("Continuar assistindo"), or just one file
// POST action=progress_set&path=&pos=&dur=   saves where a video stopped (pos 0 or near the end clears it)
// State lives in data/tv_state.json, one entry per user and workspace.
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/media_lib.php';

const KWX_TV_SUMMARY_LIMIT = 2000;
const KWX_TV_PROGRESS_MAX = 200;

/** Reads and optionally changes data/tv_state.json under a lock. $fn gets this user's entry by reference. */
function kwx_tv_state(callable $fn, bool $write) {
    $file = kwx_data_dir() . '/tv_state.json';
    $fh = @fopen($file, 'c+');
    if (!$fh) throw new Exception('Não foi possível abrir o estado do Modo TV.');
    try {
        flock($fh, $write ? LOCK_EX : LOCK_SH);
        $raw = stream_get_contents($fh);
        $all = json_decode($raw ?: '{}', true);
        if (!is_array($all)) $all = [];
        $key = sha1(($_SESSION['username'] ?? '') . '|' . WORKSPACE_ROOT);
        $mine = isset($all[$key]) && is_array($all[$key]) ? $all[$key] : [];
        if (!isset($mine['progress']) || !is_array($mine['progress'])) $mine['progress'] = [];
        $result = $fn($mine);
        if ($write) {
            $all[$key] = $mine;
            ftruncate($fh, 0);
            rewind($fh);
            fwrite($fh, json_encode($all, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            fflush($fh);
        }
        return $result;
    } finally {
        flock($fh, LOCK_UN);
        fclose($fh);
    }
}

/** Relative path as the API gives it, checked against the workspace (throws when it leaves the root). */
function kwx_tv_rel($path) {
    return get_relative_path(get_absolute_path($path));
}

session_write_close();

try {
    switch ($action) {
        case 'list':
            $abs = get_absolute_path($_GET['path'] ?? '');
            if (!is_dir($abs)) throw new Exception('Pasta não encontrada.');
            $names = @scandir($abs);
            if ($names === false) throw new Exception('Sem permissão de leitura nesta pasta.');

            $dataDir = realpath(kwx_data_dir());
            $items = [];
            foreach ($names as $name) {
                if ($name === '.' || $name === '..') continue;
                $full = $abs . '/' . $name;
                $isDir = is_dir($full);
                if ($isDir && $dataDir !== false && realpath($full) === $dataDir) continue;
                $ext = $isDir ? '' : strtolower(pathinfo($name, PATHINFO_EXTENSION));
                $mtime = (int)@filemtime($full);
                $items[] = [
                    'name' => $name,
                    'path' => get_relative_path($full),
                    'is_dir' => $isDir,
                    'kind' => kwx_kind_of($ext, $isDir),
                    'ext' => $ext,
                    'size' => $isDir ? 0 : (int)@filesize($full),
                    'modified' => $mtime,
                    'thumb' => !$isDir && kwx_can_thumb($ext),
                ];
            }
            // Folders first, then natural order ("Episódio 2" before "Episódio 10")
            usort($items, function ($a, $b) {
                if ($a['is_dir'] !== $b['is_dir']) return $a['is_dir'] ? -1 : 1;
                return strnatcasecmp(kwx_fold($a['name']), kwx_fold($b['name']));
            });

            $rel = get_relative_path($abs);
            echo json_encode([
                'success' => true,
                'path' => $rel,
                'name' => $rel === '' ? '' : basename($abs),
                'parent' => $rel === '' ? null : (dirname($rel) === '.' ? '' : str_replace('\\', '/', dirname($rel))),
                'items' => $items,
                'caps' => [
                    'image_thumbs' => function_exists('imagecreatetruecolor'),
                    'video_thumbs' => kwx_ffmpeg_path() !== '',
                ],
            ]);
            break;

        case 'folder_summary':
            $abs = get_absolute_path($_GET['path'] ?? '');
            if (!is_dir($abs)) throw new Exception('Pasta não encontrada.');
            $counts = ['folder' => 0, 'image' => 0, 'video' => 0, 'audio' => 0, 'pdf' => 0, 'doc' => 0, 'text' => 0, 'other' => 0];
            $seen = 0;
            $bytes = 0;
            $cover = null;
            // Only this folder's own items: a summary must stay fast even on a huge tree
            foreach (@scandir($abs) ?: [] as $name) {
                if ($name === '.' || $name === '..') continue;
                if (++$seen > KWX_TV_SUMMARY_LIMIT) break;
                $full = $abs . '/' . $name;
                $isDir = is_dir($full);
                $ext = $isDir ? '' : strtolower(pathinfo($name, PATHINFO_EXTENSION));
                $kind = kwx_kind_of($ext, $isDir);
                $counts[$kind]++;
                if (!$isDir) $bytes += (int)@filesize($full);
                // First photo (or video) by name becomes the folder's cover
                if (!$isDir && ($kind === 'image' || $kind === 'video') && kwx_can_thumb($ext)
                    && ($cover === null || strnatcasecmp($name, basename($cover)) < 0)) {
                    $cover = get_relative_path($full);
                }
            }
            echo json_encode([
                'success' => true,
                'path' => get_relative_path($abs),
                'counts' => $counts,
                'total' => min($seen, KWX_TV_SUMMARY_LIMIT),
                'truncated' => $seen > KWX_TV_SUMMARY_LIMIT,
                'bytes' => $bytes,
                'cover' => $cover,
            ]);
            break;

        case 'progress':
            $only = isset($_GET['path']) ? kwx_tv_rel($_GET['path']) : null;
            $list = kwx_tv_state(function (&$mine) use ($only) {
                $out = [];
                foreach ($mine['progress'] as $rel => $p) {
                    if ($only !== null && $rel !== $only) continue;
                    $out[] = ['path' => (string)$rel] + $p;
                }
                return $out;
            }, false);
            // Files that no longer exist drop out of the list (the entry stays until the next save)
            $items = [];
            foreach ($list as $p) {
                $abs = get_absolute_path($p['path']);
                if (!is_file($abs)) continue;
                $ext = strtolower(pathinfo($abs, PATHINFO_EXTENSION));
                $items[] = $p + [
                    'name' => basename($abs),
                    'is_dir' => false,
                    'kind' => kwx_kind_of($ext, false),
                    'ext' => $ext,
                    'size' => (int)@filesize($abs),
                    'modified' => (int)@filemtime($abs),
                    'thumb' => kwx_can_thumb($ext),
                ];
            }
            usort($items, fn($a, $b) => ($b['at'] ?? 0) <=> ($a['at'] ?? 0));
            echo json_encode(['success' => true, 'items' => $items]);
            break;

        case 'progress_set':
            $rel = kwx_tv_rel($_POST['path'] ?? '');
            if ($rel === '' || !is_file(get_absolute_path($rel))) throw new Exception('Arquivo não encontrado.');
            $pos = max(0, (float)($_POST['pos'] ?? 0));
            $dur = max(0, (float)($_POST['dur'] ?? 0));
            // Barely started or practically over: nothing to continue
            $clear = $pos < 5 || ($dur > 0 && ($dur - $pos < 15 || $pos / $dur > 0.95));
            kwx_tv_state(function (&$mine) use ($rel, $pos, $dur, $clear) {
                unset($mine['progress'][$rel]);
                if (!$clear) {
                    $mine['progress'][$rel] = ['pos' => round($pos, 1), 'dur' => round($dur, 1), 'at' => time()];
                }
                // Keep only the most recent entries
                if (count($mine['progress']) > KWX_TV_PROGRESS_MAX) {
                    uasort($mine['progress'], fn($a, $b) => ($b['at'] ?? 0) <=> ($a['at'] ?? 0));
                    $mine['progress'] = array_slice($mine['progress'], 0, KWX_TV_PROGRESS_MAX, true);
                }
            }, true);
            echo json_encode(['success' => true, 'cleared' => $clear]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Ação desconhecida.']);
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
