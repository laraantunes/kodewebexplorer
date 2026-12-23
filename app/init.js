// app/init.js - Resizer Fluido dos Painéis, Atalhos de Teclado, Modais e Auto-Update GitHub

let targetActionForDestination = '';

// --- INITIALIZADOR DO DE AMBIENTE E REDIMENSIONADORES ---
document.addEventListener('DOMContentLoaded', () => {
    initPanelResizers();
    initKeyboardShortcuts();

    // Restore View Mode
    const savedViewMode = localStorage.getItem('kw_explorer_view_mode');
    if (savedViewMode) {
        AppState.viewMode = savedViewMode;
        document.getElementById('btn-view-grid').classList.toggle('active', savedViewMode === 'grid');
        document.getElementById('btn-view-list').classList.toggle('active', savedViewMode === 'list');
    }

    // Restore Details Panel state
    if (!isPhoneLayout()) {
        const savedDetailsState = localStorage.getItem('kw_explorer_details_open');
        const pRight = document.getElementById('panel-right');
        const rRight = document.getElementById('resizer-right');
        const btnToggle = document.getElementById('btn-toggle-props');
        if (savedDetailsState === 'false') {
            if (pRight) pRight.style.display = 'none';
            if (rRight) rRight.style.display = 'none';
            if (btnToggle) btnToggle.classList.remove('active');
        } else if (savedDetailsState === 'true') {
            if (pRight) pRight.style.display = 'flex';
            if (rRight) rRight.style.display = 'block';
            if (btnToggle) btnToggle.classList.add('active');
        }
    }

    // Configurar Path Inicial (Via URL ou Restore Local)
    const urlParams = new URLSearchParams(window.location.search);
    const dirParam = urlParams.get('dir');
    if (dirParam) {
        AppState.currentPath = dirParam;
        
        // Limpar a URL para não exibir o parâmetro de entrada indefinidamente
        if (window.history && window.history.replaceState) {
            const cleanPath = window.location.pathname.replace(/\/index\.php$/i, '/');
            window.history.replaceState(null, '', cleanPath);
        }
    } else {
        const savedPath = localStorage.getItem('kw_explorer_path');
        if (savedPath !== null) {
            AppState.currentPath = savedPath;
        }
    }

    // Inicia a renderização principal
    renderBreadcrumb();
    loadTreeRoot();
    loadFavorites();
    loadCurrentFolder();
    showServerUpdateNotice();
});

// Resizer Vertical dos Painéis Esquerdo e Direito (Desktop)
function initPanelResizers() {
    const resizerLeft = document.getElementById('resizer-left');
    const resizerRight = document.getElementById('resizer-right');
    const panelLeft = document.getElementById('panel-left');
    const panelRight = document.getElementById('panel-right');

    if (resizerLeft && panelLeft) {
        let isResizingLeft = false;
        resizerLeft.addEventListener('mousedown', (e) => {
            isResizingLeft = true;
            resizerLeft.classList.add('resizing');
            document.body.style.cursor = 'col-resize';
            e.preventDefault();
        });
        document.addEventListener('mousemove', (e) => {
            if (!isResizingLeft) return;
            let newWidth = e.clientX;
            if (newWidth >= 180 && newWidth <= 480) {
                panelLeft.style.width = newWidth + 'px';
            }
        });
        document.addEventListener('mouseup', () => {
            if (isResizingLeft) {
                isResizingLeft = false;
                resizerLeft.classList.remove('resizing');
                document.body.style.cursor = 'default';
            }
        });
    }

    if (resizerRight && panelRight) {
        let isResizingRight = false;
        resizerRight.addEventListener('mousedown', (e) => {
            isResizingRight = true;
            resizerRight.classList.add('resizing');
            document.body.style.cursor = 'col-resize';
            e.preventDefault();
        });
        document.addEventListener('mousemove', (e) => {
            if (!isResizingRight) return;
            let newWidth = window.innerWidth - e.clientX;
            if (newWidth >= 220 && newWidth <= 450) {
                panelRight.style.width = newWidth + 'px';
            }
        });
        document.addEventListener('mouseup', () => {
            if (isResizingRight) {
                isResizingRight = false;
                resizerRight.classList.remove('resizing');
                document.body.style.cursor = 'default';
            }
        });
    }
}

