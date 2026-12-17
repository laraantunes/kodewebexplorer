<?php
// public.php - Página pública para visualização e download de arquivos compartilhados
require_once('config.php');
require_once('shares_lib.php');

$workspace_path = dirname(__DIR__);
if (isset($env['WORKSPACE_PATH']) && trim($env['WORKSPACE_PATH']) !== '') {
    $workspace_path = trim($env['WORKSPACE_PATH']);
}
$resolved_ws = realpath($workspace_path) ?: $workspace_path;
$workspace_root = rtrim(str_replace('\\', '/', $resolved_ws), '/');

function public_fail($msg, $code = 404) {
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    die('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;background:#0b0114;color:#f0f0f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p>' . htmlspecialchars($msg) . '</p></body>');
}

$code = (string)($_GET['code'] ?? '');
if ($code === '') {
    public_fail("Link inválido ou expirado (código ausente).");
}

$shares = shares_load();
if (!isset($shares[$code])) {
    public_fail("Link inválido ou expirado.");
}
$share = $shares[$code];
if (share_expired($share)) {
    public_fail("Este link expirou. Peça um novo a quem compartilhou.", 410);
}

// Link com senha: libera por um cookie assinado depois da senha certa
if (!empty($share['password'])) {
    $cookieName = 'kwx_share_' . substr(hash('sha256', $code), 0, 16);
    $unlocked = hash_equals(share_unlock_cookie_value($code, $share), (string)($_COOKIE[$cookieName] ?? ''));
    $pwError = '';
    if (!$unlocked && $_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['share_password'])) {
        usleep(300000); // atrasa tentativas em série
        if (password_verify((string)$_POST['share_password'], $share['password'])) {
            setcookie($cookieName, share_unlock_cookie_value($code, $share), [
                'expires' => time() + 86400, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax',
                'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
            ]);
            header('Location: public.php?code=' . urlencode($code));
            exit;
        }
        $pwError = 'Senha incorreta.';
    }
    if (!$unlocked) {
        header('Content-Type: text/html; charset=utf-8');
        ?><!doctype html><html lang="pt-br"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link protegido</title></head>
        <body style="font-family:sans-serif;background:#0b0114;color:#f0f0f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
        <form method="post" style="background:#140523;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:28px;width:min(360px,90vw);display:flex;flex-direction:column;gap:12px">
            <h1 style="margin:0;font-size:20px">Link protegido</h1>
            <label for="share_password" style="font-size:14px;color:#c9c3dd">Digite a senha que recebeu junto com o link.</label>
            <input id="share_password" name="share_password" type="password" required autofocus style="padding:10px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#0b0114;color:#fff;font-size:15px">
            <?php if ($pwError): ?><div style="color:#fda29b;font-size:14px"><?= htmlspecialchars($pwError) ?></div><?php endif; ?>
            <button type="submit" style="padding:11px;border:0;border-radius:8px;background:#bd00ff;color:#fff;font-size:15px;font-weight:600;cursor:pointer">Abrir</button>
        </form></body></html><?php
        exit;
    }
}

// Resolve o item compartilhado e a subpasta pedida. Qualquer ".." é recusado e o resultado
// precisa ficar DENTRO do item compartilhado (não só dentro do workspace).
$segments = [];
foreach (preg_split('#[\\\\/]+#', (string)($_GET['sub'] ?? '')) as $seg) {
    if ($seg === '' || $seg === '.') continue;
    if ($seg === '..' || preg_match('/^[.\s]+$/', $seg) || strpos($seg, "\0") !== false) {
        public_fail("Acesso negado.", 403);
    }
    $segments[] = $seg;
}
$sub = implode('/', $segments);
$dir = trim(str_replace('\\', '/', $share['path']), '/');

