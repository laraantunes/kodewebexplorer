<!-- 4. MODAL DE OPÇÕES E SOBRE (COM AUTO-UPDATE GITHUB) -->
<div class="modal-overlay" id="modal-options">
    <div class="modal-window" style="max-width: 680px;">
        <div class="modal-header">
            <div class="modal-title">Opções</div>
            <button class="modal-close" onclick="closeModal('modal-options')">✕</button>
        </div>
        
        <div class="modal-tabs">
            <button class="modal-tab-btn active" id="tab-btn-workspace" onclick="switchOptionsTab('workspace')">Ambiente</button>
            <button class="modal-tab-btn" id="tab-btn-interface" onclick="switchOptionsTab('interface')">Interface</button>
            <button class="modal-tab-btn" id="tab-btn-security" onclick="switchOptionsTab('security')">Usuário</button>
            <button class="modal-tab-btn" id="tab-btn-about" onclick="switchOptionsTab('about')">Sobre</button>
        </div>

        <div class="modal-body">
            <!-- ABA 1: WORKSPACE E AMBIENTE -->
            <div id="tab-view-workspace">
                <section class="kwx-ws" aria-labelledby="kwx-ws-title">
                    <div class="kwx-ws-head">
                        <h3 id="kwx-ws-title" class="kwx-ws-title">Workspaces</h3>
                        <span class="kwx-ws-count" id="kwx-ws-count"></span>
                    </div>
                    <p class="kwx-ws-help">A pasta raiz que o Explorer mostra. Também é possível trocar pelo seletor acima da árvore de pastas. Links compartilhados e itens da Lixeira continuam valendo para a pasta de onde vieram.</p>
                    <div class="kwx-ws-list" id="kwx-ws-list" role="list">
                        <div class="kwx-ws-empty">Carregando…</div>
                    </div>

                    <form class="kwx-ws-add" onsubmit="kwxWsAdd(event)">
                        <div class="kwx-ws-add-title">Adicionar workspace</div>
                        <div class="kwx-ws-add-row">
                            <div class="kwx-ws-field kwx-ws-field-name">
                                <label for="kwx-ws-name">Nome (opcional)</label>
                                <input type="text" class="form-input" id="kwx-ws-name" maxlength="60" placeholder="Ex.: Fotos" autocomplete="off">
                            </div>
                            <div class="kwx-ws-field kwx-ws-field-path">
                                <label for="kwx-ws-path">Caminho da pasta no servidor</label>
                                <input type="text" class="form-input kwx-ws-mono" id="kwx-ws-path" placeholder="<?= htmlspecialchars(str_replace('\\', '/', dirname(dirname(dirname(dirname(__DIR__)))))) ?>/pasta" autocomplete="off" spellcheck="false">
                            </div>
                            <button type="submit" class="btn-action kwx-ws-add-btn">Adicionar</button>
                        </div>
                        <div class="kwx-ws-msg" id="kwx-ws-msg" role="status">O Explorer confere se a pasta existe e se pode ler antes de guardar. Remover só tira da lista: a pasta e os arquivos continuam no disco.</div>
                    </form>
                </section>

                <form onsubmit="saveWorkspaceSettings(event)" style="margin-top: 20px;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 14px;">
                        <input type="checkbox" id="opt-is-local" style="width: 16px; height: 16px; accent-color: var(--accent);">
                        <label for="opt-is-local" style="cursor: pointer; font-size: 13px;">Ambiente Local (Desenvolvimento e SSL permissivo)</label>
                    </div>

                    <?php $kwx_term_mode = kwx_terminal_mode(); ?>
                    <div style="margin-bottom: 14px;">
                        <label for="opt-terminal-mode" style="display: block; font-size: 13px; margin-bottom: 4px;">Terminal</label>
                        <select id="opt-terminal-mode" class="form-input" aria-describedby="opt-terminal-help" <?= kwx_terminal_locked() ? 'disabled' : '' ?> style="width: 100%; padding: 10px; background: var(--bg-input); color: var(--ink-1, #fff); border: 1px solid var(--border-color); border-radius: 6px;">
                            <option value="on" <?= $kwx_term_mode === 'on' ? 'selected' : '' ?>>Ligado em todos os acessos</option>
                            <option value="local" <?= $kwx_term_mode === 'local' ? 'selected' : '' ?>>Somente no próprio servidor (localhost)</option>
                            <option value="off" <?= $kwx_term_mode === 'off' ? 'selected' : '' ?>>Desligado</option>
                        </select>
                        <p id="opt-terminal-help" style="margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: var(--text-muted);"><?= kwx_terminal_locked()
                            ? 'Definido na configuração do servidor (KODEWEB_EXPLORER_TERMINAL).'
                            : 'O terminal executa comandos no servidor. Se o Explorer for acessado de fora, prefira "Somente no próprio servidor" ou "Desligado".' ?></p>
                    </div>

                    <button type="submit" class="btn-action" style="background: var(--accent); color: var(--on-accent, #fff); width: 100%; justify-content: center; padding: 10px;">Salvar Ambiente</button>
                </form>
            </div>

            <!-- INTERFACE -->
            <div id="tab-view-interface" style="display: none;">
                <label for="opt-interface-theme" style="display: block; font-size: 13px; margin-bottom: 4px;">Tema da Interface</label>
                <select id="opt-interface-theme" class="form-input" aria-describedby="opt-interface-help" onchange="KodeWebTheme.set(this.value)" style="width: 100%; padding: 10px; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border-color); border-radius: 6px;">
                    <option value="dark">Escuro (Padrão)</option>
                    <option value="light">Claro</option>
                    <option value="auto">Automático (acompanha o sistema)</option>
                </select>
                <p id="opt-interface-help" style="margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: var(--text-muted);">A mudança vale na hora e fica guardada neste navegador.</p>
            </div>

            <!-- ABA 2: SEGURANÇA E SENHAS -->
            <div id="tab-view-security" style="display: none;">
                <form onsubmit="updateAdminCredentials(event)">
                    <div style="margin-bottom: 12px;">
                        <label style="display: block; font-size: 13px; margin-bottom: 4px;">Usuário</label>
                        <input type="text" id="sec-username" class="form-input" value="<?= htmlspecialchars($current_username) ?>" required style="width: 100%; padding: 10px; background: var(--bg-input); color: var(--ink-1, #fff); border: 1px solid var(--border-color); border-radius: 6px;">
                    </div>
                    
                    <div style="margin-bottom: 20px;">
                        <label style="display: block; font-size: 13px; margin-bottom: 4px;">Nova Senha (deixe em branco para não alterar)</label>
                        <input type="password" id="sec-password" class="form-input" placeholder="Digite uma senha forte..." required style="width: 100%; padding: 10px; background: var(--bg-input); color: var(--ink-1, #fff); border: 1px solid var(--border-color); border-radius: 6px;">
                    </div>

                    <button type="submit" class="btn-action" style="background: var(--accent); color: var(--on-accent, #fff); font-weight: 700; width: 100%; justify-content: center; padding: 10px;">Salvar Usuário</button>
                </form>
            </div>

            <!-- ABA 3: SOBRE & AUTO-ATUALIZAÇÃO GITHUB -->
            <div id="tab-view-about" style="display: none; text-align: center; padding: 10px;">
                <img src="logo.svg" alt="KodeWeb Explorer Logo" style="width: 76px; height: 76px; margin-bottom: 12px; filter: drop-shadow(0 0 10px rgb(var(--accent-rgb, 189 0 255) / 0.4));">
                <h3 style="color: var(--ink-1, #fff); font-size: 20px; font-weight: 700;">KodeWeb Explorer</h3>
                <p style="color: var(--ink-1, #fff); font-weight: 600; font-size: 13px; margin: 4px 0 12px 0;">
                    <?= htmlspecialchars($app_version) ?> - 2026 <a href="https://laralabs.dev" target="_blank" style="color: var(--accent); text-decoration: none; font-weight: 600;">Laralabs</a>
                </p>
                <p id="about-server" style="display: none; color: var(--ink-1, #fff); font-size: 12px; margin: -6px 0 12px 0;"></p>
                <p id="about-server-status" style="display: none; color: var(--accent-danger); font-size: 12px; margin: -6px auto 14px; max-width: 420px; line-height: 1.4;"></p>
                <p style="font-size: 12px; margin-bottom: 24px;">
                    <a href="https://github.com/laraantunes/kodewebexplorer" target="_blank" style="color: var(--accent); text-decoration: none; font-weight: 600;">https://github.com/laraantunes/kodewebexplorer</a>
                </p>
                <p style="font-size: 12px; margin-bottom: 24px;">
                    <a href="https://kodeweb.app.br" target="_blank" style="color: var(--accent); text-decoration: none; font-weight: 600;">https://kodeweb.app.br</a>
                </p>
                
                <button class="btn-action" id="btn-github-update" onclick="checkGithubUpdate()" style="background: linear-gradient(135deg, #bd00ff, #8b00dd); color: #fff; font-weight: 600; width: 60%; justify-content: center; padding: 12px; box-shadow: 0 4px 15px rgb(var(--accent-rgb, 189 0 255) / 0.4);">
                    Buscar Atualizações
                </button>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-detail" onclick="closeModal('modal-options')">Fechar</button>
        </div>
    </div>
</div>
