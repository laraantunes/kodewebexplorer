// app/explorer.js - Controlador da Árvore Lateral e Navegação Mobile (Gavetas)

async function loadTreeRoot() {
    const rootUl = document.getElementById('main-tree-ul');
    if (!rootUl) return;
    
    rootUl.innerHTML = '<li style="color: var(--text-muted); font-size: 12px; padding: 10px;">Carregando diretórios...</li>';
    
    const res = await apiGet('files', { action: 'list_tree', path: '' });
    if (!res.success || !res.folders) {
        rootUl.innerHTML = '<li style="color: var(--accent-danger); font-size: 12px; padding: 10px;">Erro ao ler pastas</li>';
        return;
    }
    
    rootUl.innerHTML = '';
    
    // Nó raiz opcional para clique rápido
    const rootNode = document.createElement('li');
    rootNode.className = 'tree-node';
    rootNode.innerHTML = `
        <div class="tree-item ${AppState.currentPath === '' ? 'active' : ''}" onclick="navigateTo('')" oncontextmenu="showTreeContextMenu(event, '')" ondragover="handleTreeDragOver(event, this)" ondragleave="handleTreeDragLeave(event, this)" ondrop="handleTreeDrop(event, '', this)">
            <span class="tree-icon" style="color: #00ff88;">🏠</span>
            <span>Raiz</span>
        </div>
    `;
    rootUl.appendChild(rootNode);
    
    res.folders.forEach(f => {
        rootUl.appendChild(createTreeNode(f));
    });
    
    highlightTreeItem(AppState.currentPath);
}

function createTreeNode(folder) {
    const li = document.createElement('li');
    li.className = 'tree-node';
    li.setAttribute('data-path', folder.path);
    
    const hasChildren = folder.has_children;
    const toggleIcon = hasChildren ? '▶' : '';
    const safeId = 'tree-sub-' + folder.path.replace(/[^a-zA-Z0-9]/g, '_');
    
    li.innerHTML = `
        <div class="tree-item" data-item-path="${escapeHTML(folder.path)}" onclick="handleTreeItemClick(event, ${jsArg(folder.path)}, ${hasChildren})" oncontextmenu="showTreeContextMenu(event, ${jsArg(folder.path)})" ondragover="handleTreeDragOver(event, this)" ondragleave="handleTreeDragLeave(event, this)" ondrop="handleTreeDrop(event, ${jsArg(folder.path)}, this)">
            <span class="tree-toggle ${hasChildren ? 'has-child' : ''}" onclick="handleToggleClick(event, ${jsArg(folder.path)})">${toggleIcon}</span>
            <span class="tree-icon">📂</span>
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHTML(folder.name)}</span>
        </div>
        <ul class="tree-list" id="${safeId}" data-sub-path="${escapeHTML(folder.path)}" style="display: none;"></ul>
    `;
    
    return li;
}

async function handleTreeItemClick(event, relPath, hasChildren) {
    event.stopPropagation();
    if (typeof AppState !== 'undefined') AppState.focusedPanel = 'tree';
    navigateTo(relPath);
    if (isPhoneLayout()) {
        closeMobileDrawers();
    }
    if (hasChildren) {
        expandTreePath(relPath);
    }
}

async function handleToggleClick(event, relPath) {
    event.stopPropagation();
    if (typeof AppState !== 'undefined') AppState.focusedPanel = 'tree';
    expandTreePath(relPath, true);
}

async function expandTreePath(relPath, toggle = false) {
    const safeId = 'tree-sub-' + relPath.replace(/[^a-zA-Z0-9]/g, '_');
    const subUl = document.getElementById(safeId) || Array.from(document.querySelectorAll('ul.tree-list')).find(el => el.getAttribute('data-sub-path') === relPath);
    if (!subUl) return;
    
    const nodeItem = Array.from(document.querySelectorAll('.tree-item')).find(el => el.getAttribute('data-item-path') === relPath);
    const toggleSpan = nodeItem ? nodeItem.querySelector('.tree-toggle') : null;
    
    if (subUl.style.display === 'block' && toggle) {
        subUl.style.display = 'none';
        if (toggleSpan) toggleSpan.classList.remove('expanded');
        return;
    }
    
    subUl.style.display = 'block';
    if (toggleSpan) toggleSpan.classList.add('expanded');
    
    // Lazy loading
    if (subUl.children.length === 0) {
        subUl.innerHTML = '<li style="font-size:11px; color:var(--text-muted); padding:2px 10px;">Lendo...</li>';
        const res = await apiGet('files', { action: 'list_tree', path: relPath });
        subUl.innerHTML = '';
        if (res.success && res.folders) {
            res.folders.forEach(f => {
                subUl.appendChild(createTreeNode(f));
            });
        }
    }
}