$shareRoot = realpath(share_base($share, $workspace_root) . ($dir === '' ? '' : '/' . $dir));
if ($shareRoot === false) {
    public_fail("O arquivo ou pasta compartilhado não existe mais.");
}
$shareRoot = rtrim(str_replace('\\', '/', $shareRoot), '/');
$realTarget = realpath($shareRoot . ($sub === '' ? '' : '/' . $sub));
if ($realTarget === false) {
    public_fail("O arquivo ou pasta não foi encontrado.");
}
$targetPath = rtrim(str_replace('\\', '/', $realTarget), '/');
if ($targetPath !== $shareRoot && strpos($targetPath . '/', $shareRoot . '/') !== 0) {
    public_fail("Acesso negado.", 403);
}
$full_rel = trim($dir . ($dir === '' || $sub === '' ? '' : '/') . $sub, '/');

// Conta um acesso por visita à página (não por arquivo servido)
if (!isset($_GET['serve']) && !isset($_GET['read_file']) && !isset($_GET['download'])) {
    $all = shares_load();
    if (isset($all[$code])) {
        $all[$code]['hits']++;
        shares_save($all);
    }
}

$isDir = is_dir($targetPath);

// Handle direct download of a single file or a folder as ZIP
if (isset($_GET['download'])) {
    if (!$share['allow_download'] || ($isDir && !$share['allow_zip'])) {
        public_fail("Quem compartilhou não liberou o download.", 403);
    }
    if (!$isDir) {
        $mime = mime_content_type($targetPath) ?: 'application/octet-stream';
        header('Content-Type: ' . $mime);
        header('Content-Disposition: attachment; filename="' . str_replace(['"', "\r", "\n"], '', basename($targetPath)) . '"; filename*=UTF-8\'\'' . rawurlencode(basename($targetPath)));
        header('X-Content-Type-Options: nosniff');
        header('Content-Length: ' . filesize($targetPath));
        readfile($targetPath);
        exit;
    } else {
        if (!class_exists('ZipArchive')) {
            die("A extensão ZipArchive do PHP não está ativada no seu servidor.");
        }
        $zipName = (basename($targetPath) ? basename($targetPath) : 'raiz') . '_' . date('Y-m-d_His') . '.zip';
        $tmpZip = sys_get_temp_dir() . '/' . uniqid('zip_') . '_' . $zipName;

        $zip = new ZipArchive();
        if ($zip->open($tmpZip, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== TRUE) {
            die("Falha ao criar o arquivo ZIP temporário.");
        }
        
        if (!function_exists('add_folder_to_zip_public')) {
            function add_folder_to_zip_public($zip, $absFolder, $zipFolder) {
                $zip->addEmptyDir($zipFolder);
                $files = @scandir($absFolder) ?: [];
                foreach ($files as $file) {
                    if ($file === '.' || $file === '..') continue;
                    $full = "$absFolder/$file";
                    $zipRel = "$zipFolder/$file";
                    if (is_link($full)) continue;
                    if (is_dir($full)) {
                        add_folder_to_zip_public($zip, $full, $zipRel);
                    } else {
                        $zip->addFile($full, $zipRel);
                    }
                }
            }
        }
        
        add_folder_to_zip_public($zip, $targetPath, basename($targetPath) ?: 'raiz');
        $zip->close();
        
        if (file_exists($tmpZip)) {
            header('Content-Type: application/zip');
            header('Content-Disposition: attachment; filename="' . $zipName . '"');
            header('Content-Length: ' . filesize($tmpZip));
            readfile($tmpZip);
            @unlink($tmpZip);
            exit;
        } else {
            die("Erro: o arquivo zip gerado estava vazio.");
        }
    }
}

if (isset($_GET['serve']) && !$isDir) {
    $mime = mime_content_type($targetPath) ?: 'application/octet-stream';
    if (strpos($mime, 'text/') === 0 || in_array(pathinfo($targetPath, PATHINFO_EXTENSION), ['js', 'json', 'xml', 'md', 'env', 'css', 'php', 'sql', 'py'])) {
        $mime = 'text/plain; charset=utf-8';
    }
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($targetPath));
    header('X-Content-Type-Options: nosniff');
    // SVG/HTML compartilhados não podem rodar script na origem do Explorer
    if (in_array(strtolower(pathinfo($targetPath, PATHINFO_EXTENSION)), ['svg', 'html', 'htm', 'xhtml', 'xml'], true)) {
        header("Content-Security-Policy: sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'");
    }
    readfile($targetPath);
    exit;
}

