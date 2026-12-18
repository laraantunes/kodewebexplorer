<?php
// tv.php - Modo TV: interface em tela cheia para TV, teclado, controle remoto e controle de videogame.
// Página própria (não carrega o Ace nem os leitores de documentos do index.php); usa o mesmo login e a mesma API.
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/config.php';

// Pasta de onde o Explorer abriu o Modo TV. A API confere de novo; aqui só evita lixo na página.
$start = trim(str_replace('\\', '/', (string)($_GET['path'] ?? '')), '/');
if (strpos($start, "\0") !== false || preg_match('#(^|/)\.{1,2}(/|$)#', $start)) $start = '';

$workspace_path = dirname(__DIR__);
if (isset($env['WORKSPACE_PATH']) && trim($env['WORKSPACE_PATH']) !== '') {
    $workspace_path = trim($env['WORKSPACE_PATH']);
}
$ws_root = str_replace('\\', '/', realpath($workspace_path) ?: $workspace_path);
$ws_name = basename(rtrim($ws_root, '/')) ?: $ws_root;

$tv_scripts = [
    'tv/core/ui.js', 'tv/core/qr.js', 'tv/core/api.js', 'tv/core/focus.js', 'tv/core/router.js', 'tv/core/input.js',
    'tv/screens/home.js', 'tv/screens/folder.js', 'tv/screens/item.js', 'tv/screens/places.js',
    'tv/screens/lists.js', 'tv/screens/help.js', 'tv/screens/actions.js', 'tv/screens/search.js',
    'tv/viewers/shell.js', 'tv/viewers/photo.js', 'tv/viewers/video.js', 'tv/viewers/audio.js', 'tv/viewers/pdf.js', 'tv/viewers/text.js',
    'tv/app.js',
];
?>
<!DOCTYPE html>
<html lang="pt-br">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Modo TV · KodeWeb Explorer</title>
    <meta name="csrf-token" content="<?= htmlspecialchars(kwx_csrf_token()) ?>">
    <meta name="theme-color" content="#0D0818">
    <link rel="icon" type="image/svg+xml" href="logo.svg">
    <link rel="manifest" href="manifest.json">
    <link rel="stylesheet" href="<?= kwx_asset('tv/tv.css') ?>">
    <script>
        window.TV_BOOT = <?= json_encode([
            'version' => $app_version,
            'start' => $start,
            'workspace' => $ws_name,
            'workspaceRoot' => $ws_root,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
    </script>
</head>
<body>
    <div id="tv-layers" aria-live="polite"></div>
    <div id="tv-ring" aria-hidden="true"></div>
    <footer id="tv-hints" class="tv-hints"></footer>
    <div id="tv-toast" class="tv-toast" role="status"></div>
    <div id="tv-gate" class="tv-gate">
        <img src="logo.svg" alt="" class="tv-gate-logo">
        <div class="tv-gate-title">Modo TV</div>
        <div class="tv-gate-text">Pressione <b>Enter</b> ou clique para começar</div>
        <div class="tv-gate-sub">Setas, Enter e Backspace levam a qualquer lugar. Um controle de videogame também funciona.</div>
    </div>
    <noscript><p style="padding:40px;color:#fff">O Modo TV precisa de JavaScript.</p></noscript>
<?php foreach ($tv_scripts as $s): ?>
    <script src="<?= kwx_asset($s) ?>"></script>
<?php endforeach; ?>
</body>
</html>
