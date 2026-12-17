<?php
// api/terminal.php - Execução de comandos do Terminal Web
require_once __DIR__ . '/base.php';

if (!kwx_terminal_allowed()) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => kwx_terminal_mode() === 'local'
        ? 'O terminal só está liberado no próprio servidor.'
        : 'O terminal está desligado.']);
    exit;
}

/** Roda o comando com limite de tempo; a saída vai para um arquivo temporário (no Windows ler o pipe trava). */
function run_with_timeout($cmd, $timeout, &$timedOut) {
    $timedOut = false;
    $outFile = tempnam(sys_get_temp_dir(), 'kwterm');
    $null = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN' ? 'NUL' : '/dev/null';
    $proc = @proc_open($cmd, [0 => ['file', $null, 'r'], 1 => ['file', $outFile, 'w'], 2 => ['redirect', 1]], $pipes);
    if (!is_resource($proc)) {
        @unlink($outFile);
        return @shell_exec($cmd) ?? '';
    }
    $start = microtime(true);
    while (true) {
        $status = proc_get_status($proc);
        if (!$status['running']) break;
        if (microtime(true) - $start > $timeout) {
            $timedOut = true;
            if ($null === 'NUL') {
                @exec('taskkill /F /T /PID ' . (int)$status['pid'] . ' 2>NUL');
            } else {
                @proc_terminate($proc, 9);
            }
            break;
        }
        usleep(50000);
    }
    @proc_close($proc);
    $out = (string)@file_get_contents($outFile);
    @unlink($outFile);
    return $out;
}


try {
    switch ($action) {
        case 'terminal_cmd':
            ob_start();
            $cmd = $_POST['cmd'] ?? '';
            $terminal_id = $_POST['terminal_id'] ?? 'explorer';
            
            if (!isset($_SESSION['terminal_cwd']) || !is_array($_SESSION['terminal_cwd'])) {
                $_SESSION['terminal_cwd'] = [];
            }
            
            $reset_cwd = isset($_POST['reset']) && $_POST['reset'] === 'true';
            $initial_path = $_POST['initial_path'] ?? '';
            
            if (!isset($_SESSION['terminal_cwd'][$terminal_id]) || $reset_cwd) {
                // If an initial path was requested from the UI, validate and use it
                if (!empty($initial_path) && $initial_path !== '/') {
                    try {
                        $target_path = get_absolute_path($initial_path);
                    } catch (KwxPathException $e) {
                        $target_path = '';
                    }
                    if ($target_path !== '' && is_dir($target_path)) {
                        $_SESSION['terminal_cwd'][$terminal_id] = realpath($target_path);
                    } else {
                        $_SESSION['terminal_cwd'][$terminal_id] = WORKSPACE_ROOT;
                    }
                } else {
                    $_SESSION['terminal_cwd'][$terminal_id] = WORKSPACE_ROOT;
                }
            }
            
            if ($cmd === '') {
                ob_end_clean();
                $autocomplete_list = [];
                if (is_dir($_SESSION['terminal_cwd'][$terminal_id])) {
                    $items = @scandir($_SESSION['terminal_cwd'][$terminal_id]);
                    if ($items !== false) {
                        foreach ($items as $item) {
                            if ($item === '.' || $item === '..') continue;
                            $isDir = @is_dir($_SESSION['terminal_cwd'][$terminal_id] . DIRECTORY_SEPARATOR . $item);
                            $autocomplete_list[] = $item . ($isDir ? '/' : '');
                        }
                    }
                }
                echo json_encode(['success' => true, 'output' => '', 'cwd' => $_SESSION['terminal_cwd'][$terminal_id], 'autocomplete_list' => $autocomplete_list]);
                break;
            }
            
            $current_cwd = $_SESSION['terminal_cwd'][$terminal_id];
            $delimiter = "---KODEWEB_PWD_DELIMITER---";
            
            // Build the execution command that outputs the new directory at the end
            $is_win = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN';
            if ($is_win) {
                // Windows cmd.exe chaining
                $full_cmd = "cd /d " . escapeshellarg($current_cwd) . " & " . $cmd . " & echo " . $delimiter . " & cd";
            } else {
                // Unix sh chaining
                $full_cmd = "cd " . escapeshellarg($current_cwd) . " && eval " . escapeshellarg($cmd) . " 2>&1; echo " . escapeshellarg($delimiter) . "; pwd";
            }
            
            // A sessão travaria as outras requisições enquanto o comando roda
            session_write_close();
            $timeout = 120;
            $output = run_with_timeout($full_cmd, $timeout, $timedOut);
            if (session_status() === PHP_SESSION_NONE) {
                @session_start();
            }
            if ($timedOut) {
                $output .= "\n[KodeWeb] Comando interrompido depois de {$timeout}s.";
            }
            $clean_output = $output;
            $new_cwd = $current_cwd;
            
            if (strpos($output, $delimiter) !== false) {
                $parts = explode($delimiter, $output);
                $clean_output = rtrim($parts[0]);
                $new_cwd = trim($parts[1]);
                
                if (is_dir($new_cwd)) {
                    $_SESSION['terminal_cwd'][$terminal_id] = $new_cwd;
                } else {
                    $new_cwd = $current_cwd;
                }
            }
            
            // Convert potentially non-UTF-8 output from Windows CMD to UTF-8
            if (!mb_check_encoding($clean_output, 'UTF-8')) {
                // Programas de console do Windows escrevem na página OEM (CP850 em pt-BR)
                $clean_output = mb_convert_encoding($clean_output, 'UTF-8', $is_win ? 'CP850' : 'ISO-8859-1');
            }
            
            // Generate autocomplete list
            $autocomplete_list = [];
            if (is_dir($_SESSION['terminal_cwd'][$terminal_id])) {
                $items = @scandir($_SESSION['terminal_cwd'][$terminal_id]);
                if ($items !== false) {
                    foreach ($items as $item) {
                        if ($item === '.' || $item === '..') continue;
                        $isDir = @is_dir($_SESSION['terminal_cwd'][$terminal_id] . DIRECTORY_SEPARATOR . $item);
                        $autocomplete_list[] = $item . ($isDir ? '/' : '');
                    }
                }
            }
            
            ob_end_clean();
            echo json_encode([
                'success' => true,
                'output' => $clean_output,
                'cwd' => $_SESSION['terminal_cwd'][$terminal_id],
                'autocomplete_list' => $autocomplete_list
            ], JSON_INVALID_UTF8_SUBSTITUTE);
            break;

        default:
            throw new Exception("Ação desconhecida ou não suportada neste módulo: $action");
    }
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