async function highlightTreeItem(targetPath) {
    document.querySelectorAll('.tree-item').forEach(el => el.classList.remove('active'));
    
    if (!targetPath || targetPath === '') {
        const rootEl = document.querySelector('#main-tree-ul > li > .tree-item') || document.querySelector('.tree-list.root-list > li > .tree-item');
        if (rootEl) {
            rootEl.classList.add('active');
            rootEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return;
    }
    
    // Garantir que todas as pastas pai estejam carregadas e expandidas na árvore
    const parts = targetPath.split('/');
    let accum = '';
    for (let i = 0; i < parts.length - 1; i++) {
        if (!parts[i]) continue;
        accum += (accum === '' ? '' : '/') + parts[i];
        await expandTreePath(accum, false);
    }
    
    // Agora buscar o elemento exato sem riscos de falha por caracteres especiais
    const targetEl = Array.from(document.querySelectorAll('.tree-item')).find(el => el.getAttribute('data-item-path') === targetPath);
    if (targetEl) {
        targetEl.classList.add('active');
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

// --- CONTROLES DE GAVETA / DRAWER EM CELULARES (RESPONSIVO <= 768px) ---
function toggleMobileDrawer(side) {
    const leftPanel = document.getElementById('panel-left');
    const rightPanel = document.getElementById('panel-right');
    const overlay = document.getElementById('mobile-overlay');
    const navTree = document.getElementById('mobile-nav-tree');
    const navFiles = document.getElementById('mobile-nav-files');
    const navDetails = document.getElementById('mobile-nav-details');
    
    if (side === 'left') {
        const isOpening = !leftPanel.classList.contains('mobile-active');
        closeMobileDrawers();
        if (isOpening) {
            leftPanel.classList.add('mobile-active');
            overlay.classList.add('active');
            navTree.classList.add('active');
            navFiles.classList.remove('active');
        }
    } else if (side === 'right') {
        const isOpening = !rightPanel.classList.contains('mobile-active');
        closeMobileDrawers();
        if (isOpening) {
            rightPanel.classList.add('mobile-active');
            overlay.classList.add('active');
            navDetails.classList.add('active');
            navFiles.classList.remove('active');
        }
    }
}

function closeMobileDrawers() {
    const leftPanel = document.getElementById('panel-left');
    const rightPanel = document.getElementById('panel-right');
    const overlay = document.getElementById('mobile-overlay');
    const navTree = document.getElementById('mobile-nav-tree');
    const navFiles = document.getElementById('mobile-nav-files');
    const navDetails = document.getElementById('mobile-nav-details');
    
    if (leftPanel) leftPanel.classList.remove('mobile-active');
    if (rightPanel) rightPanel.classList.remove('mobile-active');
    if (overlay) overlay.classList.remove('active');
    
    if (navTree) navTree.classList.remove('active');
    if (navDetails) navDetails.classList.remove('active');
    if (navFiles) navFiles.classList.add('active');
}

// --- DRAG AND DROP NA ÁRVORE (MOVER ARQUIVOS) ---
function handleTreeDragOver(event, el) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    
    document.querySelectorAll('.drag-over').forEach(node => {
        if (node !== el) node.classList.remove('drag-over');
    });
    if (el) el.classList.add('drag-over');
}

function handleTreeDragLeave(event, el) {
    if (el) el.classList.remove('drag-over');
}

async function handleTreeDrop(event, destPath, el) {
    event.preventDefault();
    event.stopPropagation();
    if (el) el.classList.remove('drag-over');
    document.querySelectorAll('.drag-over').forEach(n => n.classList.remove('drag-over'));
    
    const data = event.dataTransfer.getData('application/json');
    if (!data) {
        // Tenta processar como upload de arquivos externos (drag & drop do SO)
        if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
            if (typeof processExternalDrop === 'function') {
                processExternalDrop(event.dataTransfer, destPath);
            }
        }
        return;
    }
    
    try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'internal_move') {
            const items = parsed.paths;
            if (items.includes(destPath)) return; // Não pode mover para si mesmo
            
            showToast("Movendo itens para a árvore...", "info");
            const res = await apiPost('files', { action: 'move', items: items, destination: destPath });
            if (res.success) {
                showToast(res.message, "success");
                AppState.selectedItems = [];
                if (typeof loadCurrentFolder === 'function') loadCurrentFolder();
                loadTreeRoot();
            } else {
                showToast(res.error || "Erro ao mover itens", "error");
            }
        }
    } catch (e) {
        console.error(e);
    }
}

