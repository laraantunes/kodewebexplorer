<?php
// share_target.php - Recebe arquivos enviados pelo "Compartilhar" nativo via PWA
require_once('auth.php');
require_once('config.php'); 

$workspace_path = dirname(__DIR__);
if (isset($env['WORKSPACE_PATH']) && trim($env['WORKSPACE_PATH']) !== '') {
    $workspace_path = trim($env['WORKSPACE_PATH']);
}
$resolved_ws = realpath($workspace_path) ?: $workspace_path;
$targetDir = str_replace('\\', '/', $resolved_ws);

// Arquivos recebidos pelo "Compartilhar" do celular vão primeiro para data/inbox (fora do site).
// Só vão para o workspace depois que a usuária confirma nesta página (com o token CSRF), sem
// sobrescrever nada: um site de fora não consegue mais gravar arquivos direto no htdocs.
$inboxRoot = kwx_data_dir() . '/inbox';
if (!is_dir($inboxRoot)) @mkdir($inboxRoot, 0755, true);

// Limpa lotes esquecidos com mais de 1 dia
foreach (glob($inboxRoot . '/*', GLOB_ONLYDIR) ?: [] as $old) {
    if (filemtime($old) < time() - 86400) {
        foreach (glob($old . '/*') ?: [] as $f) @unlink($f);
        @rmdir($old);
    }
}

function inbox_clean_name($name) {
    $name = basename(str_replace('\\', '/', (string)$name));
    $name = preg_replace('/[\x00-\x1F<>:"|?*]/u', '_', $name);
    $name = trim($name, " .");
    return $name === '' ? 'arquivo' : $name;
}

function inbox_batch_files($dir) {
    $out = [];
    foreach (scandir($dir) ?: [] as $f) {
        if ($f !== '.' && $f !== '..' && is_file($dir . '/' . $f)) $out[] = $f;
    }
    return $out;
}

/** Pasta de destino relativa ao workspace, sem ".." e sem sair dele. */
function inbox_dest_dir($root, $rel) {
    $segs = [];
    foreach (preg_split('#[\\\\/]+#', (string)$rel) as $seg) {
        if ($seg === '' || $seg === '.') continue;
        if ($seg === '..' || preg_match('/^[.\s]+$/', $seg) || strpos($seg, "\0") !== false) return false;
        $segs[] = $seg;
    }
    $real = realpath($root . ($segs ? '/' . implode('/', $segs) : ''));
    if ($real === false || !is_dir($real)) return false;
    $real = rtrim(str_replace('\\', '/', $real), '/');
    $rootN = rtrim($root, '/');
    if ($real !== $rootN && strpos($real . '/', $rootN . '/') !== 0) return false;
    return $real;
}

$message = "";
$status = "";
$batchId = (string)($_GET['batch'] ?? $_POST['batch'] ?? '');
if (!preg_match('/^[a-f0-9]{16}$/', $batchId) || !in_array($batchId, $_SESSION['kwx_inbox'] ?? [], true)) {
    $batchId = '';
}
$batchDir = $batchId !== '' ? $inboxRoot . '/' . $batchId : '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_FILES['shared_files'])) {
    // 1) Recebe do celular: guarda na caixa de entrada e mostra a confirmação
    $files = $_FILES['shared_files'];
    if (!is_array($files['name'])) {
        $files = array_map(fn($v) => [$v], $files);
    }
    $newBatch = bin2hex(random_bytes(8));
    $dir = $inboxRoot . '/' . $newBatch;
    @mkdir($dir, 0755, true);
    $count = 0;
    for ($i = 0; $i < count($files['name']); $i++) {
        if ($files['error'][$i] !== UPLOAD_ERR_OK) continue;
        $name = inbox_clean_name($files['name'][$i]);
        $target = $dir . '/' . $name;
        for ($n = 2; file_exists($target); $n++) $target = $dir . '/' . $n . '-' . $name;
        if (@move_uploaded_file($files['tmp_name'][$i], $target)) $count++;
    }
    if ($count === 0) {
        @rmdir($dir);
        $status = 'error';
        $message = 'Nenhum arquivo válido foi recebido.';
    } else {
        $_SESSION['kwx_inbox'][] = $newBatch;
        header('Location: share_target.php?batch=' . $newBatch);
        exit;
    }
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // 2) Confirmação feita nesta página
    if (!kwx_csrf_valid() || $batchId === '' || !is_dir($batchDir)) {
        $status = 'error';
        $message = 'Esta confirmação expirou. Compartilhe os arquivos de novo.';
    } elseif (($_POST['op'] ?? '') === 'discard') {
        foreach (inbox_batch_files($batchDir) as $f) @unlink($batchDir . '/' . $f);
        @rmdir($batchDir);
        $_SESSION['kwx_inbox'] = array_values(array_diff($_SESSION['kwx_inbox'] ?? [], [$batchId]));
        $status = 'discarded';
        $message = 'Os arquivos recebidos foram descartados.';
    } else {
        $dest = inbox_dest_dir($targetDir, $_POST['dest'] ?? '');
        if ($dest === false) {
            $status = 'pending';
            $message = 'Pasta de destino não encontrada. Confira o caminho.';
        } else {
            $saved = 0;
            $errors = [];
            foreach (inbox_batch_files($batchDir) as $f) {
                $target = $dest . '/' . $f;
                if (file_exists($target)) {
                    $dot = strrpos($f, '.');
                    $base = $dot > 0 ? substr($f, 0, $dot) : $f;
                    $ext = $dot > 0 ? substr($f, $dot) : '';
                    for ($n = 2; file_exists($target); $n++) $target = $dest . '/' . $base . " ($n)" . $ext;
                }
                if (@rename($batchDir . '/' . $f, $target)) $saved++; else $errors[] = $f;
            }
            if (!$errors) {
                @rmdir($batchDir);
                $_SESSION['kwx_inbox'] = array_values(array_diff($_SESSION['kwx_inbox'] ?? [], [$batchId]));
            }
            $relDest = trim(substr($dest, strlen(rtrim($targetDir, '/'))), '/');
            $status = $saved ? 'success' : 'error';
            $message = $saved
                ? "$saved arquivo(s) salvo(s) em /" . $relDest . ($errors ? '. Falharam: ' . implode(', ', $errors) : '') . '.'
                : 'Não foi possível salvar os arquivos. Verifique as permissões da pasta.';
        }
    }
}

