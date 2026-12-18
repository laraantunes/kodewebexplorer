<?php
// api/options.php - Gerenciamento do Workspace, Senhas e Auto-Atualização via GitHub
require_once __DIR__ . '/base.php';
require_once __DIR__ . '/workspaces_lib.php';
require_once dirname(__DIR__) . '/shares_lib.php';
require_once __DIR__ . '/files_helpers.php';
require_once __DIR__ . '/trash_lib.php';
require_once dirname(__DIR__) . '/server_lib.php';

try {
    switch ($action) {
        case 'get_settings':
            $current_workspace = WORKSPACE_ROOT;
            $is_local_checked = false;
            if (file_exists(kwx_env_file())) {
                $envData = @parse_ini_file(kwx_env_file());
                if (isset($envData['LOCAL_ENV']) && $envData['LOCAL_ENV'] == '1') {
                    $is_local_checked = true;
                }
            }
            echo json_encode([
                'success' => true,
                'workspace_path' => $current_workspace,
                'is_local' => $is_local_checked,
                'version' => $app_version,
                'server' => kwx_server_info()
            ]);
            break;

        // KodeWeb Explorer Server: confere se há versão nova do Server inteiro (Explorer, PHP e configuração)
        case 'server_check':
            $info = kwx_server_info();
            if (!$info) throw new Exception('Este Explorer não está rodando no KodeWeb Explorer Server.');
            $latest = kwx_server_latest_version('KodeWebExplorer-Updater/' . $app_version);
            echo json_encode([
                'success' => true,
                'current' => $info['version'],
                'latest' => $latest,
                'newer' => $info['version'] === '' || version_compare($latest, $info['version'], '>'),
                'can_update' => $info['can_update']
            ]);
            break;

        // Inicia a atualização; o Explorer sai do ar enquanto o instalador roda e a página acompanha pelo get_settings
        case 'server_update':
            if (!kwx_server_info()) throw new Exception('Este Explorer não está rodando no KodeWeb Explorer Server.');
            $startedAt = gmdate('Y-m-d\TH:i:s\Z');
            kwx_server_start_update();
            echo json_encode(['success' => true, 'started_at' => $startedAt]);
            break;

        // Pastas favoritas, guardadas por workspace em data/favorites.json
        case 'favorites':
            $favFile = kwx_data_dir() . '/favorites.json';
            $all = is_file($favFile) ? (json_decode((string)@file_get_contents($favFile), true) ?: []) : [];
            $key = str_replace('\\', '/', WORKSPACE_ROOT);

            // Normaliza entradas (aceita formato legado string ou objeto {path, alias})
            $list = [];
            $seen = [];
            foreach ((array)($all[$key] ?? []) as $entry) {
                if (is_string($entry)) {
                    $p = trim(str_replace('\\', '/', $entry), '/');
                    $alias = '';
                } elseif (is_array($entry) && isset($entry['path']) && is_string($entry['path'])) {
                    $p = trim(str_replace('\\', '/', $entry['path']), '/');
                    $alias = trim(str_replace(["\r", "\n"], ' ', (string)($entry['alias'] ?? '')));
                } else {
                    continue;
                }
                if (isset($seen[$p])) continue;
                $seen[$p] = true;
                $list[] = ['path' => $p, 'alias' => $alias];
            }

            $op = $_POST['op'] ?? 'list';
            $changed = false;

            if ($op === 'add') {
                $path = trim(str_replace('\\', '/', (string)($_POST['path'] ?? '')), '/');
                $alias = trim(str_replace(["\r", "\n"], ' ', (string)($_POST['alias'] ?? '')));
                if (function_exists('mb_substr')) $alias = mb_substr($alias, 0, 80);
                else $alias = substr($alias, 0, 80);

                if (!is_dir(get_absolute_path($path))) throw new Exception("Pasta não encontrada.");
                if (!isset($seen[$path])) {
                    $list[] = ['path' => $path, 'alias' => $alias];
                    $changed = true;
                }
            } elseif ($op === 'remove') {
                $path = trim(str_replace('\\', '/', (string)($_POST['path'] ?? '')), '/');
                $list = array_values(array_filter($list, fn($item) => $item['path'] !== $path));
                $changed = true;
            } elseif ($op === 'rename') {
                $path = trim(str_replace('\\', '/', (string)($_POST['path'] ?? '')), '/');
                $alias = trim(str_replace(["\r", "\n"], ' ', (string)($_POST['alias'] ?? '')));
                if (function_exists('mb_substr')) $alias = mb_substr($alias, 0, 80);
                else $alias = substr($alias, 0, 80);

                $found = false;
                foreach ($list as &$item) {
                    if ($item['path'] === $path) {
                        $item['alias'] = $alias;
                        $found = true;
                        break;
                    }
                }
                unset($item);
                if (!$found) throw new Exception("Pasta favorita não encontrada.");
                $changed = true;
            } elseif ($op === 'reorder') {
                $rawOrder = $_POST['order'] ?? '';
                $order = is_array($rawOrder) ? $rawOrder : json_decode((string)$rawOrder, true);
                if (!is_array($order)) throw new Exception("Ordem inválida.");

                $byPath = [];
                foreach ($list as $item) {
                    $byPath[$item['path']] = $item;
                }
                $newList = [];
                $used = [];
                foreach ($order as $rawPath) {
                    if (!is_string($rawPath)) continue;
                    $p = trim(str_replace('\\', '/', $rawPath), '/');
                    if (isset($byPath[$p]) && !isset($used[$p])) {
                        $newList[] = $byPath[$p];
                        $used[$p] = true;
                    }
                }
                foreach ($list as $item) {
                    if (!isset($used[$item['path']])) {
                        $newList[] = $item;
                    }
                }
                $list = $newList;
                $changed = true;
            } elseif ($op !== 'list') {
                throw new Exception("Operação inválida.");
            }

            if ($changed) {
                $all[$key] = array_map(function ($item) {
                    return $item['alias'] !== ''
                        ? ['path' => $item['path'], 'alias' => $item['alias']]
                        : ['path' => $item['path']];
                }, $list);
                if (@file_put_contents($favFile, json_encode($all, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX) === false) {
                    throw new Exception("Falha ao salvar as favoritas.");
                }
            }

            $out = [];
            foreach ($list as $item) {
                $p = $item['path'];
                $defaultName = $p === '' ? basename(WORKSPACE_ROOT) : basename($p);
                $alias = $item['alias'];
                try { $exists = is_dir(get_absolute_path($p)); } catch (Exception $e) { $exists = false; }
                $out[] = [
                    'path' => $p,
                    'name' => $defaultName,
                    'alias' => $alias,
                    'label' => $alias !== '' ? $alias : $defaultName,
                    'exists' => $exists
                ];
            }
            echo json_encode(['success' => true, 'favorites' => $out]);
            break;

        case 'save_settings':
            // Only LOCAL_ENV and TERMINAL_MODE here: the root folder is chosen in the Workspaces list (action "workspaces").
            $is_local = isset($_POST['is_local']) && $_POST['is_local'] == '1' ? '1' : '0';
            kwx_env_set_key(kwx_env_file(), 'LOCAL_ENV', $is_local);
            if (isset($_POST['terminal_mode']) && !kwx_terminal_locked()) {
                if (!in_array($_POST['terminal_mode'], ['on', 'local', 'off'], true)) {
                    throw new Exception("Opção de terminal inválida.");
                }
                kwx_env_set_key(kwx_env_file(), 'TERMINAL_MODE', $_POST['terminal_mode']);
            }
            echo json_encode(['success' => true, 'message' => "Ambiente atualizado."]);
            break;

        case 'workspaces':
            $op = $_POST['op'] ?? 'list';
            $result = ['success' => true];
            if ($op === 'add') {
                $result['path'] = kwx_ws_add($_POST['name'] ?? '', $_POST['path'] ?? '');
            } elseif ($op === 'remove') {
                kwx_ws_remove($_POST['path'] ?? '', WORKSPACE_ROOT);
            } elseif ($op === 'rename') {
                kwx_ws_rename($_POST['path'] ?? '', $_POST['name'] ?? '');
            } elseif ($op === 'use') {
                $value = kwx_ws_use($_POST['path'] ?? '');
                // Links and Lixeira items from before keep pointing at the workspace they came from
                shares_stamp_root(WORKSPACE_ROOT);
                trash_stamp_root(WORKSPACE_ROOT);
                kwx_env_set_key(kwx_env_file(), 'WORKSPACE_PATH', $value);
                unset($_SESSION['terminal_cwd']);
                $result['reload'] = true;
            } elseif ($op !== 'list') {
                throw new Exception("Operação inválida.");
            }
            $result['workspaces'] = kwx_ws_list(WORKSPACE_ROOT);
            echo json_encode($result);
            break;

        case 'update_credentials':
            $username = trim($_POST['username'] ?? '');
            $new_password = $_POST['new_password'] ?? '';
            if (empty($username) || empty($new_password)) {
                throw new Exception("Usuário e nova senha são obrigatórios.");
            }
            
            $hash = password_hash($new_password, PASSWORD_DEFAULT);
            $auth_data = json_encode(['username' => $username, 'password' => $hash]);
            $encrypted = KodeWebEncryption::encrypt($auth_data);
            
            $auth_file = kwx_data_dir() . '/auth.enc';
            if (@file_put_contents($auth_file, $encrypted) !== false) {
                session_regenerate_id(true);
                $_SESSION['username'] = $username;
                echo json_encode(['success' => true, 'message' => "Credenciais e senha criptografada atualizadas com sucesso!"]);
            } else {
                throw new Exception("Falha ao gravar arquivo de autenticação protejido.");
            }
            break;

        case 'update_app':
            // No Server, o .zip deixaria o Explorer fora de sincronia com o resto do pacote: vale o server_update
            if (kwx_server_root() !== '') {
                throw new Exception('No KodeWeb Explorer Server, a atualização é feita pelo Server inteiro.');
            }
            // Mecanismo inovador de Auto-Atualização via GitHub
            if (!function_exists('curl_init')) {
                throw new Exception("A biblioteca cURL do PHP é necessária para buscar atualizações do GitHub.");
            }
            
            $repoUrl = 'https://api.github.com/repos/laraantunes/kodewebexplorer/releases/latest';
            $ch = curl_init($repoUrl);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_USERAGENT, 'KodeWebExplorer-Updater/' . $app_version);
            curl_setopt($ch, CURLOPT_TIMEOUT, 15);
            $apiResponse = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            
            if (!$apiResponse || $httpCode !== 200) {
                // Tenta fallback com mensagem descritiva caso não hajam releases publicadas ainda no GitHub
                throw new Exception("Não foram encontradas novas releases em github.com/laraantunes/kodewebexplorer (HTTP: $httpCode). Certifique-se de publicar um release oficial .zip no GitHub!");
            }
            
            $releaseData = json_decode($apiResponse, true);
            $assets = $releaseData['assets'] ?? [];
            
            $zipUrl = '';
            foreach ($assets as $asset) {
                if (strpos(strtolower($asset['name']), '.zip') !== false) {
                    $zipUrl = $asset['browser_download_url'];
                    break;
                }
            }
            
            if (empty($zipUrl)) {
                // O zipball do GitHub tem uma pasta raiz extra e não serve para extrair por cima do app
                throw new Exception("Esta release não tem o .zip do app anexado; nada foi alterado.");
            }
            
            $tempZip = kwx_data_dir() . '/update-temp.zip';
            
            $ch = curl_init($zipUrl);
            $fp = fopen($tempZip, 'w+');
            curl_setopt($ch, CURLOPT_FILE, $fp);
            curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
            curl_setopt($ch, CURLOPT_USERAGENT, 'KodeWebExplorer-Updater');
            curl_setopt($ch, CURLOPT_TIMEOUT, 60);
            curl_exec($ch);
            $curlError = curl_error($ch);
            curl_close($ch);
            fclose($fp);
            
            if ($curlError || filesize($tempZip) < 500) {
                if (file_exists($tempZip)) @unlink($tempZip);
                throw new Exception("Falha de download da release no servidor: $curlError");
            }
            
            $zip = new ZipArchive;
            if ($zip->open($tempZip) !== TRUE) {
                @unlink($tempZip);
                throw new Exception("Erro ao abrir o .zip da atualização; nada foi alterado.");
            }

            // O .zip precisa ter o app na raiz; dados locais, .env e .key nunca são sobrescritos.
            $names = [];
            $hasConfig = false;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if ($name === 'config.php') $hasConfig = true;
                if (strpos($name, '..') !== false || $name[0] === '/' || strpos($name, ':') !== false
                    || preg_match('#^data/#', $name) || in_array($name, ['.env', '.key'], true)) {
                    continue;
                }
                $names[] = $name;
            }
            if (!$hasConfig) {
                $zip->close();
                @unlink($tempZip);
                throw new Exception("O .zip da release não tem o formato esperado; nada foi alterado.");
            }

            // Backup dos arquivos atuais, para desfazer à mão uma versão com problema
            $backupFile = kwx_data_dir() . '/backup-' . preg_replace('/[^A-Za-z0-9._-]/', '', $app_version ?? 'old') . '-' . date('Ymd-His') . '.zip';
            $backup = new ZipArchive;
            if ($backup->open($backupFile, ZipArchive::CREATE) === TRUE) {
                $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($rootDir, FilesystemIterator::SKIP_DOTS));
                foreach ($it as $f) {
                    $rel = str_replace('\\', '/', substr($f->getPathname(), strlen($rootDir) + 1));
                    if (preg_match('#^(data|vendor|\.git)/#', $rel) || in_array($rel, ['.env', '.key'], true)) continue;
                    $backup->addFile($f->getPathname(), $rel);
                }
                $backup->close();
            }

            $ok = $zip->extractTo($rootDir, $names);
            $zip->close();
            @unlink($tempZip);
            if (!$ok) {
                throw new Exception("Falha ao extrair a atualização. Há um backup em data/.");
            }
            echo json_encode([
                'success' => true,
                'message' => 'KodeWeb Explorer foi atualizado para a versão ' . ($releaseData['tag_name'] ?? 'mais recente') . '!',
                'new_version' => $releaseData['tag_name'] ?? ''
            ]);
            break;

        default:
            throw new Exception("Ação desconhecida em options.php");
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