// --- PASTAS FAVORITAS (fixadas no topo da barra lateral, salvas no servidor) ---
let favoriteFolders = [];
let favContextPath = null;
let draggedFavPath = null;

async function loadFavorites() {
    const res = await apiPost('options', { action: 'favorites', op: 'list' });
    if (res && res.success) {
        favoriteFolders = res.favorites;
        renderFavorites();
    }
}

function isFavorite(path) {
    return favoriteFolders.some(f => f.path === path);
}

async function toggleFavorite(path) {
    const adding = !isFavorite(path);
    const res = await apiPost('options', { action: 'favorites', op: adding ? 'add' : 'remove', path });
    if (res && res.success) {
        favoriteFolders = res.favorites;
        renderFavorites();
        showToast(adding ? 'Pasta fixada nas favoritas.' : 'Pasta removida das favoritas.', 'success');
    } else {
        showToast((res && res.error) || 'Erro ao atualizar as favoritas.', 'error');
    }
}

async function setFavoriteAlias(path, alias) {
    const cleanAlias = String(alias ?? '').trim();
    const res = await apiPost('options', { action: 'favorites', op: 'rename', path, alias: cleanAlias });
    if (res && res.success) {
        favoriteFolders = res.favorites;
        renderFavorites();
        showToast(cleanAlias ? 'Alias atualizado.' : 'Alias removido.', 'success');
    } else {
        showToast((res && res.error) || 'Erro ao atualizar alias.', 'error');
    }
}

async function reorderFavorites(order) {
    const res = await apiPost('options', { action: 'favorites', op: 'reorder', order });
    if (res && res.success) {
        favoriteFolders = res.favorites;
        renderFavorites();
    } else {
        showToast((res && res.error) || 'Erro ao reordenar favoritas.', 'error');
        loadFavorites();
    }
}

async function moveFavorite(path, delta) {
    const idx = favoriteFolders.findIndex(f => f.path === path);
    if (idx === -1) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= favoriteFolders.length) return;
    const updated = [...favoriteFolders];
    const [moved] = updated.splice(idx, 1);
    updated.splice(targetIdx, 0, moved);
    favoriteFolders = updated;
    renderFavorites();
    await reorderFavorites(updated.map(f => f.path));
}

function hideFavoriteContextMenu() {
    const menu = document.getElementById('fav-context-menu');
    if (menu) menu.classList.remove('active');
    favContextPath = null;
}

function showFavoriteContextMenu(event, fav, idx) {
    event.preventDefault();
    event.stopPropagation();

    const fileMenu = document.getElementById('file-context-menu');
    if (fileMenu) fileMenu.classList.remove('active');
    hideTreeContextMenu();

    const menu = document.getElementById('fav-context-menu');
    if (!menu) return;

    favContextPath = fav.path;

    const btnOpen = document.getElementById('fav-ctx-open');
    if (btnOpen) btnOpen.style.display = fav.exists ? '' : 'none';

    const btnAlias = document.getElementById('fav-ctx-alias');
    if (btnAlias) btnAlias.textContent = fav.alias ? '✏️ Editar alias...' : '✏️ Definir alias...';

    const btnClearAlias = document.getElementById('fav-ctx-clear-alias');
    if (btnClearAlias) btnClearAlias.style.display = fav.alias ? '' : 'none';

    const canMoveUp = idx > 0;
    const canMoveDown = idx < favoriteFolders.length - 1;
    const btnUp = document.getElementById('fav-ctx-up');
    const btnDown = document.getElementById('fav-ctx-down');
    const sepMove = document.getElementById('fav-ctx-sep-move');
    if (btnUp) btnUp.style.display = canMoveUp ? '' : 'none';
    if (btnDown) btnDown.style.display = canMoveDown ? '' : 'none';
    if (sepMove) sepMove.style.display = (canMoveUp || canMoveDown) ? '' : 'none';

    menu.style.left = event.clientX + 'px';
    menu.style.top = event.clientY + 'px';
    menu.classList.add('active');

    const rect = menu.getBoundingClientRect();
    let x = event.clientX;
    let y = event.clientY;
    if (x + rect.width > window.innerWidth - 8) x = Math.max(8, window.innerWidth - rect.width - 8);
    if (y + rect.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - rect.height - 8);
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
}

