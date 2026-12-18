<?php
// api/tv.php - Data for the TV (fullscreen) interface
// GET action=list&path=          folder contents with kind and thumbnail flag, plus what the server can do
// GET action=folder_summary&path= how many photos, videos, songs... a folder has (counted up to a limit)
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/media_lib.php';

const KWX_TV_SUMMARY_LIMIT = 2000;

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

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Ação desconhecida.']);
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
