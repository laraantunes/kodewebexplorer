<?php
// api/chunked.php - Upload em partes (arquivos grandes, com retomada)
// Cada parte vai como corpo cru da requisição (php://input), então só post_max_size limita
// o tamanho de uma parte; upload_max_filesize não se aplica. As partes ficam em data/uploads
// até o arquivo ficar completo.
require_once __DIR__ . '/base.php';
require_once __DIR__ . '/files_helpers.php';

const KWX_CHUNK_MAX = 5 * 1024 * 1024;
const KWX_PART_TTL = 2 * 24 * 3600; // partes abandonadas somem depois de 2 dias

function kwx_ini_bytes($value) {
    $value = trim((string)$value);
    if ($value === '' || $value === '-1' || $value === '0') return PHP_INT_MAX;
    $num = (float)$value;
    switch (strtolower(substr($value, -1))) {
        case 'g': $num *= 1024;
        case 'm': $num *= 1024;
        case 'k': $num *= 1024;
    }
    return (int)$num;
}

function kwx_chunk_size() {
    $post = kwx_ini_bytes(ini_get('post_max_size'));
    // Margem para os cabeçalhos; nunca menos que 256 KB
    return (int)max(256 * 1024, min(KWX_CHUNK_MAX, $post - 64 * 1024));
}

function kwx_uploads_dir() {
    $dir = dirname(__DIR__) . '/data/uploads';
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    return $dir;
}

function kwx_part_file($id) {
    if (!preg_match('/^[a-f0-9]{32,64}$/', (string)$id)) {
        throw new Exception("Identificador de upload inválido.");
    }
    return kwx_uploads_dir() . '/' . $id . '.part';
}

function kwx_clean_old_parts() {
    foreach (glob(kwx_uploads_dir() . '/*.part') ?: [] as $f) {
        if (@filemtime($f) < time() - KWX_PART_TTL) @unlink($f);
    }
}

function kwx_part_size($file) {
    clearstatcache(true, $file);
    return is_file($file) ? (int)filesize($file) : 0;
}

try {
    switch ($action) {
        // Quanto do arquivo o servidor já tem (para retomar) e o tamanho de parte aceito
        case 'chunk_status':
            kwx_clean_old_parts();
            $part = kwx_part_file($_POST['upload_id'] ?? '');
            echo json_encode([
                'success' => true,
                'received' => kwx_part_size($part),
                'chunk_size' => kwx_chunk_size(),
            ]);
            break;

        // Corpo cru = bytes a partir de "offset". Se o offset não bate com o que já está salvo,
        // nada é gravado e a resposta diz de onde continuar.
        case 'chunk_put':
            $part = kwx_part_file($_GET['upload_id'] ?? '');
            $offset = (int)($_GET['offset'] ?? -1);
            $total = (int)($_GET['total'] ?? -1);
            $have = kwx_part_size($part);
            if ($offset !== $have) {
                echo json_encode(['success' => false, 'mismatch' => true, 'received' => $have]);
                break;
            }
            $in = fopen('php://input', 'rb');
            $out = fopen($part, $have > 0 ? 'ab' : 'wb');
            if (!$in || !$out) throw new Exception("Não foi possível gravar a parte no servidor.");
            $written = stream_copy_to_stream($in, $out, kwx_chunk_size() + 1);
            fclose($in);
            fclose($out);
            if ($written === false || $written > kwx_chunk_size() || ($total >= 0 && $have + $written > $total)) {
                // Parte maior que o permitido: desfaz o que entrou
                if ($have === 0) {
                    @unlink($part);
                } else {
                    $fh = fopen($part, 'r+b');
                    if ($fh) { ftruncate($fh, $have); fclose($fh); }
                }
                throw new Exception("Parte recusada (tamanho inválido).");
            }
            echo json_encode(['success' => true, 'received' => $have + $written]);
            break;

        // Move o arquivo completo para o destino
        case 'chunk_finish':
            $part = kwx_part_file($_POST['upload_id'] ?? '');
            $total = (int)($_POST['total'] ?? -1);
            if (!is_file($part) || kwx_part_size($part) !== $total) {
                throw new Exception("O arquivo ainda não chegou inteiro ao servidor.");
            }
            $parent = get_decoded_param('target_path_b64', 'target_path', '');
            if (!is_dir(get_absolute_path($parent))) {
                throw new Exception("A pasta de destino selecionada para o upload não existe no servidor.");
            }
            $relPath = trim(str_replace('\\', '/', get_decoded_param('relative_path_b64', 'relative_path', '')), '/');
            if ($relPath === '') throw new Exception("Nome do arquivo ausente.");
            $targetFile = get_item_path(rtrim($parent, '/') . '/' . $relPath);
            $targetDir = dirname($targetFile);
            if (!is_dir($targetDir)) @mkdir($targetDir, 0755, true);
            if (is_dir($targetFile)) throw new Exception("Já existe uma pasta com esse nome no destino.");
            if (is_file($targetFile)) @unlink($targetFile);
            if (!@rename($part, $targetFile)) {
                throw new Exception("Falha ao gravar '" . basename($targetFile) . "' no disco do servidor.");
            }
            @chmod($targetFile, 0644);
            echo json_encode(['success' => true, 'message' => "Arquivo '" . basename($targetFile) . "' enviado com sucesso!"]);
            break;

        // Desiste do upload e apaga a parte guardada
        case 'chunk_cancel':
            $part = kwx_part_file($_POST['upload_id'] ?? '');
            if (is_file($part)) @unlink($part);
            echo json_encode(['success' => true]);
            break;

        default:
            throw new Exception("Ação inválida.");
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