async function handleFavoriteContextAction(action) {
    const path = favContextPath;
    hideFavoriteContextMenu();
    if (path === null || path === undefined) return;
    const fav = favoriteFolders.find(f => f.path === path);
    if (!fav) return;

    switch (action) {
        case 'open':
            if (!fav.exists) return showToast('Esta pasta não existe mais.', 'warning');
            navigateTo(fav.path);
            if (isPhoneLayout() && typeof closeMobileDrawers === 'function') closeMobileDrawers();
            break;
        case 'alias': {
            const label = await AppDialog.prompt(
                `Alias para "${fav.name}" na barra lateral (deixe em branco para usar o nome original):`,
                fav.alias || '',
                fav.alias ? 'Editar Alias' : 'Definir Alias'
            );
            if (label === null) return;
            await setFavoriteAlias(fav.path, label);
            break;
        }
        case 'clear_alias':
            await setFavoriteAlias(fav.path, '');
            break;
        case 'move_up':
            await moveFavorite(fav.path, -1);
            break;
        case 'move_down':
            await moveFavorite(fav.path, 1);
            break;
        case 'remove':
            await toggleFavorite(fav.path);
            break;
    }
}

document.addEventListener('click', (e) => {
    const favMenu = document.getElementById('fav-context-menu');
    if (favMenu && favMenu.classList.contains('active') && !favMenu.contains(e.target)) {
        hideFavoriteContextMenu();
    }
    const treeMenu = document.getElementById('tree-context-menu');
    if (treeMenu && treeMenu.classList.contains('active') && !treeMenu.contains(e.target)) {
        hideTreeContextMenu();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        hideFavoriteContextMenu();
        hideTreeContextMenu();
    }
});

// --- MENU DE CONTEXTO DAS PASTAS DA BARRA LATERAL ---
let treeContextPath = null;

function hideTreeContextMenu() {
    const menu = document.getElementById('tree-context-menu');
    if (menu) menu.classList.remove('active');
    treeContextPath = null;
}

function showTreeContextMenu(event, path) {
    event.preventDefault();
    event.stopPropagation();

    const fileMenu = document.getElementById('file-context-menu');
    if (fileMenu) fileMenu.classList.remove('active');
    hideFavoriteContextMenu();

    const menu = document.getElementById('tree-context-menu');
    if (!menu) return;

    treeContextPath = path;
    const isRoot = path === '';

    ['tree-ctx-rename', 'tree-ctx-copy', 'tree-ctx-move', 'tree-ctx-delete'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = isRoot ? 'none' : '';
    });

    const btnFav = document.getElementById('tree-ctx-fav');
    if (btnFav) {
        btnFav.textContent = isFavorite(path) ? '⭐ Remover das favoritas' : '⭐ Fixar nas favoritas';
    }

    menu.style.left = event.clientX + 'px';
    menu.style.top = event.clientY + 'px';
    menu.classList.add('active');

    const rect = menu.getBoundingClientRect();
    let x = event.clientX;
    let y = event.clientY;
    if (x + rect.width > window.innerWidth - 8) x = Math.max(8, window.innerWidth - rect.width - 8);
    if (y + rect.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - rect.height - 8);
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
}

