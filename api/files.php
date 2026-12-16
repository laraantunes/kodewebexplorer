<?php
// api/files.php - Gerenciamento completo de pastas e arquivos no servidor
require_once __DIR__ . '/base.php';
require_once __DIR__ . '/files_helpers.php';
require_once __DIR__ . '/trash_lib.php';

try {
    switch ($action) {
        case 'list_files':
            $relativePath = $_GET['path'] ?? $_POST['path'] ?? '';
            $absPath = get_absolute_path($relativePath);
            
            if (!is_dir($absPath)) {
                if (is_file($absPath)) {
                    $parentPath = dirname($absPath);
                    echo json_encode([
                        'success' => true,
                        'is_file_redirect' => true,
                        'parent_path' => get_relative_path($parentPath),
                        'file_to_select' => get_relative_path($absPath)
                    ]);
                    exit;
                }
                throw new Exception("Diretório não encontrado: " . htmlspecialchars($relativePath));
            }
            
            $items = [];
            $scans = @scandir($absPath);
            if ($scans === false) {
                throw new Exception("Sem permissão de leitura neste diretório.");
            }
            
            foreach ($scans as $file) {
                if ($file === '.' || $file === '..') continue;
                
                $fullPath = $absPath . '/' . $file;
                $isDir = is_dir($fullPath);
                $itemRelPath = get_relative_path($fullPath);
                $size = $isDir ? 0 : @filesize($fullPath);
                $mtime = @filemtime($fullPath);
                
                $items[] = [
                    'name' => $file,
                    'path' => $itemRelPath,
                    'is_dir' => $isDir,
                    'size' => $size,
                    'size_formatted' => format_size($size),
                    'modified' => $mtime ? date('d/m/Y H:i', $mtime) : '-',
                    'timestamp' => $mtime ?: 0,
                    'ext' => $isDir ? '' : strtolower(pathinfo($file, PATHINFO_EXTENSION)),
                    'perms' => get_file_permissions($fullPath)
                ];
            }
            
            // Ordenar: pastas primeiro, depois ordem alfabética do nome
            usort($items, function($a, $b) {
                if ($a['is_dir'] && !$b['is_dir']) return -1;
                if (!$a['is_dir'] && $b['is_dir']) return 1;
                return strcasecmp($a['name'], $b['name']);
            });
            
            echo json_encode([
                'success' => true, 
                'current_path' => $relativePath, 
                'files' => $items,
                'total_items' => count($items)
            ]);
            break;

        case 'list_tree':
            // Carrega subpastas para o Explorer à esquerda (Lazy loading por nó)
            $relativePath = $_GET['path'] ?? '';
            $absPath = get_absolute_path($relativePath);
            
            if (!is_dir($absPath)) {
                echo json_encode(['success' => true, 'folders' => []]);
                break;
            }
            
            $folders = [];
            $scans = @scandir($absPath);
            if ($scans !== false) {
                foreach ($scans as $f) {
                    if ($f === '.' || $f === '..') continue;
                    $full = $absPath . '/' . $f;
                    if (is_dir($full)) {
                        $folders[] = [
                            'name' => $f,
                            'path' => get_relative_path($full),
                            'has_children' => folder_has_subfolder($full)
                        ];
                    }
                }
            }
            usort($folders, fn($a, $b) => strcasecmp($a['name'], $b['name']));
            echo json_encode(['success' => true, 'folders' => $folders]);
            break;

        case 'create_folder':
            $parent = $_POST['parent'] ?? '';
            $name = trim($_POST['name'] ?? '');
            if (empty($name)) throw new Exception("Nome da pasta não pode ser vazio.");
            
            $target = get_item_path(rtrim($parent, '/') . '/' . $name);
            
            if (file_exists($target)) throw new Exception("Já existe uma pasta ou arquivo com este nome.");
            
            if (@mkdir($target, 0755, true)) {
                echo json_encode(['success' => true, 'message' => "Pasta '$name' criada com sucesso!"]);
            } else {
                throw new Exception("Falha ao criar pasta. Verifique permissões.");
            }
            break;

        case 'create_file':
            $parent = $_POST['parent'] ?? '';
            $name = trim($_POST['name'] ?? '');
            if (empty($name)) throw new Exception("Nome do arquivo não pode ser vazio.");
            
            $target = get_item_path(rtrim($parent, '/') . '/' . $name);
            
            if (file_exists($target)) throw new Exception("O arquivo '$name' já existe nesta pasta.");
            
            if (@file_put_contents($target, "") !== false) {
                echo json_encode(['success' => true, 'message' => "Arquivo '$name' criado!"]);
            } else {
                throw new Exception("Falha ao criar arquivo de texto.");
            }
            break;

        case 'read_file':
            $path = get_decoded_param('path_b64', 'path', '');
            $absPath = get_absolute_path($path);
            
            if (!file_exists($absPath) || is_dir($absPath)) {
                throw new Exception("Arquivo não encontrado ou é uma pasta.");
            }
            
            $content = file_get_contents($absPath);
            echo json_encode(['success' => true, 'content' => $content, 'path' => $path]);
            break;

        case 'save_file':
            $path = get_decoded_param('path_b64', 'path', '');
            $content = get_decoded_param('content_b64', 'content', '');
            $absPath = get_item_path($path);
            if (is_dir($absPath)) throw new Exception("O caminho é uma pasta.");
            
            if (@file_put_contents($absPath, $content) !== false) {
                echo json_encode(['success' => true, 'message' => "Arquivo salvo com sucesso!"]);
            } else {
                throw new Exception("Não foi possível salvar o arquivo no disco.");
            }
            break;

        case 'upload_file':
            $parent = get_decoded_param('target_path_b64', 'target_path', '');
            $absParent = get_absolute_path($parent);

            if (!is_dir($absParent)) {
                throw new Exception("A pasta de destino selecionada para o upload não existe no servidor.");
            }

            if (empty($_FILES['file'])) {
                throw new Exception("Nenhum arquivo recebido pelo servidor. Verifique o tamanho limite no php.ini (post_max_size/upload_max_filesize).");
            }

            $file = $_FILES['file'];
            if ($file['error'] !== UPLOAD_ERR_OK) {
                throw new Exception("Erro no upload do arquivo: código erro {$file['error']}");
            }

            $relPath = get_decoded_param('relative_path_b64', 'relative_path', '');
            $inner = trim(str_replace('\\', '/', $relPath), '/') !== '' ? $relPath : valid_item_name(basename($file['name']));
            // Cada parte do caminho é validada: nada sai da pasta de destino
            $targetFile = get_item_path(rtrim($parent, '/') . '/' . $inner);
            $fileName = basename($targetFile);
            $targetDir = dirname($targetFile);
            if (!is_dir($targetDir)) {
                @mkdir($targetDir, 0755, true);
            }

            if (@move_uploaded_file($file['tmp_name'], $targetFile)) {
                echo json_encode([
                    'success' => true,
                    'message' => "Arquivo '$fileName' enviado com sucesso!"
                ]);
            } else {
                throw new Exception("Falha ao gravar '$fileName' no disco do servidor.");
            }
            break;

        // Tamanho total de uma pasta, calculado só quando pedido (pode demorar em pastas grandes)
        case 'folder_size':
            $abs = get_absolute_path($_POST['path'] ?? '');
            if (!is_dir($abs)) throw new Exception("Pasta não encontrada.");
            $bytes = 0; $files = 0; $dirs = 0; $partial = false;
            $deadline = microtime(true) + 15;
            $stack = [$abs];
            while ($stack) {
                if (microtime(true) > $deadline) { $partial = true; break; }
                $dir = array_pop($stack);
                $h = @opendir($dir);
                if (!$h) { $partial = true; continue; }
                while (($name = readdir($h)) !== false) {
                    if ($name === '.' || $name === '..') continue;
                    $full = $dir . '/' . $name;
                    if (is_link($full)) continue; // não segue atalhos (evita contar duas vezes ou sair da pasta)
                    if (is_dir($full)) { $dirs++; $stack[] = $full; }
                    else { $files++; $bytes += (int)@filesize($full); }
                }
                closedir($h);
            }
            echo json_encode([
                'success' => true, 'bytes' => $bytes, 'size_formatted' => format_size($bytes),
                'files' => $files, 'dirs' => $dirs, 'partial' => $partial
            ]);
            break;

        // Permissões (chmod). Com "recursive", pastas internas recebem "mode" e arquivos "files_mode".
        case 'chmod':
            $abs = get_item_path($_POST['path'] ?? '');
            if (!file_exists($abs)) throw new Exception("Item não encontrado.");
            $parseMode = function ($v) {
                $v = trim((string)$v);
                if (!preg_match('/^0?[0-7]{3}$/', $v)) throw new Exception("Permissão inválida: use 3 dígitos de 0 a 7 (ex.: 755).");
                return octdec($v);
            };
            $mode = $parseMode($_POST['mode'] ?? '');
            $recursive = ($_POST['recursive'] ?? '') === '1' && is_dir($abs) && !is_link($abs);
            $filesMode = $recursive ? $parseMode($_POST['files_mode'] ?? '') : $mode;
            $changed = 0; $failed = 0;
            if (@chmod($abs, $mode)) $changed++; else $failed++;
            if ($recursive) {
                $it = new RecursiveIteratorIterator(
                    new RecursiveDirectoryIterator($abs, FilesystemIterator::SKIP_DOTS),
                    RecursiveIteratorIterator::SELF_FIRST
                );
                foreach ($it as $f) {
                    if ($f->isLink()) continue;
                    if (@chmod($f->getPathname(), $f->isDir() ? $mode : $filesMode)) $changed++; else $failed++;
                }
            }
            clearstatcache();
            $msg = "Permissões aplicadas em $changed item(ns)." . ($failed ? " $failed falharam (sem permissão de dono)." : '');
            echo json_encode(['success' => $changed > 0, 'message' => $msg, 'error' => $changed ? null : "Não foi possível alterar as permissões (o servidor precisa ser o dono do arquivo).", 'perms' => get_file_permissions($abs)]);
            break;

        case 'rename':
            $path = $_POST['path'] ?? '';
            $newName = trim($_POST['new_name'] ?? '');
            if (empty($path) || empty($newName)) throw new Exception("Dados insuficientes para renomear.");
            
            $newName = valid_item_name($newName);
            $absOld = get_item_path($path);
            if (!file_exists($absOld)) throw new Exception("Item de origem não existe.");
            
            $parent = dirname($absOld);
            $absNew = $parent . '/' . $newName;
            
            if (file_exists($absNew)) throw new Exception("Já existe outro arquivo ou pasta com o nome '$newName'.");
            
            if (@rename($absOld, $absNew)) {
                echo json_encode(['success' => true, 'message' => "Renomeado para '$newName'!", 'new_path' => get_relative_path($absNew)]);
            } else {
                throw new Exception("Erro ao tentar renomear o item.");
            }
            break;

        case 'delete':
            $items = $_POST['items'] ?? [];
            if (is_string($items)) $items = json_decode($items, true) ?: [$items];
            
            if (empty($items)) throw new Exception("Nenhum item selecionado para excluir.");
            
            // Vai para a Lixeira (data/trash); excluir de vez só pela tela da Lixeira.
            $trashed = [];
            $failed = [];
            foreach ($items as $relPath) {
                try {
                    $abs = get_item_path($relPath);
                } catch (Exception $e) {
                    $failed[] = $relPath;
                    continue;
                }
                if (!file_exists($abs) && !is_link($abs)) continue;
                $id = trash_item($abs);
                if ($id) $trashed[] = $id; else $failed[] = basename($abs);
            }
            if (!$trashed && $failed) {
                throw new Exception("Não foi possível excluir: " . implode(', ', $failed));
            }
            $msg = count($trashed) . " item(ns) movido(s) para a Lixeira.";
            if ($failed) $msg .= " Falharam: " . implode(', ', $failed) . ".";
            echo json_encode(['success' => true, 'message' => $msg, 'trash_ids' => $trashed, 'failed' => $failed]);
            break;

        case 'copy':
        case 'move':
            $items = $_POST['items'] ?? [];
            $destFolder = $_POST['destination'] ?? '';
            if (is_string($items)) $items = json_decode($items, true) ?: [$items];
            
            $absDest = get_absolute_path($destFolder);
            if (!is_dir($absDest)) throw new Exception("A pasta de destino não foi encontrada.");
            
            $processed = 0;
            $failed = [];
            foreach ($items as $rel) {
                try {
                    $absSrc = get_item_path($rel);
                } catch (Exception $e) {
                    $failed[] = $rel;
                    continue;
                }
                if (!file_exists($absSrc)) continue;
                
                $itemName = basename($absSrc);
                // Uma pasta não pode ir para dentro dela mesma (a cópia nunca terminaria)
                if (is_dir($absSrc) && strpos(rtrim($absDest, '/') . '/', rtrim($absSrc, '/') . '/') === 0) {
                    $failed[] = "$itemName (destino fica dentro da própria pasta)";
                    continue;
                }
                $targetPath = $absDest . '/' . $itemName;
                if ($action === 'move' && $absSrc === $targetPath) continue; // já está aí
                
                // Se já existir no destino, cria "nome (cópia).ext", "nome (cópia 2).ext"...
                if (file_exists($targetPath)) {
                    $targetPath = unique_target($absDest, $itemName);
                }
                
                $ok = false;
                if ($action === 'move') {
                    $ok = @rename($absSrc, $targetPath);
                } elseif (is_dir($absSrc)) {
                    $ok = copy_dir($absSrc, $targetPath);
                } else {
                    $ok = @copy($absSrc, $targetPath);
                }
                if ($ok) $processed++; else $failed[] = $itemName;
            }
            
            if ($processed === 0 && $failed) {
                throw new Exception("Nada foi " . ($action === 'move' ? 'movido' : 'copiado') . ": " . implode(', ', $failed));
            }
            $lbl = $action === 'move' ? 'movido(s)' : 'copiado(s)';
            $msg = "$processed item(ns) $lbl com sucesso!";
            if ($failed) $msg .= " Falharam: " . implode(', ', $failed) . ".";
            echo json_encode(['success' => true, 'message' => $msg, 'failed' => $failed]);
            break;

        case 'compress':
            // Selected items → one .zip in the current folder.
            if (!class_exists('ZipArchive')) throw new Exception("A extensão ZipArchive do PHP não está ativada.");
            $items = $_POST['items'] ?? [];
            if (is_string($items)) $items = json_decode($items, true) ?: [$items];
            $folderRel = (string)($_POST['folder'] ?? '');
            $absFolder = get_absolute_path($folderRel);
            if (!is_dir($absFolder)) throw new Exception("Pasta não encontrada.");
            $zipName = trim((string)($_POST['name'] ?? ''));
            if ($zipName === '') $zipName = 'arquivos.zip';
            if (strtolower(substr($zipName, -4)) !== '.zip') $zipName .= '.zip';
            if (!valid_item_name($zipName)) throw new Exception("Nome de arquivo inválido.");
            $target = $absFolder . '/' . $zipName;
            if (file_exists($target)) $target = unique_target($absFolder, $zipName);

            $zip = new ZipArchive();
            if ($zip->open($target, ZipArchive::CREATE | ZipArchive::EXCL) !== true) throw new Exception("Não foi possível criar o .zip.");
            $added = 0;
            $addTree = function ($abs, $inZip) use (&$addTree, $zip, $target, &$added) {
                if (is_link($abs)) return;
                if (is_dir($abs)) {
                    $zip->addEmptyDir($inZip);
                    foreach (array_diff(@scandir($abs) ?: [], ['.', '..']) as $f) $addTree("$abs/$f", "$inZip/$f");
                } elseif (realpath($abs) !== realpath($target)) {
                    $zip->addFile($abs, $inZip);
                    $added++;
                }
            };
            foreach ($items as $rel) {
                $abs = get_item_path($rel);
                if (file_exists($abs)) $addTree($abs, basename($abs));
            }
            $zip->close();
            if (!file_exists($target)) throw new Exception("Nada para compactar.");
            echo json_encode(['success' => true, 'message' => "$added arquivo(s) compactado(s) em " . basename($target) . ".", 'path' => get_relative_path($target)]);
            break;

        case 'extract':
            // A .zip → a new folder next to it (never over existing files).
            if (!class_exists('ZipArchive')) throw new Exception("A extensão ZipArchive do PHP não está ativada.");
            $absZip = get_item_path((string)($_POST['path'] ?? ''));
            if (!is_file($absZip) || strtolower(pathinfo($absZip, PATHINFO_EXTENSION)) !== 'zip') throw new Exception("Escolha um arquivo .zip.");
            $zip = new ZipArchive();
            if ($zip->open($absZip) !== true) throw new Exception("Não foi possível abrir o .zip (arquivo corrompido?).");
            $parent = dirname($absZip);
            $folderName = pathinfo($absZip, PATHINFO_FILENAME);
            $dest = $parent . '/' . $folderName;
            for ($n = 2; file_exists($dest); $n++) $dest = $parent . '/' . $folderName . " ($n)";

            // Check every entry first: no absolute paths, no "..", sane size.
            $total = 0;
            $entries = [];
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $st = $zip->statIndex($i);
                $name = str_replace('\\', '/', $st['name']);
                $parts = array_filter(explode('/', $name), 'strlen');
                foreach ($parts as $p) {
                    if ($p === '..' || $p === '.' || trim($p, ". ") === '') { $zip->close(); throw new Exception("O .zip tem caminhos inválidos e não foi extraído."); }
                }
                if ($name === '' || $name[0] === '/' || preg_match('/^[A-Za-z]:/', $name)) { $zip->close(); throw new Exception("O .zip tem caminhos absolutos e não foi extraído."); }
                $total += $st['size'];
                $entries[] = [$i, implode('/', $parts), substr($name, -1) === '/'];
            }
            if ($total > 2 * 1024 * 1024 * 1024) { $zip->close(); throw new Exception("O conteúdo descompactado passa de 2 GB."); }
            if (!@mkdir($dest, 0755, true)) { $zip->close(); throw new Exception("Não foi possível criar a pasta de destino."); }
            $count = 0;
            foreach ($entries as [$i, $rel, $isDir]) {
                $out = $dest . '/' . $rel;
                if ($isDir) { @mkdir($out, 0755, true); continue; }
                @mkdir(dirname($out), 0755, true);
                $in = $zip->getStream($zip->getNameIndex($i));
                if (!$in) continue;
                $fh = @fopen($out, 'wb');
                if ($fh) { stream_copy_to_stream($in, $fh); fclose($fh); $count++; }
                fclose($in);
            }
            $zip->close();
            echo json_encode(['success' => true, 'message' => "$count arquivo(s) extraído(s) em " . basename($dest) . ".", 'path' => get_relative_path($dest)]);
            break;

        default:
            throw new Exception("Ação '$action' não reconhecida em files.php");
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

// Funções utilitárias locais de decodificação e exclusão/cópia recursiva
