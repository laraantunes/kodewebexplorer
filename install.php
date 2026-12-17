<?php
// install.php - Wizard de Instalação e Configuração do KodeWeb Explorer

require_once __DIR__ . '/session.php';
require_once __DIR__ . '/request_lib.php';
require_once __DIR__ . '/api/workspaces_lib.php';
$auth_file = kwx_data_dir() . '/auth.enc';
$is_installed = file_exists($auth_file);

// Depois de instalado esta página não roda mais: usuário e senha mudam em Opções (logado).
// Para recomeçar do zero, apague data/auth.enc no servidor.
if ($is_installed) {
    header('Location: login.php');
    exit;
}
$message = '';
$message_type = ''; // 'success' or 'error'

/**
 * Setup code, kept in the data folder: only who has access to the server's files can read it.
 * The file is .php and exits on the first line, so opening its address shows nothing.
 */
function kwx_setup_code() {
    $file = kwx_data_dir() . '/setup-code.php';
    if (is_file($file) && preg_match('/([A-Z2-9]{4}-[A-Z2-9]{4})/', (string)@file_get_contents($file), $m)) {
        return $m[1];
    }
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $code = '';
    for ($i = 0; $i < 8; $i++) $code .= ($i === 4 ? '-' : '') . $chars[random_int(0, 31)];
    $saved = @file_put_contents($file, "<?php exit; ?>\nCodigo de instalacao do KodeWeb Explorer: $code\n", LOCK_EX);
    return $saved === false ? null : $code;
}

// Fora do próprio servidor (rede local, túnel, hospedagem) a instalação pede o código: sem isso,
// quem abrisse esta página primeiro escolheria a senha.
$needs_code = !kwx_is_local_request();
$setup_code = $needs_code ? kwx_setup_code() : null;
if ($needs_code && $setup_code === null) {
    $message = 'Não foi possível gravar na pasta de dados. Verifique as permissões de gravação (chmod).';
    $message_type = 'error';
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_once 'encryption.php';
    
    $username = trim($_POST['username'] ?? '');
    $password = $_POST['password'] ?? '';
    $workspace = trim($_POST['workspace'] ?? '');
    $is_local = isset($_POST['is_local']) ? '1' : '0';
    $sent_code = preg_replace('/[^A-Z0-9]/', '', strtoupper((string)($_POST['setup_code'] ?? '')));

    if (!kwx_csrf_valid()) {
        $message = 'Esta página expirou. Preencha os dados de novo.';
        $message_type = 'error';
    } elseif ($needs_code && $setup_code === null) {
        // Message already set above
    } elseif ($needs_code && !kwx_attempt_allowed(kwx_attempts_key('setup|'))) {
        $message = 'Muitas tentativas. Aguarde 15 minutos e tente de novo.';
        $message_type = 'error';
    } elseif ($needs_code && !hash_equals(str_replace('-', '', $setup_code), $sent_code)) {
        $message = 'Código de instalação incorreto.';
        $message_type = 'error';
    } elseif (empty($username) || empty($password)) {
        $message = 'Usuário e senha são obrigatórios.';
        $message_type = 'error';
    } else {
        // Hash da senha com BCRYPT/ARGON2
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $auth_data = json_encode(['username' => $username, 'password' => $hash]);
        
        // Criptografar via AES-256-CBC
        $encrypted = KodeWebEncryption::encrypt($auth_data);
        if (@file_put_contents($auth_file, $encrypted) !== false) {
            // Salvar configurações em .env
            if (empty($workspace)) {
                // Por padrão explora a raiz do servidor web (ex: htdocs ou www)
                $workspace = dirname(__DIR__); 
            }
            try {
                kwx_env_set_key(kwx_env_file(), 'LOCAL_ENV', $is_local);
                kwx_env_set_key(kwx_env_file(), 'WORKSPACE_PATH', str_replace('\\', '/', $workspace));
            } catch (Exception $e) {
                // Sem o .env o Explorer usa a pasta padrão; é possível ajustar em Opções
            }
            @unlink(kwx_data_dir() . '/setup-code.php');
            kwx_attempts_clear(kwx_attempts_key('setup|'));
            
            // Auto-logar após instalação e redirecionar
            session_regenerate_id(true);
            $_SESSION['logged_in'] = true;
            $_SESSION['username'] = $username;
            header("Location: index.php");
            exit;
        } else {
            $message = 'Erro ao salvar o arquivo de autenticação. Verifique as permissões de gravação (chmod).';
            $message_type = 'error';
        }
    }
}