async function handleTreeContextAction(action) {
    const path = treeContextPath;
    hideTreeContextMenu();
    if (path === null || path === undefined) return;

    const isRoot = path === '';
    const folderName = isRoot ? 'Raiz' : path.split('/').pop();

    switch (action) {
        case 'new_folder':
            openNewItemModal('folder', path);
            break;

        case 'new_file':
            openNewItemModal('file', path);
            break;

        case 'rename': {
            if (isRoot) return showToast('Ação não permitida na pasta raiz.', 'error');
            const newName = await AppDialog.prompt('Digite o novo nome para a pasta:', folderName, 'Renomear Pasta');
            if (newName && newName.trim() !== '' && newName.trim() !== folderName) {
                const res = await apiPost('files', { action: 'rename', path, new_name: newName.trim() });
                if (res && res.success) {
                    showToast(res.message, 'success');
                    if (AppState.currentPath === path || AppState.currentPath.startsWith(path + '/')) {
                        AppState.currentPath = res.new_path + AppState.currentPath.slice(path.length);
                    }
                    loadCurrentFolder();
                    loadTreeRoot();
                    loadFavorites();
                } else {
                    showToast((res && res.error) || 'Erro ao renomear pasta.', 'error');
                }
            }
            break;
        }

        case 'copy_path': {
            const displayPath = isRoot ? '/' : ('/' + path);
            if (typeof copyTextToClipboard === 'function') {
                copyTextToClipboard(displayPath, 'Caminho copiado para a área de transferência');
            }
            break;
        }

        case 'copy':
            if (isRoot) return showToast('Ação não permitida na pasta raiz.', 'error');
            openDestinationModal('copy', [path]);
            break;

        case 'move':
            if (isRoot) return showToast('Ação não permitida na pasta raiz.', 'error');
            openDestinationModal('move', [path]);
            break;

        case 'favorite':
            await toggleFavorite(path);
            break;

        case 'get_link': {
            const baseUrlLink = window.location.origin + window.location.pathname.replace('index.php', '');
            const cleanBaseLink = baseUrlLink.endsWith('/') ? baseUrlLink : baseUrlLink + '/';
            const appUrl = cleanBaseLink + 'index.php?dir=' + encodeURIComponent(path);

            const wantsPublic = await AppDialog.confirm(
                'Qual tipo de link deseja gerar?\n\n- Público: para compartilhar com outras pessoas (com validade, senha e permissão de download).\n- App: link direto no explorador, só para quem tem acesso.',
                'Gerar Link',
                'Público',
                'App'
            );
            if (wantsPublic === null) return;
            if (wantsPublic) {
                openSharesModal({ path, name: folderName, isDir: true });
                return;
            }
            if (typeof copyTextToClipboard === 'function') {
                copyTextToClipboard(appUrl, 'Link gerado e copiado para a área de transferência!');
            }
            break;
        }

        case 'download': {
            showToast(`Iniciando download de "${folderName}" em .zip...`, 'info');
            const dlUrl = `api/download.php?items=${encodeURIComponent(JSON.stringify([path]))}`;
            window.location.href = dlUrl;
            break;
        }

        case 'terminal': {
            const termPath = isRoot ? '/' : path;
            if (typeof openTerminalModal === 'function') {
                openTerminalModal(termPath);
            }
            break;
        }

        case 'delete': {
            if (isRoot) return showToast('Ação não permitida na pasta raiz.', 'error');
            const ok = await AppDialog.confirm(
                `Mover a pasta "${folderName}" para a Lixeira?\nÉ possível restaurar pela Lixeira por 30 dias.`,
                'Excluir Pasta',
                'Mover para a Lixeira',
                'Cancelar'
            );
            if (!ok) return;
            const res = await apiPost('files', { action: 'delete', items: [path] });
            if (res && res.success) {
                const trashIds = res.trash_ids || [];
                showToast(
                    res.message,
                    res.failed && res.failed.length ? 'warning' : 'success',
                    7000,
                    trashIds.length ? { label: 'Desfazer', onClick: () => restoreFromTrash(trashIds) } : null
                );
                if (AppState.currentPath === path || AppState.currentPath.startsWith(path + '/')) {
                    const parent = path.includes('/') ? path.split('/').slice(0, -1).join('/') : '';
                    AppState.currentPath = parent;
                }
                AppState.selectedItems = [];
                loadCurrentFolder();
                loadTreeRoot();
                loadFavorites();
                if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
            } else {
                showToast((res && res.error) || 'Não foi possível excluir a pasta.', 'error');
            }
            break;
        }

        case 'details': {
            if (AppState.currentPath !== path) {
                await navigateTo(path);
            } else {
                AppState.selectedItems = [];
                if (typeof renderCurrentFolder === 'function') renderCurrentFolder();
                if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
            }
            if (isPhoneLayout()) {
                toggleMobileDrawer('right');
            } else {
                const pRight = document.getElementById('panel-right');
                const rRight = document.getElementById('resizer-right');
                if (pRight && pRight.style.display === 'none') {
                    pRight.style.display = 'flex';
                    if (rRight) rRight.style.display = 'block';
                    const btnToggle = document.getElementById('btn-toggle-props');
                    if (btnToggle) btnToggle.classList.add('active');
                }
            }
            break;
        }
    }
}