if (isset($_GET['read_file']) && !$isDir) {
    header('Content-Type: application/json; charset=utf-8');
    $content = file_get_contents($targetPath);
    echo json_encode(['success' => true, 'content' => $content]);
    exit;
}

$files = [];
if ($isDir) {
    $items = scandir($targetPath);
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $full = $targetPath . '/' . $item;
        $files[] = [
            'name' => $item,
            'is_dir' => is_dir($full),
            'size' => is_file($full) ? filesize($full) : 0,
            'sub_path' => ($sub === '' ? '' : $sub . '/') . $item
        ];
    }
    // Ordenar: pastas primeiro
    usort($files, function($a, $b) {
        if ($a['is_dir'] == $b['is_dir']) {
            return strcasecmp($a['name'], $b['name']);
        }
        return $a['is_dir'] ? -1 : 1;
    });
}

function format_size($bytes) {
    if ($bytes == 0) return "0 B";
    $units = ["B", "KB", "MB", "GB", "TB"];
    $i = floor(log($bytes, 1024));
    return round($bytes / pow(1024, $i), 2) . " " . $units[$i];
}
?>
<!DOCTYPE html>
<html lang="pt-br">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Compartilhamento - KodeWeb Explorer</title>
    <link rel="icon" type="image/svg+xml" href="logo.svg">
    <link rel="apple-touch-icon" href="logo.svg">
    <link rel="stylesheet" href="<?= kwx_asset('style.css') ?>">
    <!-- CDNs: Ace Editor, SheetJS, Mammoth.js -->
    <script src="https://cdnjs.cloudflare.com/ajax/libs/ace/1.32.7/ace.js" referrerpolicy="no-referrer"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js" referrerpolicy="no-referrer"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js" referrerpolicy="no-referrer"></script>
    <script>
        const PUBLIC_SHARE_CODE = <?= json_encode($code) ?>;
        const PUBLIC_ALLOW_DOWNLOAD = <?= $share['allow_download'] ? 'true' : 'false' ?>;
        const APP_VERSION = "public-mode";
        function basename(str) { return str.split('/').pop(); }
        function strToExt(ext) { return (ext || '').toString().toLowerCase(); }
        function closeModal(id) { document.getElementById(id).classList.remove('active'); }
    </script>
    <style>
        :root {
            --bg-primary: #0b0114;
            --bg-secondary: #140523;
            --bg-card: #1c0931;
            --bg-hover: #320f4e;
            --text-primary: #f0f0f0;
            --text-muted: #9a92a6;
            --accent: #bd00ff;
            --border-color: rgba(255, 255, 255, 0.12);
        }
        body {
            font-family: 'Outfit', sans-serif, 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background-color: var(--bg-primary);
            color: var(--text-primary);
            margin: 0; padding: 20px;
            overflow: auto !important;
            height: auto !important;
            display: block !important;
        }
        .header {
            text-align: center; margin-bottom: 30px;
        }
        .header h1 {
            color: #fff; margin: 0; font-size: 24px;
        }
        .header p { color: var(--text-muted); margin-top: 5px; word-break: break-all; }
        
        .container {
            max-width: 800px;
            margin: 0 auto;
            background: var(--bg-secondary);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 20px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        }
        
        .file-list {
            list-style: none; padding: 0; margin: 0;
        }
        .file-item {
            display: flex; justify-content: space-between; align-items: center;
            padding: 12px 16px; border-bottom: 1px solid var(--border-color);
            transition: 0.2s;
        }
        .file-item:last-child { border-bottom: none; }
        .file-item:hover { background: var(--bg-hover); }
        
        .file-info { display: flex; align-items: center; gap: 12px; overflow: hidden; }
        .file-icon { font-size: 24px; flex-shrink: 0; }
        .file-name { font-weight: 500; word-break: break-all; }
        
        .btn-download {
            background: rgba(189, 0, 255, 0.15);
            color: var(--accent);
            border: 1px solid var(--accent);
            padding: 6px 12px;
            border-radius: 6px;
            text-decoration: none;
            font-size: 13px;
            font-weight: 600;
            transition: 0.2s;
            white-space: nowrap;
            flex-shrink: 0;
            box-sizing: border-box;
            text-align: center;
        }
        .file-item .btn-download {
            width: 155px;
        }
        .btn-download:hover {
            background: var(--accent);
            color: #fff;
            box-shadow: 0 0 10px rgba(189,0,255,0.4);
        }
        
        .btn-wrapper {
            display: flex;
            gap: 8px;
        }
        @media (max-width: 600px) {
            .file-item { flex-direction: column; align-items: flex-start; gap: 10px; }
            .btn-wrapper { width: 100%; flex-direction: column; gap: 6px; margin-top: 5px; }
            .btn-download { text-align: center; margin-top: 0; }
            .file-item .btn-download { width: 100%; }
        }
        
        /* Focus state for keyboard navigation */
        .file-item.kb-focused {
            background: var(--bg-hover);
            outline: 1px solid var(--accent);
            border-radius: 4px;
        }
    </style>