$pendingFiles = ($status === '' || $status === 'pending') && $batchId !== '' && is_dir($batchDir) ? inbox_batch_files($batchDir) : [];
if ($pendingFiles) $status = 'pending';
?>
<!DOCTYPE html>
<html lang="pt-br">
<?php require 'templates/head.php'; ?>
<style>
body { 
    display: flex; align-items: center; justify-content: center; 
    height: 100dvh; background: var(--bg-primary); 
}
.share-container { 
    text-align: center; background: var(--bg-secondary); padding: 40px; 
    border-radius: 12px; border: 1px solid var(--border-color); 
    width: 90%; max-width: 400px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);
}
.share-icon { font-size: 64px; margin-bottom: 20px; }
.share-title { font-size: 20px; font-weight: 600; margin-bottom: 10px; color: var(--text-highlight); }
.share-msg { color: var(--text-muted); margin-bottom: 30px; font-size: 14px; }
.btn-back { 
    background: var(--accent); color: white; border: none; padding: 12px 24px; 
    border-radius: 8px; font-size: 14px; cursor: pointer; text-decoration: none; 
    display: inline-block; font-weight: 500; transition: 0.2s;
}
.btn-back:hover { box-shadow: 0 0 15px var(--accent-glow); }
.btn-back.btn-secondary { background: transparent; border: 1px solid var(--border-color); color: var(--text-primary); }
.share-files { list-style: none; padding: 0; margin: 0 0 18px; text-align: left; font-size: 13px; max-height: 30vh; overflow-y: auto; }
.share-files li { padding: 6px 0; border-bottom: 1px solid var(--border-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.share-files li span { color: var(--text-muted); font-size: 11px; margin-left: 6px; }
.share-form { display: flex; flex-direction: column; gap: 8px; text-align: left; }
.share-form label { font-size: 12px; color: var(--text-muted); }
.share-form input[type="text"] { background: var(--bg-input); border: 1px solid var(--border-color); color: var(--text-primary); border-radius: 6px; padding: 10px; font-size: 14px; }
.share-hint { font-size: 11px; color: var(--text-muted); margin: 0; }
.share-buttons { display: flex; gap: 10px; justify-content: flex-end; margin-top: 10px; }
</style>
<body>
<div class="share-container">
    <?php if ($status === 'pending'): ?>
        <div class="share-icon">📥</div>
        <div class="share-title">Salvar arquivos recebidos?</div>
        <?php if ($message): ?><div class="share-msg" style="color: var(--accent-danger); margin-bottom: 12px;"><?= htmlspecialchars($message) ?></div><?php endif; ?>
        <ul class="share-files">
            <?php foreach ($pendingFiles as $f): ?>
                <li>📄 <?= htmlspecialchars($f) ?> <span><?= htmlspecialchars(number_format(filesize($batchDir . '/' . $f) / 1024, 0, ',', '.')) ?> KB</span></li>
            <?php endforeach; ?>
        </ul>
        <form method="post" action="share_target.php" class="share-form">
            <input type="hidden" name="_csrf" value="<?= htmlspecialchars(kwx_csrf_token()) ?>">
            <input type="hidden" name="batch" value="<?= htmlspecialchars($batchId) ?>">
            <label for="share-dest">Pasta de destino (vazio = raiz do workspace)</label>
            <input type="text" id="share-dest" name="dest" value="<?= htmlspecialchars($_POST['dest'] ?? '') ?>" placeholder="ex.: uploads/celular" autocomplete="off">
            <p class="share-hint">Se já existir um arquivo com o mesmo nome, o novo é salvo com um número no fim; nada é sobrescrito.</p>
            <div class="share-buttons">
                <button type="submit" name="op" value="discard" class="btn-back btn-secondary" formnovalidate>Descartar</button>
                <button type="submit" name="op" value="save" class="btn-back">Salvar</button>
            </div>
        </form>
    <?php elseif ($status === 'success' || $status === 'discarded'): ?>
        <div class="share-icon"><?= $status === 'success' ? '✅' : '🗑️' ?></div>
        <div class="share-title"><?= $status === 'success' ? 'Arquivos salvos' : 'Descartados' ?></div>
        <div class="share-msg"><?= htmlspecialchars($message) ?></div>
        <a href="index.php" class="btn-back">Voltar ao Explorer</a>
    <?php elseif ($status === 'error'): ?>
        <div class="share-icon">❌</div>
        <div class="share-title">Erro no envio</div>
        <div class="share-msg"><?= htmlspecialchars($message) ?></div>
        <a href="index.php" class="btn-back">Voltar ao Explorer</a>
    <?php else: ?>
        <div class="share-icon">⚠️</div>
        <div class="share-title">Nenhum arquivo</div>
        <div class="share-msg">Nenhum arquivo válido foi recebido na requisição.</div>
        <a href="index.php" class="btn-back">Voltar ao Explorer</a>
    <?php endif; ?>
</div>
</body>
</html>