// Ler valor anterior de WORKSPACE_PATH do .env se existir
$current_workspace = dirname(__DIR__);
if (file_exists(kwx_env_file())) {
    $env = @parse_ini_file(kwx_env_file());
    if (!empty($env['WORKSPACE_PATH'])) {
        $current_workspace = $env['WORKSPACE_PATH'];
    }
}
?>
<!DOCTYPE html>
<html lang="pt-br">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>KodeWeb Explorer - Instalação</title>
    <link rel="icon" type="image/svg+xml" href="logo.svg">
    <link rel="stylesheet" href="style.css">
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <style>
        body {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            background-color: var(--bg-primary, #0b0114);
            padding: 15px;
            font-family: 'Outfit', sans-serif;
            color: var(--text-primary, #f0f0f0);
            margin: 0;
        }
        .install-card {
            background-color: var(--bg-secondary, #140523);
            border: 1px solid var(--border-color, rgba(255, 255, 255, 0.1));
            border-radius: 12px;
            padding: 35px 30px;
            width: 100%;
            max-width: 440px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
            text-align: center;
        }
        .install-card img {
            width: 72px;
            height: 72px;
            margin-bottom: 15px;
            filter: drop-shadow(0 0 10px rgba(189, 0, 255, 0.4));
        }
        .install-card h2 {
            margin-bottom: 8px;
            color: #ffffff;
            font-size: 22px;
            font-weight: 600;
        }
        .install-card p {
            font-size: 13px;
            color: var(--text-muted, #a0a0a0);
            margin-bottom: 25px;
            line-height: 1.5;
        }
        .form-group {
            text-align: left;
            margin-bottom: 18px;
        }
        .form-label {
            display: block;
            font-size: 13px;
            font-weight: 500;
            color: var(--text-primary, #f0f0f0);
            margin-bottom: 6px;
        }
        .form-input {
            width: 100%;
            padding: 11px 14px;
            border-radius: 6px;
            border: 1px solid rgba(255, 255, 255, 0.15);
            background-color: #1d0c2c;
            color: #ffffff;
            font-size: 14px;
            font-family: 'Outfit', sans-serif;
            outline: none;
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .form-input:focus {
            border-color: #bd00ff;
            box-shadow: 0 0 8px rgba(189, 0, 255, 0.3);
        }
        .alert-error {
            color: #ff0055;
            background-color: rgba(255, 0, 85, 0.12);
            border: 1px solid rgba(255, 0, 85, 0.25);
            padding: 12px;
            border-radius: 6px;
            font-size: 13px;
            margin-bottom: 20px;
        }
        .alert-warning {
            color: #ffc107;
            background-color: rgba(255, 193, 7, 0.12);
            border: 1px solid rgba(255, 193, 7, 0.25);
            padding: 12px;
            border-radius: 6px;
            font-size: 13px;
            margin-bottom: 20px;
            text-align: left;
            line-height: 1.4;
        }
        .btn-primary {
            background: linear-gradient(135deg, #bd00ff, #8b00dd);
            color: #ffffff;
            border: none;
            border-radius: 6px;
            padding: 12px;
            font-size: 15px;
            font-weight: 600;
            cursor: pointer;
            width: 100%;
            transition: transform 0.15s, box-shadow 0.2s;
            margin-top: 10px;
            box-shadow: 0 4px 15px rgba(189, 0, 255, 0.4);
        }
        .btn-primary:hover {
            box-shadow: 0 4px 20px rgba(189, 0, 255, 0.7);
            transform: translateY(-1px);
        }
        .checkbox-group {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-top: 15px;
        }
        .checkbox-group input[type="checkbox"] {
            width: 18px;
            height: 18px;
            accent-color: #bd00ff;
            cursor: pointer;
        }
        .checkbox-group label {
            cursor: pointer;
            font-size: 13px;
            color: var(--text-muted, #a0a0a0);
        }
        .field-hint {
            font-size: 11px;
            color: #00ff88;
            margin-top: 4px;
            display: block;
        }
    </style>
</head>
<body>

    <div class="install-card">
        <img src="logo.svg" alt="KodeWeb Explorer Logo">
        <h2>KodeWeb Explorer</h2>
        <p>Bem-vindo ao instalador oficial! Crie sua credencial de administrador e configure o escopo de navegação na hospedagem.</p>
        
        <?php if ($message && $message_type === 'error'): ?>
            <div class="alert-error"><?= htmlspecialchars($message) ?></div>
        <?php endif; ?>

        <?php if ($is_installed): ?>
            <div class="alert-warning">
                <strong>⚠️ Sistema Instalado:</strong> O KodeWeb Explorer já está instalado neste servidor. 
                Salvar novamente redefinirá o usuário, senha e diretório de exploração.
            </div>
        <?php endif; ?>

        <form method="POST" action="">
            <input type="hidden" name="_csrf" value="<?= htmlspecialchars(kwx_csrf_token()) ?>">
            <?php if ($needs_code): ?>
            <div class="form-group">
                <label class="form-label" for="setup_code">Código de instalação</label>
                <input type="text" class="form-input" id="setup_code" name="setup_code" placeholder="XXXX-XXXX" required autofocus autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="setup_code_hint">
                <span class="field-hint" id="setup_code_hint">Abra no servidor o arquivo <strong>setup-code.php</strong>, na pasta de dados do Explorer (por padrão, <strong>data</strong>), e copie o código. Pelo navegador do próprio servidor, em localhost, o código não é pedido.</span>
            </div>
            <?php endif; ?>
            <div class="form-group">
                <label class="form-label" for="username">Usuário Administrador</label>
                <input type="text" class="form-input" id="username" name="username" placeholder="ex: admin" value="<?= htmlspecialchars($_POST['username'] ?? '') ?>" required <?= !$needs_code ? 'autofocus' : '' ?>>
            </div>
            
            <div class="form-group">
                <label class="form-label" for="password">Senha de Acesso Criptografada</label>
                <input type="password" class="form-input" id="password" name="password" placeholder="Digite uma senha segura" required>
            </div>

            <div class="form-group">
                <label class="form-label" for="workspace">Pasta Raiz do Explorer (Hospedagem)</label>
                <input type="text" class="form-input" id="workspace" name="workspace" value="<?= htmlspecialchars($_POST['workspace'] ?? $current_workspace) ?>" required>
                <span class="field-hint">💡 Por padrão aponta para o servidor raiz para navegação livre entre todos os seus arquivos.</span>
            </div>
            
            <div class="form-group checkbox-group">
                <?php
                $is_local_checked = false;
                if (file_exists(kwx_env_file())) {
                    $env = @parse_ini_file(kwx_env_file());
                    if (isset($env['LOCAL_ENV']) && $env['LOCAL_ENV'] == '1') {
                        $is_local_checked = true;
                    }
                }
                ?>
                <input type="checkbox" id="is_local" name="is_local" value="1" <?= $is_local_checked ? 'checked' : '' ?>>
                <label for="is_local">Ambiente Local / Dev (Ocultar avisos SSL de produção)</label>
            </div>
            
            <button type="submit" class="btn-primary">
                <?= $is_installed ? 'Atualizar Credenciais' : 'Instalar e Iniciar Explorer' ?>
            </button>
            
            <?php if ($is_installed): ?>
                <div style="margin-top: 18px;">
                    <a href="login.php" style="color: var(--text-muted, #a0a0a0); font-size: 13px; text-decoration: none;">← Voltar para o Login</a>
                </div>
            <?php endif; ?>
        </form>
    </div>

</body>
</html>
