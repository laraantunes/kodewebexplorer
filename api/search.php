<?php
// api/search.php - Busca recursiva por arquivos e pastas
require_once __DIR__ . '/base.php';
require_once dirname(__DIR__) . '/media_lib.php';
// A long search must not hold the session lock (thumbnails and other requests would wait)
session_write_close();

try {
    $query = trim($_GET['query'] ?? $_POST['query'] ?? '');
    $scope = $_GET['scope'] ?? 'current'; // 'current' ou 'all'
    $currentPath = $_GET['current_path'] ?? '';
    
    if (empty($query) || strlen($query) < 1) {
        echo json_encode(['success' => true, 'results' => []]);
        exit;
    }
    
    $baseDir = ($scope === 'current' && !empty($currentPath)) ? get_absolute_path($currentPath) : WORKSPACE_ROOT;
    
    if (!is_dir($baseDir)) {
        throw new Exception("Diretório de busca inacessível.");
    }
    
    $results = [];
    $maxResults = 250; // Teto para evitar travamento em hospedagens com milhões de arquivos
    
    // Accents and case don't matter: "orcamento" finds "Orçamento"
    search_recursive($baseDir, kwx_fold($query), $results, $maxResults);
    
    echo json_encode([
        'success' => true, 
        'query' => $query, 
        'scope' => $scope,
        'count' => count($results),
        'results' => $results
    ]);
    
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

function search_recursive($dir, $q, &$results, $max) {
    if (count($results) >= $max) return;
    
    $items = @scandir($dir);
    if ($items === false) return;
    
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $fullPath = $dir . '/' . $item;
        
        // Verifica correspondência no nome
        if (mb_strpos(kwx_fold($item), $q) !== false) {
            $isDir = is_dir($fullPath);
            $size = $isDir ? 0 : @filesize($fullPath);
            $mtime = @filemtime($fullPath);
            $rel = get_relative_path($fullPath);
            $parentRel = dirname($rel) === '.' ? '' : dirname($rel);
            
            $results[] = [
                'name' => $item,
                'path' => $rel,
                'parent_path' => str_replace('\\', '/', $parentRel),
                'is_dir' => $isDir,
                'size_formatted' => format_size($size),
                'modified' => $mtime ? date('d/m/Y H:i', $mtime) : '-',
                'ext' => $ext = $isDir ? '' : strtolower(pathinfo($item, PATHINFO_EXTENSION)),
                // Used by the TV mode (thumbnails and viewers)
                'kind' => kwx_kind_of($ext, $isDir),
                'size' => (int)$size,
                'mtime' => (int)$mtime,
                'thumb' => !$isDir && kwx_can_thumb($ext),
            ];
            if (count($results) >= $max) break;
        }
        
        // Recursão para dentro das pastas
        // Não segue links (evita laços e saídas do workspace) nem entra em pastas pesadas/de sistema
        if (is_dir($fullPath) && !is_link($fullPath)) {
            if (!in_array($item, ['.git', 'node_modules', 'vendor', '.svn', '.hg'], true)
                && realpath($fullPath) !== realpath(__DIR__ . '/../data')) {
                search_recursive($fullPath, $q, $results, $max);
            }
        }
    }
}
