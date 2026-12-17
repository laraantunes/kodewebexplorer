<?php
// api/trash_lib.php - Lixeira: itens excluídos vão para data/trash e podem ser restaurados por 30 dias

const KWX_TRASH_DAYS = 30;

function trash_dir() {
    $dir = kwx_data_dir() . '/trash';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    return $dir;
}

function trash_index_load() {
    $file = trash_dir() . '/index.json';
    $data = file_exists($file) ? json_decode((string)file_get_contents($file), true) : [];
    return is_array($data) ? $data : [];
}

function trash_index_save($index) {
    file_put_contents(trash_dir() . '/index.json', json_encode($index, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
}

/** Workspace root as stored in the index (forward slashes, keeps "C:/" and "/"). */
function trash_root_norm($root) {
    $r = rtrim(str_replace('\\', '/', (string)$root), '/');
    if ($r === '') return '/';
    if (preg_match('/^[A-Za-z]:$/', $r)) $r .= '/';
    return $r;
}

/** Root of an item: its own, or the current workspace for items deleted before roots were saved. */
function trash_entry_root($entry) {
    return trash_root_norm(!empty($entry['root']) ? $entry['root'] : WORKSPACE_ROOT);
}

function trash_is_current_root($entry) {
    return strcasecmp(trash_entry_root($entry), trash_root_norm(WORKSPACE_ROOT)) === 0;
}

/**
 * Older items (without root) get the given root when the folder they came from exists there,
 * so switching workspaces doesn't restore them elsewhere.
 */
function trash_stamp_root($root) {
    $base = trash_root_norm($root);
    $index = trash_index_load();
    $changed = false;
    foreach ($index as &$entry) {
        if (!empty($entry['root'])) continue;
        $parent = dirname(str_replace('\\', '/', (string)($entry['original'] ?? '')));
        if ($parent === '.' || $parent === '/' || is_dir(rtrim($base, '/') . '/' . $parent)) { $entry['root'] = $base; $changed = true; }
    }
    unset($entry);
    if ($changed) trash_index_save($index);
}

function trash_size($path) {
    if (is_file($path)) return (int)@filesize($path);
    $total = 0;
    try {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($path, FilesystemIterator::SKIP_DOTS));
        foreach ($it as $f) {
            if ($f->isFile()) $total += $f->getSize();
            if ($total > 5e10) break;
        }
    } catch (Exception $e) {}
    return $total;
}

/** Moves an item into the trash. Returns its trash id, or null on failure. */
function trash_item($abs) {
    $id = date('YmdHis') . '_' . bin2hex(random_bytes(4));
    $slot = trash_dir() . '/' . $id;
    if (!@mkdir($slot, 0755, true)) return null;
    $name = basename($abs);
    $isDir = is_dir($abs) && !is_link($abs);
    $size = $isDir ? trash_size($abs) : (int)@filesize($abs);
    $dest = $slot . '/' . $name;
    $removed = @rename($abs, $dest);
    if (!$removed) {
        // Outro disco (ex.: Docker ou pasta de dados em outra unidade): copia e apaga a origem
        if (!($isDir ? copy_dir($abs, $dest) : @copy($abs, $dest))) {
            delete_dir($slot);
            return null;
        }
        // If part of the source couldn't be removed, the copy stays in the trash: the rest is already gone
        $removed = delete_dir($abs);
    }
    $index = trash_index_load();
    $index[$id] = [
        'name' => $name,
        'original' => get_relative_path($abs),
        'root' => trash_root_norm(WORKSPACE_ROOT),
        'is_dir' => $isDir,
        'size' => $size,
        'deleted_at' => time(),
    ];
    trash_index_save($index);
    return $removed ? $id : null;
}

function trash_valid_id($id) {
    return is_string($id) && preg_match('/^\d{14}_[a-f0-9]{8}$/', $id);
}

/** Puts an item back where it was (with "(restaurado)" if the name is taken). */
function trash_restore($id, &$restoredTo) {
    $index = trash_index_load();
    if (!trash_valid_id($id) || !isset($index[$id])) return false;
    $entry = $index[$id];
    $src = trash_dir() . '/' . $id . '/' . $entry['name'];
    if (!file_exists($src)) {
        unset($index[$id]);
        trash_index_save($index);
        return false;
    }
    $parentRel = dirname(str_replace('\\', '/', $entry['original']));
    if ($parentRel === '.') $parentRel = '';
    $sameRoot = trash_is_current_root($entry);
    if ($sameRoot) {
        $parentAbs = get_absolute_path($parentRel);
    } else {
        // Deleted in another workspace: goes back there
        $base = realpath(trash_entry_root($entry));
        if ($base === false) return false;
        foreach (explode('/', $parentRel) as $seg) {
            if ($seg === '..' || preg_match('/^[.\s]+$/', $seg)) return false;
        }
        $parentAbs = rtrim(str_replace('\\', '/', $base), '/') . ($parentRel === '' ? '' : '/' . $parentRel);
    }
    if (!is_dir($parentAbs)) @mkdir($parentAbs, 0755, true);
    $target = $parentAbs . '/' . $entry['name'];
    if (file_exists($target)) {
        $dot = strrpos($entry['name'], '.');
        $base = $dot > 0 ? substr($entry['name'], 0, $dot) : $entry['name'];
        $ext = $dot > 0 ? substr($entry['name'], $dot) : '';
        $n = 1;
        do {
            $target = $parentAbs . '/' . $base . ($n === 1 ? ' (restaurado)' : " (restaurado $n)") . $ext;
            $n++;
        } while (file_exists($target));
    }
    $ok = @rename($src, $target);
    if (!$ok) {
        $ok = is_dir($src) ? copy_dir($src, $target) : @copy($src, $target);
        if ($ok) delete_dir($src);
    }
    if (!$ok) return false;
    @rmdir(trash_dir() . '/' . $id);
    unset($index[$id]);
    trash_index_save($index);
    $restoredTo = $sameRoot ? get_relative_path($target) : str_replace('\\', '/', $target);
    return true;
}

function trash_purge($id) {
    $index = trash_index_load();
    if (!trash_valid_id($id)) return false;
    $slot = trash_dir() . '/' . $id;
    if (is_dir($slot) && !delete_dir($slot)) return false;
    unset($index[$id]);
    trash_index_save($index);
    return true;
}

/** Items older than KWX_TRASH_DAYS are removed for good. */
function trash_cleanup() {
    $limit = time() - KWX_TRASH_DAYS * 86400;
    foreach (trash_index_load() as $id => $entry) {
        if (($entry['deleted_at'] ?? 0) < $limit) trash_purge($id);
    }
}
