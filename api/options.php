<?php
// api/options.php - Gerenciamento do Workspace, Senhas e Auto-Atualização via GitHub
require_once __DIR__ . '/base.php';

try {
    switch ($action) {
        case 'get_settings':
            $current_workspace = WORKSPACE_ROOT;
            $is_local_checked = false;
            if (file_exists($rootDir . '/.env')) {
                $envData = @parse_ini_file($rootDir . '/.env');
                if (isset($envData['LOCAL_ENV']) && $envData['LOCAL_ENV'] == '1') {
                    $is_local_checked = true;
                }
            }
            echo json_encode([
                'success' => true,
                'workspace_path' => $current_workspace,
                'is_local' => $is_local_checked,
                'version' => $app_version
            ]);
            break;

        // Pastas favoritas, guardadas por workspace em data/favorites.json
        case 'favorites':
            $favFile = $rootDir . '/data/favorites.json';
            $all = is_file($favFile) ? (json_decode((string)@file_get_contents($favFile), true) ?: []) : [];
            $key = str_replace('\\', '/', WORKSPACE_ROOT);
            $list = array_values(array_filter($all[$key] ?? [], 'is_string'));
            $op = $_POST['op'] ?? 'list';
            if ($op === 'add' || $op === 'remove') {
                $path = trim(str_replace('\\', '/', (string)($_POST['path'] ?? '')), '/');
                if ($op === 'add') {
                    if (!is_dir(get_absolute_path($path))) throw new Exception("Pasta não encontrada.");
                    if (!in_array($path, $list, true)) $list[] = $path;
                } else {
                    $list = array_values(array_filter($list, fn($p) => $p !== $path));
                }
                $all[$key] = $list;
                if (@file_put_contents($favFile, json_encode($all, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX) === false) {
                    throw new Exception("Falha ao salvar as favoritas.");
                }
            } elseif ($op !== 'list') {
                throw new Exception("Operação inválida.");
            }
            $out = [];
            foreach ($list as $p) {
                try { $exists = is_dir(get_absolute_path($p)); } catch (Exception $e) { $exists = false; }
                $out[] = ['path' => $p, 'name' => $p === '' ? basename(WORKSPACE_ROOT) : basename($p), 'exists' => $exists];
            }
            echo json_encode(['success' => true, 'favorites' => $out]);
            break;

        case 'save_settings':
            // Aspas e quebras de linha quebrariam o .env (ou injetariam outras chaves nele)
            $raw_path = str_replace('\\', '/', trim(str_replace(['"', "\r", "\n"], '', $_POST['workspace_path'] ?? '')));
            $new_path = $raw_path === '' ? '' : (rtrim($raw_path, '/') ?: '/');
            $is_local = isset($_POST['is_local']) && $_POST['is_local'] == '1' ? '1' : '0';
            
            if (empty($new_path)) throw new Exception("O caminho raiz da hospedagem não pode estar em branco.");
            if (!is_dir($new_path)) throw new Exception("A diretoria '$new_path' não existe no servidor.");
            
            $env_content = "LOCAL_ENV=" . $is_local . "\n";
            $env_content .= "WORKSPACE_PATH=\"" . $new_path . "\"\n";
            // Mantém as outras chaves do .env (ex.: IDE_URL)
            foreach (@file($rootDir . '/.env', FILE_IGNORE_NEW_LINES) ?: [] as $line) {
                if (!preg_match('/^\s*(LOCAL_ENV|WORKSPACE_PATH)\s*=/', $line) && trim($line) !== '') $env_content .= $line . "\n";
            }
            if (@file_put_contents($rootDir . '/.env', $env_content) !== false) {
                echo json_encode(['success' => true, 'message' => "Ambiente e Workspace atualizados com sucesso!"]);
            } else {
                throw new Exception("Falha ao salvar as configurações em .env.");
            }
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
            
            $auth_file = $rootDir . '/data/auth.enc';
            if (@file_put_contents($auth_file, $encrypted) !== false) {
                session_regenerate_id(true);
                $_SESSION['username'] = $username;
                echo json_encode(['success' => true, 'message' => "Credenciais e senha criptografada atualizadas com sucesso!"]);
            } else {
                throw new Exception("Falha ao gravar arquivo de autenticação protejido.");
            }
            break;

        case 'update_app':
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
            
            $tempZip = $rootDir . '/data/update-temp.zip';
            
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
            $backupFile = $rootDir . '/data/backup-' . preg_replace('/[^A-Za-z0-9._-]/', '', $app_version ?? 'old') . '-' . date('Ymd-His') . '.zip';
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
