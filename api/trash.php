<?php
// api/trash.php - Lixeira: listar, restaurar, excluir de vez e esvaziar
require_once __DIR__ . '/base.php';
require_once __DIR__ . '/files_helpers.php';
require_once __DIR__ . '/trash_lib.php';

try {
    switch ($action) {
        case 'list':
            trash_cleanup();
            $items = [];
            foreach (trash_index_load() as $id => $e) {
                $items[] = [
                    'id' => $id,
                    'name' => $e['name'],
                    'original' => $e['original'],
                    // Deleted in another workspace: shown with its folder name (restoring puts it back there)
                    'workspace' => trash_is_current_root($e) ? '' : (basename(trash_entry_root($e)) ?: trash_entry_root($e)),
                    'is_dir' => !empty($e['is_dir']),
                    'size_formatted' => format_size((int)($e['size'] ?? 0)),
                    'deleted_at' => date('d/m/Y H:i', (int)$e['deleted_at']),
                    'days_left' => max(0, KWX_TRASH_DAYS - (int)floor((time() - (int)$e['deleted_at']) / 86400)),
                ];
            }
            usort($items, fn($a, $b) => strcmp($b['id'], $a['id']));
            echo json_encode(['success' => true, 'items' => $items, 'days' => KWX_TRASH_DAYS]);
            break;

        case 'restore':
            $ids = json_decode($_POST['ids'] ?? '[]', true) ?: [];
            $done = 0;
            $failed = [];
            $paths = [];
            foreach ($ids as $id) {
                $to = '';
                if (trash_restore($id, $to)) { $done++; $paths[] = $to; } else { $failed[] = $id; }
            }
            if (!$done && $failed) throw new Exception("Não foi possível restaurar os itens.");
            echo json_encode(['success' => true, 'message' => "$done item(ns) restaurado(s).", 'paths' => $paths, 'failed' => $failed]);
            break;

        case 'purge':
            $ids = json_decode($_POST['ids'] ?? '[]', true) ?: [];
            $done = 0;
            foreach ($ids as $id) if (trash_purge($id)) $done++;
            echo json_encode(['success' => true, 'message' => "$done item(ns) excluído(s) completamente."]);
            break;

        case 'empty':
            $done = 0;
            foreach (array_keys(trash_index_load()) as $id) if (trash_purge($id)) $done++;
            echo json_encode(['success' => true, 'message' => "Lixeira esvaziada ($done item(ns))."]);
            break;

        default:
            throw new Exception("Ação desconhecida em trash.php");
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