function clearFavoriteDragStyles() {
    document.querySelectorAll('#kwx-favorites-list .kwx-fav-item').forEach(el => {
        el.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
    });
}

function renderFavorites() {
    const box = document.getElementById('kwx-favorites');
    const list = document.getElementById('kwx-favorites-list');
    if (!box || !list) return;
    box.style.display = favoriteFolders.length ? '' : 'none';
    list.innerHTML = '';
    favoriteFolders.forEach((fav, idx) => {
        const li = document.createElement('li');
        li.className = 'kwx-fav-item' + (fav.path === AppState.currentPath ? ' active' : '') + (fav.exists ? '' : ' missing');
        li.draggable = favoriteFolders.length > 1;
        if (!fav.exists) {
            li.title = 'Esta pasta não existe mais';
        } else if (fav.alias) {
            li.title = `${fav.alias} — ${fav.path || '/'}`;
        } else {
            li.title = fav.path || '/';
        }

        const name = document.createElement('span');
        name.className = 'kwx-fav-name';
        name.textContent = '📁 ' + (fav.label || fav.alias || fav.name);

        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'kwx-fav-remove';
        rm.title = 'Remover das favoritas';
        rm.textContent = '✕';
        rm.onclick = (e) => { e.stopPropagation(); toggleFavorite(fav.path); };

        li.append(name, rm);
        li.onclick = () => {
            if (!fav.exists) return showToast('Esta pasta não existe mais.', 'warning');
            navigateTo(fav.path);
            if (isPhoneLayout() && typeof closeMobileDrawers === 'function') closeMobileDrawers();
        };
        li.oncontextmenu = (e) => showFavoriteContextMenu(e, fav, idx);

        // Drag & Drop para reordenar pastas favoritadas
        li.addEventListener('dragstart', (e) => {
            hideFavoriteContextMenu();
            draggedFavPath = fav.path;
            li.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/kwx-fav', fav.path);
            e.dataTransfer.setData('internal_move', 'true');
        });

        li.addEventListener('dragover', (e) => {
            if (draggedFavPath === null || draggedFavPath === fav.path) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const rect = li.getBoundingClientRect();
            const isTop = (e.clientY - rect.top) < rect.height / 2;
            li.classList.toggle('drag-over-top', isTop);
            li.classList.toggle('drag-over-bottom', !isTop);
        });

        li.addEventListener('dragleave', () => {
            li.classList.remove('drag-over-top', 'drag-over-bottom');
        });

        li.addEventListener('drop', async (e) => {
            if (draggedFavPath === null || draggedFavPath === fav.path) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = li.getBoundingClientRect();
            const insertBefore = (e.clientY - rect.top) < rect.height / 2;
            const fromIdx = favoriteFolders.findIndex(f => f.path === draggedFavPath);
            let toIdx = favoriteFolders.findIndex(f => f.path === fav.path);
            draggedFavPath = null;
            clearFavoriteDragStyles();
            if (fromIdx === -1 || toIdx === -1) return;

            const updated = [...favoriteFolders];
            const [moved] = updated.splice(fromIdx, 1);
            if (fromIdx < toIdx) toIdx--;
            if (!insertBefore) toIdx++;
            updated.splice(toIdx, 0, moved);

            if (updated.every((item, i) => item.path === favoriteFolders[i].path)) return;
            favoriteFolders = updated;
            renderFavorites();
            await reorderFavorites(updated.map(f => f.path));
        });

        li.addEventListener('dragend', () => {
            draggedFavPath = null;
            clearFavoriteDragStyles();
        });

        list.append(li);
    });
}