// Atalhos Globais
function initKeyboardShortcuts() {
    // Fechar modais ao clicar no overlay
    document.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('modal-overlay')) {
            if (e.target.id === 'modal-viewer' && typeof closeViewerModal === 'function') {
                closeViewerModal();
            } else {
                e.target.classList.remove('active');
            }
        }
    });

    // Define qual painel está focado baseado no clique do usuário
    document.addEventListener('click', (e) => {
        if (e.target.closest('#panel-left')) {
            AppState.focusedPanel = 'tree';
        } else if (e.target.closest('#panel-center')) {
            AppState.focusedPanel = 'list';
        }
    });

    document.addEventListener('keydown', (e) => {
        // Shift+F11: Modo TV (tela cheia para TV, teclado e controle)
        if (e.key === 'F11' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            openTvMode();
            return;
        }

        // Atalho Ctrl+P ou Cmd+P para Ir para Caminho
        if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
            e.preventDefault();
            openGoToPathModal();
            return;
        }

        if (e.key === 'Escape') {
            const activeModal = document.querySelector('.modal-overlay.active');
            if (activeModal) {
                if (activeModal.id === 'modal-viewer' && typeof closeViewerModal === 'function') {
                    closeViewerModal();
                } else {
                    activeModal.classList.remove('active');
                }
                return;
            }
        }

        // Ignora se estiver dentro de um campo de texto ou input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
            return;
        }

        // Navegação por Teclado (Setas e Enter)
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) {
            // Não navega se alguma modal estiver aberta
            if (document.querySelector('.modal-overlay.active')) return;

            // Previne scroll da página e outros comportamentos nativos com as setas
            if (e.key !== 'Enter') e.preventDefault();

            // Lógica de navegação na ÁRVORE LATERAL (Tree)
            if (AppState.focusedPanel === 'tree') {
                const visibleTreeItems = Array.from(document.querySelectorAll('.tree-item')).filter(el => el.offsetParent !== null);
                if (visibleTreeItems.length === 0) return;
                
                let activeIdx = visibleTreeItems.findIndex(el => el.classList.contains('active'));
                
                if (e.key === 'Enter') {
                    if (activeIdx >= 0) {
                        const path = visibleTreeItems[activeIdx].getAttribute('data-item-path');
                        if (path !== null && path !== undefined) navigateTo(path);
                        else navigateTo('');
                        
                        // Move o foco para a lista de arquivos (painel central)
                        AppState.focusedPanel = 'list';
                        
                        // Seleciona automaticamente o primeiro item da lista se não houver seleção
                        setTimeout(() => {
                            const list = AppState.isSearching ? (AppState.searchResults || AppState.currentFiles) : AppState.currentFiles;
                            if (list && list.length > 0) {
                                AppState.selectedItems = [list[0].path];
                                if (typeof lastSelectedIndex !== 'undefined') lastSelectedIndex = 0;
                                renderCurrentFolder();
                                if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
                            }
                        }, 100); // Aguarda um instante para o navigateTo carregar os arquivos (se for rápido)
                    }
                    return;
                }
                
                let nextIdx = activeIdx;
                if (e.key === 'ArrowDown') nextIdx = activeIdx + 1;
                if (e.key === 'ArrowUp') nextIdx = activeIdx - 1;
                
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    if (activeIdx >= 0) {
                        const toggleBtn = visibleTreeItems[activeIdx].querySelector('.tree-toggle.has-child');
                        if (toggleBtn) {
                            const isExpanded = toggleBtn.classList.contains('expanded');
                            if (e.key === 'ArrowRight' && !isExpanded) toggleBtn.click();
                            else if (e.key === 'ArrowLeft' && isExpanded) toggleBtn.click();
                        }
                    }
                    return;
                }
                
                if (activeIdx === -1) nextIdx = 0;

                if (nextIdx >= 0 && nextIdx < visibleTreeItems.length && nextIdx !== activeIdx) {
                    const path = visibleTreeItems[nextIdx].getAttribute('data-item-path');
                    if (path !== null && path !== undefined) navigateTo(path);
                    else navigateTo('');
                    
                    setTimeout(() => visibleTreeItems[nextIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
                }
                return; // Fim da navegação da árvore
            }

            // Lógica de navegação na LISTA DE ARQUIVOS (List)
            const list = AppState.isSearching ? (AppState.searchResults || AppState.currentFiles) : AppState.currentFiles;
            if (!list || list.length === 0) return;

            let currentIndex = -1;
            if (AppState.selectedItems.length > 0) {
                const selPath = AppState.selectedItems[0];
                currentIndex = list.findIndex(f => f.path === selPath);
            }

            if (e.key === 'Enter') {
                if (currentIndex >= 0) {
                    e.preventDefault();
                    handleAction('open');
                }
                return;
            }

            // Previne scroll da página e outros comportamentos nativos com as setas
            e.preventDefault();

            let nextIndex = currentIndex;
            
            if (currentIndex === -1) {
                nextIndex = 0; // Se nada selecionado, vai para o primeiro item
            } else {
                if (AppState.viewMode === 'list') {
                    if (e.key === 'ArrowDown') nextIndex = currentIndex + 1;
                    if (e.key === 'ArrowUp') nextIndex = currentIndex - 1;
                } else { // grid
                    const container = document.getElementById('content-container');
                    let columns = 1;
                    if (container) {
                        const gridStyle = window.getComputedStyle(container).gridTemplateColumns;
                        if (gridStyle) columns = gridStyle.split(' ').length;
                    }
                    
                    if (e.key === 'ArrowRight') nextIndex = currentIndex + 1;
                    if (e.key === 'ArrowLeft') nextIndex = currentIndex - 1;
                    if (e.key === 'ArrowDown') nextIndex = currentIndex + columns;
                    if (e.key === 'ArrowUp') nextIndex = currentIndex - columns;
                }
            }

            if (nextIndex >= 0 && nextIndex < list.length && nextIndex !== currentIndex) {
                e.preventDefault();
                AppState.selectedItems = [list[nextIndex].path];
                if (typeof lastSelectedIndex !== 'undefined') lastSelectedIndex = nextIndex;
                renderCurrentFolder();
                if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
                
                // Scroll suave após render
                setTimeout(() => {
                    const selEl = document.querySelector(`[data-path="${list[nextIndex].path.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
                    if (selEl) selEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }, 10);
            }
        }

        // Ctrl+S / Cmd+S para salvar (já capturado no Ace, mas se estiver focado fora)
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            const viewerModal = document.getElementById('modal-viewer');
            if (viewerModal && viewerModal.classList.contains('active')) {
                saveAceEditorContent();
            }
        }

        // Ctrl+A para selecionar tudo no Explorer
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
            e.preventDefault();
            const viewerModal = document.getElementById('modal-viewer');
            if (!viewerModal || !viewerModal.classList.contains('active')) {
                toggleSelectAll();
            }
        }

        // Tecla Delete para excluir item selecionado
        if (e.key === 'Delete') {
            const anyModal = document.querySelector('.modal-overlay.active');
            if (!anyModal && AppState.selectedItems.length > 0) {
                e.preventDefault();
                handleAction('delete');
            }
        }

        // Tecla Backspace para voltar (pasta acima)
        if (e.key === 'Backspace') {
            const anyModal = document.querySelector('.modal-overlay.active');
            if (!anyModal) {
                e.preventDefault();
                if (typeof navigateUp === 'function') navigateUp();
            }
        }
    });
}

// --- CONTROLE DOS MODAIS DE OPÇÕES, WORKSPACE E SOBRE ---
function openOptionsModal(defaultTab = 'workspace') {
    const modal = document.getElementById('modal-options');
    if (!modal) return;

    // Carrega dados vigentes
    const localCheck = document.getElementById('opt-is-local');
    if (typeof loadWorkspaces === 'function') loadWorkspaces();
    if (localCheck) localCheck.checked = (IS_LOCAL === 1 || IS_LOCAL === true || IS_LOCAL === '1');

    document.getElementById('opt-interface-theme').value = KodeWebTheme.get();

    switchOptionsTab(defaultTab);
    modal.classList.add('active');
}

function switchOptionsTab(tabName) {
    ['workspace', 'interface', 'security', 'about'].forEach(t => {
        const btn = document.getElementById(`tab-btn-${t}`);
        const view = document.getElementById(`tab-view-${t}`);
        if (btn) btn.classList.toggle('active', t === tabName);
        if (view) view.style.display = t === tabName ? 'block' : 'none';
    });
}

async function saveWorkspaceSettings(event) {
    event.preventDefault();
    const isLocalVal = document.getElementById('opt-is-local').checked ? '1' : '0';

    const payload = { action: 'save_settings', is_local: isLocalVal };
    const termSelect = document.getElementById('opt-terminal-mode');
    if (termSelect && !termSelect.disabled) payload.terminal_mode = termSelect.value;

    const res = await apiPost('options', payload);
    if (!res.success) {
        showToast(res.error || 'Falha ao salvar o ambiente.', 'error');
    } else {
        showToast("Ambiente salvo! Recarregando aplicação...", "success");
        setTimeout(() => window.location.reload(), 1200);
    }
}

async function updateAdminCredentials(event) {
    event.preventDefault();
    const userVal = document.getElementById('sec-username').value.trim();
    const passVal = document.getElementById('sec-password').value;

    if (!userVal || !passVal) return;

    const res = await apiPost('options', { action: 'update_credentials', username: userVal, new_password: passVal });
    if (res.success) {
        showToast("🔒 Senha re-criptografada com sucesso no arquivo `auth.enc`!", "success");
        document.getElementById('sec-password').value = '';
    }
}

// --- AUTO-UPDATE SILENCIOSO VIA GITHUB ---
async function checkGithubUpdate() {
    if (typeof KWX_SERVER !== 'undefined' && KWX_SERVER) return checkServerUpdate();
    const btn = document.getElementById('btn-github-update');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ Conectando ao GitHub API...';
    }
    showToast("Verificando se há novas versões em laraantunes/kodewebexplorer...", "info", 5000);

    const res = await apiPost('options', { action: 'update_app' });
    if (btn) {
        btn.disabled = false;
        btn.innerHTML = '🔍 Buscar Atualizações no GitHub';
    }

    if (res.success) {
        showToast(`🚀 ${res.message}`, "success", 7000);
        setTimeout(() => window.location.reload(), 2500);
    } else {
        showToast(`ℹ️ ${res.error || 'Nenhuma atualização disponível nesta release.'}`, "warning", 6000);
    }
}

// --- ATUALIZAÇÃO DO KODEWEB EXPLORER SERVER (Explorer, PHP e configuração juntos) ---
// O instalador roda numa tarefa agendada do Windows; o Explorer sai do ar por um tempo e a página acompanha.
const KWX_SERVER_SEEN_KEY = 'kwx-server-update-seen';

function serverUpdateErrorText(u) {
    let text = 'Não foi possível atualizar o KodeWeb Explorer Server' + (u.latest ? ` para a v${u.latest}` : '') + '.';
    if (u.rolled_back) text += ' A versão anterior foi restaurada.';
    if (u.error) text += ' ' + u.error;
    return text;
}

async function checkServerUpdate() {
    const btn = document.getElementById('btn-github-update');
    const label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Verificando...'; }
    const res = await apiPost('options', { action: 'server_check' });
    if (btn) { btn.disabled = false; btn.innerHTML = label; }
    if (!res.success) {
        showToast(res.error || 'Não foi possível verificar se há versão nova.', 'error', 8000);
        return;
    }
    if (!res.newer) {
        showToast(`O KodeWeb Explorer Server já está na versão mais recente (v${res.current}).`, 'success', 5000);
        return;
    }
    if (!res.can_update) {
        showToast(`A v${res.latest} do KodeWeb Explorer Server está disponível. Atualize pelo servidor.`, 'info', 8000);
        return;
    }
    const ok = await AppDialog.confirm(
        `A v${res.latest} do KodeWeb Explorer Server está disponível (instalada: v${res.current}).\n` +
        'O Explorer fica fora do ar por cerca de um minuto enquanto o Server é atualizado. Se a versão nova não responder, a anterior volta.',
        'Atualizar o Server', 'Atualizar agora', 'Cancelar');
    if (ok) startServerUpdate(res.latest);
}

async function startServerUpdate(latest) {
    const res = await apiPost('options', { action: 'server_update' });
    if (!res.success) {
        showToast(res.error || 'Não foi possível iniciar a atualização.', 'error', 10000);
        return;
    }
    if (typeof closeModal === 'function') closeModal('modal-options');
    watchServerUpdate(res.started_at, latest);
}

function serverUpdatingOverlay() {
    let ov = document.getElementById('kwx-server-updating');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'kwx-server-updating';
    ov.className = 'modal-overlay active';
    ov.style.zIndex = '5000';
    ov.innerHTML = `
        <div class="modal-window" style="max-width: 460px;" role="alertdialog" aria-live="polite">
            <div class="modal-header"><span class="modal-title">Atualizando o KodeWeb Explorer Server</span></div>
            <div class="modal-body" style="text-align: center; padding: 26px 22px;">
                <div class="kwx-su-icon" style="font-size: 34px; margin-bottom: 12px;">⏳</div>
                <p class="kwx-su-text" style="color: var(--ink-1, #fff); font-size: 14px; line-height: 1.5;"></p>
                <p class="kwx-su-note" style="font-size: 12px; margin-top: 10px; opacity: .75;">Não feche esta página: ela volta sozinha quando o Server responder.</p>
                <div class="kwx-su-actions" style="display: none; gap: 10px; justify-content: center; margin-top: 18px;"></div>
            </div>
        </div>`;
    document.body.appendChild(ov);
    return ov;
}

function setServerUpdating(icon, text, actions) {
    const ov = serverUpdatingOverlay();
    ov.querySelector('.kwx-su-icon').textContent = icon;
    ov.querySelector('.kwx-su-text').textContent = text;
    ov.querySelector('.kwx-su-note').style.display = actions ? 'none' : '';
    const box = ov.querySelector('.kwx-su-actions');
    box.innerHTML = '';
    box.style.display = actions ? 'flex' : 'none';
    (actions || []).forEach(a => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = a.primary ? 'btn-action' : 'btn-detail';
        if (a.primary) Object.assign(b.style, { background: 'var(--accent)', color: 'var(--on-accent, #fff)', fontWeight: '600' });
        b.textContent = a.label;
        b.addEventListener('click', a.onClick);
        box.appendChild(b);
    });
}

function closeServerUpdating() {
    const ov = document.getElementById('kwx-server-updating');
    if (ov) ov.remove();
}

function watchServerUpdate(startedAt, latest) {
    const deadline = Date.now() + 15 * 60000;
    setServerUpdating('⏳', latest ? `Preparando a atualização para a v${latest}...` : 'Preparando a atualização...');
    const tick = async () => {
        let data = null;
        try {
            const r = await fetch('api/options.php?action=get_settings', { cache: 'no-store', credentials: 'same-origin' });
            if (r.ok) data = await r.json();
        } catch (e) { /* fora do ar enquanto o instalador roda */ }

        if (data && data.redirect) { window.location.href = data.redirect; return; }
        const u = data && data.success && data.server ? data.server.update : null;
        const mine = u && u.at && u.at >= startedAt;
        if (mine && u.state === 'updated') {
            localStorage.setItem(KWX_SERVER_SEEN_KEY, u.at);
            setServerUpdating('✅', `KodeWeb Explorer Server atualizado para a v${u.latest}. Recarregando...`);
            setTimeout(() => window.location.reload(), 1800);
            return;
        }
        if (mine && u.state === 'current') {
            closeServerUpdating();
            showToast(`O KodeWeb Explorer Server já está na versão mais recente (v${data.server.version}).`, 'success', 5000);
            return;
        }
        if (mine && u.state === 'failed') {
            localStorage.setItem(KWX_SERVER_SEEN_KEY, u.at);
            setServerUpdating('⚠️', serverUpdateErrorText(u), [
                { label: 'Tentar de novo', primary: true, onClick: () => { closeServerUpdating(); startServerUpdate(u.latest || latest); } },
                { label: 'Fechar', onClick: () => window.location.reload() }
            ]);
            return;
        }
        if (Date.now() > deadline) {
            setServerUpdating('⚠️', 'A atualização está demorando mais que o normal. Confira o registro update.log, na pasta logs dos dados do Server.', [
                { label: 'Recarregar', primary: true, onClick: () => window.location.reload() }
            ]);
            return;
        }
        if (!data) setServerUpdating('🔄', 'O Server está reiniciando com a versão nova...');
        else if (mine && u.state === 'updating') setServerUpdating('⏳', `Baixando e instalando a v${u.latest}...`);
        setTimeout(tick, 3000);
    };
    setTimeout(tick, 2500);
}

// Avisa uma vez sobre a última atualização (inclusive as automáticas, feitas de madrugada)
function showServerUpdateNotice() {
    if (typeof KWX_SERVER === 'undefined' || !KWX_SERVER) return;
    const about = document.getElementById('about-server');
    if (about) {
        about.textContent = `KodeWeb Explorer Server v${KWX_SERVER.version || '?'}`;
        about.style.display = '';
    }
    const u = KWX_SERVER.update;
    if (!u || !u.at || (u.state !== 'updated' && u.state !== 'failed')) return;
    const aboutStatus = document.getElementById('about-server-status');
    if (aboutStatus && u.state === 'failed') {
        const when = new Date(u.at);
        aboutStatus.textContent = serverUpdateErrorText(u) + (isNaN(when) ? '' : ` (${when.toLocaleString('pt-BR')})`);
        aboutStatus.style.display = '';
    }
    if (localStorage.getItem(KWX_SERVER_SEEN_KEY) === u.at) return;
    localStorage.setItem(KWX_SERVER_SEEN_KEY, u.at);
    if (u.state === 'updated') {
        showToast(`KodeWeb Explorer Server atualizado para a v${u.latest}.`, 'success', 7000);
    } else {
        showToast(serverUpdateErrorText(u), 'error', 15000,
            KWX_SERVER.can_update ? { label: 'Tentar de novo', onClick: () => startServerUpdate(u.latest) } : null);
    }
}

// --- MODAL NOVO ITEM (PASTA OU ARQUIVO) ---
let newItemTargetParent = null;

function openNewItemModal(type, targetParent = null) {
    const modal = document.getElementById('modal-new-item');
    const title = document.getElementById('new-item-title');
    const label = document.getElementById('new-item-label');
    const input = document.getElementById('new-item-input');
    const hiddenType = document.getElementById('new-item-type');

    if (!modal) return;

    newItemTargetParent = (typeof targetParent === 'string') ? targetParent : null;
    const destLabel = newItemTargetParent !== null ? (newItemTargetParent === '' ? '/' : '/' + newItemTargetParent) : null;

    if (type === 'folder') {
        title.innerText = '📁 Criar Nova Pasta';
        label.innerText = destLabel ? `Nome do Diretório (em ${destLabel})` : 'Nome do Diretório (será criado na pasta atual)';
        input.placeholder = 'ex: imagens';
        hiddenType.value = 'folder';
    } else {
        title.innerText = '📄 Criar Novo Arquivo';
        label.innerText = destLabel ? `Nome e extensão do arquivo (em ${destLabel})` : 'Nome e extensão do arquivo de texto ou código';
        input.placeholder = 'ex: script.js ou notas.txt';
        hiddenType.value = 'file';
    }

    input.value = '';
    modal.classList.add('active');
    setTimeout(() => input.focus(), 100);
}

async function submitNewItem(event) {
    event.preventDefault();
    const type = document.getElementById('new-item-type').value;
    const name = document.getElementById('new-item-input').value.trim();

    if (!name) return;

    const parentPath = newItemTargetParent !== null ? newItemTargetParent : AppState.currentPath;
    const action = type === 'folder' ? 'create_folder' : 'create_file';
    const res = await apiPost('files', { action: action, parent: parentPath, name: name });

    if (res.success) {
        newItemTargetParent = null;
        showToast(res.message, "success");
        closeModal('modal-new-item');
        loadCurrentFolder();
        await loadTreeRoot(); // Atualizar árvore de pastas
        if (parentPath !== '' && typeof expandTreePath === 'function') {
            await expandTreePath(parentPath, false);
        }
    }
}

// --- LÓGICA DA ÁRVORE DE DESTINO ---
window.selectDestItem = async (path, el, hasChildren) => {
    document.querySelectorAll('.dest-item').forEach(x => x.classList.remove('active'));
    el.classList.add('active');
    selectedDestPath = path;
    if (hasChildren) {
        await expandDestTreePath(path);
    }
};

window.toggleDestTree = async (event, path) => {
    event.stopPropagation();
    await expandDestTreePath(path, true);
};

window.expandDestTreePath = async (relPath, toggle = false) => {
    const safeId = 'dest-sub-' + relPath.replace(/[^a-zA-Z0-9]/g, '_');
    const subUl = document.getElementById(safeId);
    if (!subUl) return;
    
    const nodeItem = document.querySelector(`.dest-item[data-dest="${relPath}"]`);
    const toggleSpan = nodeItem ? nodeItem.querySelector('.tree-toggle') : null;
    
    if (subUl.style.display === 'block' && toggle) {
        subUl.style.display = 'none';
        if (toggleSpan) toggleSpan.classList.remove('expanded');
        return;
    }
    
    subUl.style.display = 'block';
    if (toggleSpan) toggleSpan.classList.add('expanded');
    
    if (subUl.children.length === 0) {
        subUl.innerHTML = '<li style="font-size:11px; color:var(--text-muted); padding:2px 10px;">Lendo...</li>';
        const res = await apiGet('files', { action: 'list_tree', path: relPath });
        subUl.innerHTML = '';
        if (res.success && res.folders) {
            res.folders.forEach(f => {
                subUl.appendChild(createDestTreeNode(f));
            });
        }
    }
};

window.createDestTreeNode = (folder) => {
    const li = document.createElement('li');
    li.className = 'tree-node';
    
    const hasChildren = folder.has_children;
    const toggleIcon = hasChildren ? '▶' : '';
    const safeId = 'dest-sub-' + folder.path.replace(/[^a-zA-Z0-9]/g, '_');
    
    li.innerHTML = `
        <div class="tree-item dest-item" data-dest="${escapeHTML(folder.path)}" onclick="selectDestItem(${jsArg(folder.path)}, this, ${hasChildren})">
            <span class="tree-toggle ${hasChildren ? 'has-child' : ''}" onclick="toggleDestTree(event, ${jsArg(folder.path)})">${toggleIcon}</span>
            <span class="tree-icon">📂</span>
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHTML(folder.name)}</span>
        </div>
        <ul class="tree-list" id="${safeId}" style="display: none;"></ul>
    `;
    return li;
};

let selectedDestPath = '';

// --- MODAL DE DESTINO PARA MOVER / COPIAR ---
async function openDestinationModal(actionType, overrideItems = null) {
    targetActionForDestination = actionType;
    const itemsToProcess = Array.isArray(overrideItems) && overrideItems.length ? overrideItems : [...AppState.selectedItems];
    const modal = document.getElementById('modal-destination');
    const title = document.getElementById('dest-modal-title');
    const treeDiv = document.getElementById('destination-tree-container');

    if (!modal || !treeDiv) return;

    title.innerText = actionType === 'move' ? '📦 Mover para pasta...' : '📋 Copiar para pasta...';
    treeDiv.innerHTML = 'Lendo estrutura da hospedagem...';
    modal.classList.add('active');
    selectedDestPath = '';

    const res = await apiGet('files', { action: 'list_tree', path: '' });
    if (res.success && res.folders) {
        treeDiv.innerHTML = '';
        const rootUl = document.createElement('ul');
        rootUl.className = 'tree-list root-list';
        
        const rootLi = document.createElement('li');
        rootLi.className = 'tree-node';
        rootLi.innerHTML = `<div class="tree-item dest-item active" data-dest="" onclick="selectDestItem('', this, false)"><span class="tree-icon" style="color: var(--accent-success, #00ff88);">🏠</span><span>Raiz</span></div>`;
        rootUl.appendChild(rootLi);
        
        res.folders.forEach(f => {
            rootUl.appendChild(createDestTreeNode(f));
        });
        
        treeDiv.appendChild(rootUl);

        // Atribuir o handler ao botão de confirmar
        const btnConf = document.getElementById('confirm-dest-btn');
        btnConf.onclick = async () => {
            const resAction = await apiPost('files', { action: targetActionForDestination, items: itemsToProcess, destination: selectedDestPath });
            if (resAction.success) {
                showToast(resAction.message, "success");
                closeModal('modal-destination');
                AppState.selectedItems = [];
                if (targetActionForDestination === 'move') {
                    const movedCurrent = itemsToProcess.find(p => AppState.currentPath === p || AppState.currentPath.startsWith(p + '/'));
                    if (movedCurrent) {
                        const base = basename(movedCurrent);
                        const newBase = selectedDestPath ? `${selectedDestPath}/${base}` : base;
                        AppState.currentPath = newBase + AppState.currentPath.slice(movedCurrent.length);
                    }
                }
                loadCurrentFolder();
                if (typeof loadTreeRoot === 'function') loadTreeRoot();
                if (typeof loadFavorites === 'function') loadFavorites();
                if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
            } else {
                showToast(resAction.error || 'Erro ao executar operação.', "error");
            }
        };
    }
}

// --- SISTEMA DE DIÁLOGOS CUSTOMIZADOS ---
window.AppDialog = {
    show: function(options) {
        return new Promise((resolve) => {
            const modal = document.getElementById('modal-dialog');
            if (!modal) return resolve(null);
            
            document.getElementById('dialog-title').innerText = options.title || 'Aviso';
            document.getElementById('dialog-message').innerText = options.message || '';
            
            const inputContainer = document.getElementById('dialog-prompt-container');
            const input = document.getElementById('dialog-prompt-input');
            const btnCancel = document.getElementById('dialog-btn-cancel');
            const btnConfirm = document.getElementById('dialog-btn-confirm');
            
            if (options.type === 'prompt') {
                inputContainer.style.display = 'block';
                input.value = options.defaultValue || '';
                setTimeout(() => input.focus(), 100);
            } else {
                inputContainer.style.display = 'none';
                input.value = '';
            }
            
            if (options.type === 'alert') {
                btnCancel.style.display = 'none';
            } else {
                btnCancel.style.display = 'inline-flex';
            }
            
            btnConfirm.innerText = options.confirmText || 'Confirmar';
            btnCancel.innerText = options.cancelText || 'Cancelar';
            
            const handleDialogKeydown = (e) => {
                if (options.type !== 'prompt') {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        if (document.activeElement === btnConfirm && btnCancel.style.display !== 'none') {
                            btnCancel.focus();
                        } else {
                            btnConfirm.focus();
                        }
                    }
                }
                // Enter click on prompt is handled here as well if focused on input
                if (options.type === 'prompt' && e.key === 'Enter' && document.activeElement === input) {
                    e.preventDefault();
                    btnConfirm.click();
                }
            };
            document.addEventListener('keydown', handleDialogKeydown);
            
            const cleanup = () => {
                document.removeEventListener('keydown', handleDialogKeydown);
                btnConfirm.onclick = null;
                btnCancel.onclick = null;
                const closeBtn = modal.querySelector('.modal-close');
                if (closeBtn) closeBtn.onclick = () => closeModal('modal-dialog');
                modal.classList.remove('active');
            };
            
            btnConfirm.onclick = () => {
                cleanup();
                resolve(options.type === 'prompt' ? input.value : true);
            };
            
            btnCancel.onclick = () => {
                cleanup();
                resolve(options.type === 'prompt' ? null : false);
            };
            
            const closeBtn = modal.querySelector('.modal-close');
            if (closeBtn) {
                closeBtn.onclick = () => {
                    cleanup();
                    resolve(null); // Cancel on close
                };
            }
            
            modal.classList.add('active');
        });
    },
    alert: (message, title = 'Aviso') => window.AppDialog.show({ type: 'alert', message, title, confirmText: 'OK' }),
    confirm: (message, title = 'Confirmação', confirmText = 'Confirmar', cancelText = 'Cancelar') => window.AppDialog.show({ type: 'confirm', message, title, confirmText, cancelText }),
    prompt: (message, defaultValue = '', title = 'Entrada de Dados') => window.AppDialog.show({ type: 'prompt', message, defaultValue, title, confirmText: 'OK', cancelText: 'Cancelar' })
};

function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.remove('active');
}

// Funções para o modal "Ir para Caminho"
function openGoToPathModal() {
    if (typeof closeMobileDrawers === 'function') closeMobileDrawers();
    const modal = document.getElementById('modal-goto-path');
    if (modal) {
        modal.classList.add('active');
        const input = document.getElementById('goto-path-input');
        if (input) {
            input.value = AppState.currentPath;
            setTimeout(() => {
                input.focus();
                input.select();
            }, 50);
        }
    }
}

function submitGoToPath(event) {
    event.preventDefault();
    const input = document.getElementById('goto-path-input');
    if (input) {
        let path = input.value.trim();
        // Remove barras iniciais extras
        path = path.replace(/^\/+/, '');
        navigateTo(path);
        closeModal('modal-goto-path');
    }
}