<?php if (!$share['allow_download']): ?>
    <style>[onclick^="downloadCurrentViewerFile"] { display: none !important; }</style>
    <?php endif; ?>
</head>
<body>
    <div class="header">
        <h1><?= $isDir ? '📁 Pasta Compartilhada' : '📄 Arquivo Compartilhado' ?></h1>
        <p><?= htmlspecialchars($full_rel === '' ? 'Raiz' : basename($full_rel)) ?></p>
    </div>
    
    <div class="container">
        <?php if (!$isDir): ?>
            <div style="text-align: center; padding: 30px;">
                <div style="font-size: 64px; margin-bottom: 10px;">📄</div>
                <div style="margin-bottom: 25px; font-size: 18px; font-weight: 500;"><?= htmlspecialchars(basename($targetPath)) ?></div>
                <div class="btn-wrapper" style="justify-content: center; margin-top: 15px; flex-wrap: wrap;">
                    <button onclick="openFileViewer(<?= htmlspecialchars(json_encode($sub), ENT_QUOTES) ?>, <?= htmlspecialchars(json_encode(basename($targetPath)), ENT_QUOTES) ?>)" class="btn-download" style="padding: 12px 24px; font-size: 16px; background:transparent; color:var(--text-primary); border-color:var(--border-color); cursor:pointer;">Visualizar</button>
                    <?php if ($share['allow_download']): ?>
                    <a href="public.php?code=<?= urlencode($code) ?>&sub=<?= urlencode($sub) ?>&download=1" class="btn-download" style="padding: 12px 24px; font-size: 16px;">Baixar Arquivo (<?= format_size(filesize($targetPath)) ?>)</a>
                    <?php endif; ?>
                </div>
            </div>
        <?php elseif (empty($files)): ?>
            <div style="text-align: center; color: var(--text-muted); padding: 30px;">Esta pasta está vazia.</div>
        <?php else: ?>
            <ul class="file-list">
                <?php if ($sub !== ''): 
                    $sub_normalized = str_replace('\\', '/', $sub);
                    $parent_sub = dirname($sub_normalized);
                    if ($parent_sub === '.' || $parent_sub === '/' || $parent_sub === '\\') {
                        $parent_sub = '';
                    }
                ?>
                <li class="file-item" style="padding: 0;">
                    <a href="public.php?code=<?= urlencode($code) ?>&sub=<?= urlencode($parent_sub) ?>" style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 16px; text-decoration: none; color: inherit;">
                        <span class="file-icon">⬅️</span>
                        <span class="file-name" style="font-weight: 600;">Voltar</span>
                    </a>
                </li>
                <?php endif; ?>
                
                <?php foreach($files as $f): ?>
                <li class="file-item">
                    <?php if ($f['is_dir']): ?>
                        <a href="public.php?code=<?= urlencode($code) ?>&sub=<?= urlencode($f['sub_path']) ?>" style="display: flex; align-items: center; gap: 12px; flex: 1; text-decoration: none; color: inherit;">
                            <span class="file-icon">📂</span>
                            <span class="file-name"><?= htmlspecialchars($f['name']) ?></span>
                        </a>
                        <?php if ($share['allow_download'] && $share['allow_zip']): ?>
                        <a href="public.php?code=<?= urlencode($code) ?>&sub=<?= urlencode($f['sub_path']) ?>&download=1" class="btn-download" style="border-color: var(--text-muted); color: var(--text-primary); background: transparent;">Baixar ZIP</a>
                        <?php endif; ?>
                    <?php else: ?>
                        <a href="javascript:void(0)" onclick="openFileViewer(<?= htmlspecialchars(json_encode($f['sub_path']), ENT_QUOTES) ?>, <?= htmlspecialchars(json_encode($f['name']), ENT_QUOTES) ?>)" style="display: flex; align-items: center; gap: 12px; flex: 1; text-decoration: none; color: inherit;">
                            <span class="file-icon">📄</span>
                            <span class="file-name"><?= htmlspecialchars($f['name']) ?></span>
                        </a>
                        <div class="btn-wrapper">
                            <button onclick="openFileViewer(<?= htmlspecialchars(json_encode($f['sub_path']), ENT_QUOTES) ?>, <?= htmlspecialchars(json_encode($f['name']), ENT_QUOTES) ?>)" class="btn-download" style="background:transparent; color:var(--text-primary); border-color:var(--border-color); cursor:pointer;">Visualizar</button>
                            <?php if ($share['allow_download']): ?>
                            <a href="public.php?code=<?= urlencode($code) ?>&sub=<?= urlencode($f['sub_path']) ?>&download=1" class="btn-download">Baixar (<?= format_size($f['size']) ?>)</a>
                            <?php endif; ?>
                        </div>
                    <?php endif; ?>
                </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </div>

    <!-- Modais e Toast -->
    <div id="toast-container" style="position: fixed; bottom: 70px; right: 20px; z-index: 10000; display: flex; flex-direction: column; gap: 10px; pointer-events: none;"></div>
    <?php require 'templates/modals.php'; ?>
    
    <script src="<?= kwx_asset('app/state.js') ?>"></script>
    <script src="<?= kwx_asset('app/viewer.js') ?>"></script>
    
    <script>
        document.addEventListener('DOMContentLoaded', () => {
            const items = Array.from(document.querySelectorAll('.file-item'));
            if (items.length === 0) return;
            
            let currentIndex = -1;

            document.addEventListener('keydown', (e) => {
                // Se a modal estiver aberta, não intercepte a navegação da lista
                const modal = document.getElementById('modal-viewer');
                if (modal && modal.classList.contains('active')) return;

                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (currentIndex < items.length - 1) {
                        if (currentIndex >= 0) items[currentIndex].classList.remove('kb-focused');
                        currentIndex++;
                        items[currentIndex].classList.add('kb-focused');
                        items[currentIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    }
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (currentIndex > 0) {
                        items[currentIndex].classList.remove('kb-focused');
                        currentIndex--;
                        items[currentIndex].classList.add('kb-focused');
                        items[currentIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    }
                } else if (e.key === 'Enter') {
                    if (currentIndex >= 0 && currentIndex < items.length) {
                        e.preventDefault();
                        // Simula o clique no primeiro elemento clicável (.file-info a, ou a)
                        const link = items[currentIndex].querySelector('a');
                        if (link) {
                            link.click();
                        }
                    }
                }
            });
        });
    </script>
</body>
</html>
