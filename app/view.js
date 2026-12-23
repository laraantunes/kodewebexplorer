// app/view.js - Módulo de Renderização Principal (Grade, Lista, Busca, Multisseleção e Drag&Drop)

let lastSelectedIndex = -1;

async function loadCurrentFolder() {
    const container = document.getElementById('content-container');
    if (!container) return;

    container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 50px; color: var(--text-muted); font-size: 15px;">⏳ Lendo arquivos no servidor...</div>';

    const res = await apiGet('files', { action: 'list_files', path: AppState.currentPath });
    
    if (res.is_file_redirect) {
        AppState.currentPath = res.parent_path;
        localStorage.setItem('kw_explorer_path', AppState.currentPath);
        AppState.selectedItems = [res.file_to_select];
        
        if (typeof renderBreadcrumb === 'function') renderBreadcrumb();
        if (typeof highlightTreeItem === 'function') highlightTreeItem(AppState.currentPath);
        
        return loadCurrentFolder();
    }

    if (!res.success || !res.files) {
        container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 50px; color: var(--accent-danger);">⚠️ ${escapeHTML(res.error || 'Falha ao ler diretório.')}</div>`;
        return;
    }

    AppState.rawFiles = res.files;
    applyFolderSortFilter();
}

// --- ORDENAR E FILTRAR (lembrado por pasta) ---
const FILE_TYPE_GROUPS = {
    images: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp', 'avif', 'heic'],
    docs: ['pdf', 'doc', 'docx', 'rtf', 'odt', 'txt', 'md', 'xls', 'xlsx', 'csv', 'ods', 'ppt', 'pptx'],
    code: ['php', 'js', 'mjs', 'ts', 'jsx', 'tsx', 'html', 'htm', 'css', 'scss', 'sql', 'py', 'json', 'xml', 'yml', 'yaml', 'sh', 'env', 'ini', 'vue', 'go', 'rb', 'java', 'c', 'cpp', 'h', 'cs'],
    archives: ['zip', 'rar', 'tar', 'gz', '7z', 'tgz', 'bz2'],
    media: ['mp4', 'mov', 'webm', 'avi', 'mkv', 'mp3', 'wav', 'ogg', 'flac', 'm4a']
};

function getFolderViewPrefs(path) {
    try {
        const all = JSON.parse(localStorage.getItem('kw_explorer_sort') || '{}');
        return Object.assign({ key: 'name', dir: 'asc', type: 'all' }, all[path] || all['*'] || {});
    } catch (e) {
        return { key: 'name', dir: 'asc', type: 'all' };
    }
}

function setFolderViewPrefs(changes) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem('kw_explorer_sort') || '{}'); } catch (e) {}
    const next = Object.assign(getFolderViewPrefs(AppState.currentPath), changes);
    all[AppState.currentPath] = next;
    // Keep the map small: the 200 most recent folders.
    const keys = Object.keys(all);
    if (keys.length > 200) delete all[keys[0]];
    localStorage.setItem('kw_explorer_sort', JSON.stringify(all));
    applyFolderSortFilter();
}

function sortFolderBy(key) {
    const p = getFolderViewPrefs(AppState.currentPath);
    setFolderViewPrefs({ key, dir: p.key === key && p.dir === 'asc' ? 'desc' : 'asc' });
}

function applyFolderSortFilter() {
    const p = getFolderViewPrefs(AppState.currentPath);
    let files = (AppState.rawFiles || []).slice();
    if (p.type === 'folders') files = files.filter(f => f.is_dir);
    else if (FILE_TYPE_GROUPS[p.type]) files = files.filter(f => f.is_dir || FILE_TYPE_GROUPS[p.type].includes(strToExt(f.ext)));
    const mul = p.dir === 'desc' ? -1 : 1;
    const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' });
    files.sort((a, b) => {
        if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1; // pastas sempre primeiro
        let r = 0;
        if (p.key === 'size') r = (a.size || 0) - (b.size || 0);
        else if (p.key === 'date') r = (a.timestamp || 0) - (b.timestamp || 0);
        else if (p.key === 'type') r = strToExt(a.ext).localeCompare(strToExt(b.ext));
        return (r || byName(a, b)) * mul;
    });
    AppState.currentFiles = files;
    const sortSel = document.getElementById('sort-key-select');
    if (sortSel) sortSel.value = p.key;
    const dirBtn = document.getElementById('sort-dir-btn');
    if (dirBtn) {
        dirBtn.textContent = p.dir === 'desc' ? '↓' : '↑';
        dirBtn.title = p.dir === 'desc' ? 'Ordem decrescente' : 'Ordem crescente';
    }
    const typeSel = document.getElementById('type-filter-select');
    if (typeSel) {
        typeSel.value = p.type;
        typeSel.classList.toggle('filter-on', p.type !== 'all');
    }
    if (!AppState.isSearching) renderCurrentFolder();
}

function setViewMode(mode) {
    AppState.viewMode = mode;
    localStorage.setItem('kw_explorer_view_mode', mode);
    document.getElementById('btn-view-grid').classList.toggle('active', mode === 'grid');
    document.getElementById('btn-view-list').classList.toggle('active', mode === 'list');
    renderCurrentFolder();
}

function renderCurrentFolder(filesToRender = null) {
    const files = filesToRender || AppState.currentFiles;
    const container = document.getElementById('content-container');
    if (!container) return;

    if (files.length === 0) {
        container.className = 'grid-view-container';
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 70px 20px; color: var(--text-muted);">
                <div style="font-size: 50px; margin-bottom: 12px; opacity: 0.6;">📭</div>
                <h3 style="color: var(--ink-1, #fff); font-weight: 500; font-size: 16px;">Pasta vazia ou nenhum item localizado</h3>
                <p style="margin-top: 6px; font-size: 13px;">Arraste arquivos e pastas aqui ou use os botões de Upload!</p>
            </div>
        `;
        updateSelectionUI();
        return;
    }

    if (AppState.viewMode === 'grid') {
        container.className = 'grid-view-container';
        let html = '';
        files.forEach((item, idx) => {
            const isSel = AppState.selectedItems.includes(item.path);
            const icon = getFileIcon(item);
            const thumbUrl = (isImage(item.ext) && !item.is_dir && item.size < 5000000) ? `api/serve.php?path=${encodeURIComponent(item.path)}` : '';

            html += `
                <div class="grid-item ${isSel ? 'selected' : ''}" draggable="true" ondragstart="handleItemDragStart(event, ${jsArg(item.path)})" ondragover="handleItemDragOver(event, ${item.is_dir}, this)" ondragleave="handleItemDragLeave(event, this)" ondrop="handleItemDrop(event, ${jsArg(item.path)}, ${item.is_dir}, this)" data-path="${escapeHTML(item.path)}" data-index="${idx}" onclick="handleItemClick(event, ${jsArg(item.path)}, ${idx}, ${item.is_dir})" oncontextmenu="showContextMenu(event, ${jsArg(item.path)}, ${idx})">
                    <input type="checkbox" class="grid-item-checkbox" ${isSel ? 'checked' : ''} onclick="event.stopPropagation(); toggleSelectCheckbox(${jsArg(item.path)}, ${idx});">
                    ${thumbUrl ? `<img src="${thumbUrl}" class="grid-item-thumb" alt="${escapeHTML(item.name)}">` : `<div class="grid-item-icon">${icon}</div>`}
                    <div class="grid-item-name" title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</div>
                    <div class="grid-item-size">${item.is_dir ? 'Pasta' : item.size_formatted}</div>
                    ${item.parent_path !== undefined && item.parent_path !== '' ? `<div style="font-size: 10px; color: var(--accent); max-width:100%; overflow:hidden; text-overflow:ellipsis;">📂 ${escapeHTML(item.parent_path)}</div>` : ''}
                </div>
            `;
        });
        container.innerHTML = html;
    } else {
        container.className = '';
        let html = `
            <table class="list-view-table">
                <thead>
                    <tr>
                        <th class="list-checkbox-cell"><input type="checkbox" id="header-select-all" onclick="toggleSelectAll()"></th>
                        <th class="list-icon-cell"></th>
                        ${sortHeader('Nome', 'name')}
                        ${sortHeader('Tamanho', 'size')}
                        ${sortHeader('Data Modificação', 'date')}
                        <th>Permissões</th>
                    </tr>
                </thead>
                <tbody>
        `;
        files.forEach((item, idx) => {
            const isSel = AppState.selectedItems.includes(item.path);
            const icon = getFileIcon(item);
            html += `
                <tr class="list-row ${isSel ? 'selected' : ''}" draggable="true" ondragstart="handleItemDragStart(event, ${jsArg(item.path)})" ondragover="handleItemDragOver(event, ${item.is_dir}, this)" ondragleave="handleItemDragLeave(event, this)" ondrop="handleItemDrop(event, ${jsArg(item.path)}, ${item.is_dir}, this)" data-path="${escapeHTML(item.path)}" data-index="${idx}" onclick="handleItemClick(event, ${jsArg(item.path)}, ${idx}, ${item.is_dir})" oncontextmenu="showContextMenu(event, ${jsArg(item.path)}, ${idx})">
                    <td class="list-checkbox-cell" onclick="event.stopPropagation(); toggleSelectCheckbox(${jsArg(item.path)}, ${idx});">
                        <input type="checkbox" ${isSel ? 'checked' : ''}>
                    </td>
                    <td class="list-icon-cell">${icon}</td>
                    <td class="list-name-cell">${escapeHTML(item.name)} ${item.parent_path ? `<span style="color:var(--accent); font-size:11px; margin-left:8px;">(${escapeHTML(item.parent_path)})</span>` : ''}</td>
                    <td>${item.is_dir ? 'Pasta' : item.size_formatted}</td>
                    <td style="color: var(--text-muted);">${item.modified}</td>
                    <td style="font-family: var(--font-mono); font-size: 12px; color: var(--accent-success);">${item.perms || '-'}</td>
                </tr>
            `;
        });
        html += `</tbody></table>`;
        container.innerHTML = html;
    }

    updateSelectionUI();
}

function sortHeader(label, key) {
    const p = getFolderViewPrefs(AppState.currentPath);
    const mark = p.key === key ? (p.dir === 'desc' ? ' ↓' : ' ↑') : '';
    return `<th class="sortable-th" onclick="sortFolderBy('${key}')" title="Ordenar por ${label.toLowerCase()}">${label}${mark}</th>`;
}

function getFileIcon(item) {
    if (item.is_dir) return '📁';
    const ext = strToExt(item.ext);
    if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp'].includes(ext)) return '🖼️';
    if (['pdf'].includes(ext)) return '📕';
    if (['doc', 'docx', 'rtf', 'odt'].includes(ext)) return '📘';
    if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return '📊';
    if (['ppt', 'pptx'].includes(ext)) return '📙';
    if (['zip', 'rar', 'tar', 'gz', '7z'].includes(ext)) return '🗜️';
    if (['mp4', 'mov', 'webm', 'avi'].includes(ext)) return '🎞️';
    if (['mp3', 'wav', 'ogg', 'flac'].includes(ext)) return '🎵';
    if (['php', 'js', 'html', 'css', 'sql', 'py', 'json', 'xml', 'md', 'txt', 'env'].includes(ext)) return '📜';
    return '📄';
}
function isImage(ext) { return ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp'].includes(strToExt(ext)); }
function strToExt(ext) { return (ext || '').toString().toLowerCase(); }

// --- MULTISSELEÇÃO DE ARQUIVOS (CTRL, SHIFT & CHECKBOXES) ---
function handleItemClick(event, path, index, isDir) {
    if (event.ctrlKey || event.metaKey) {
        toggleSelectCheckbox(path, index);
        return;
    }
    if (event.shiftKey && lastSelectedIndex !== -1) {
        selectRange(lastSelectedIndex, index);
        return;
    }

    // Clique normal
    if (AppState.selectedItems.length <= 1) {
        if (isDir && !AppState.selectedItems.includes(path)) {
            // Navega direto se clicar numa pasta não selecionada antes
            navigateTo(path);
            return;
        } else if (!isDir && !AppState.selectedItems.includes(path)) {
            AppState.selectedItems = [path];
            lastSelectedIndex = index;
            renderCurrentFolder();
            if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
            return;
        } else {
            // Abre o visualizador de arquivo ou entra na pasta
            handleAction('open');
        }
    } else {
        AppState.selectedItems = [path];
        lastSelectedIndex = index;
        renderCurrentFolder();
        if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
    }
}

function toggleSelectCheckbox(path, index) {
    lastSelectedIndex = index;
    const idx = AppState.selectedItems.indexOf(path);
    if (idx !== -1) {
        AppState.selectedItems.splice(idx, 1);
    } else {
        AppState.selectedItems.push(path);
    }
    renderCurrentFolder();
    if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
}

function selectRange(startIdx, endIdx) {
    const min = Math.min(startIdx, endIdx);
    const max = Math.max(startIdx, endIdx);
    const list = AppState.isSearching ? (AppState.searchResults || AppState.currentFiles) : AppState.currentFiles;

    for (let i = min; i <= max; i++) {
        const item = list[i];
        if (item && !AppState.selectedItems.includes(item.path)) {
            AppState.selectedItems.push(item.path);
        }
    }
    renderCurrentFolder();
    if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
}

function toggleSelectAll() {
    const list = AppState.isSearching ? (AppState.searchResults || AppState.currentFiles) : AppState.currentFiles;
    if (AppState.selectedItems.length === list.length && list.length > 0) {
        AppState.selectedItems = [];
    } else {
        AppState.selectedItems = list.map(item => item.path);
    }
    renderCurrentFolder();
    if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
}

function updateSelectionUI() {
    const count = AppState.selectedItems.length;
    const selToolbar = document.getElementById('selection-toolbar');
    const defToolbar = document.getElementById('default-toolbar');
    const countSpan = document.getElementById('count-sel');
    const badgeMobile = document.getElementById('mobile-badge-count');

    if (countSpan) countSpan.innerText = count;
    if (badgeMobile) {
        badgeMobile.style.display = count > 0 ? 'inline' : 'none';
        badgeMobile.innerText = count;
    }

    if (selToolbar && defToolbar) {
        if (count > 0) {
            selToolbar.style.display = 'flex';
            defToolbar.style.display = 'flex';
        } else {
            selToolbar.style.display = 'none';
            defToolbar.style.display = 'flex';
        }
    }

    const list = AppState.isSearching ? (AppState.searchResults || AppState.currentFiles) : AppState.currentFiles;
    const allSelected = count > 0 && count === list.length;

    const headerCheck = document.getElementById('header-select-all');
    if (headerCheck) {
        headerCheck.checked = allSelected;
    }

    const btnSelectAll = document.getElementById('btn-select-all');
    if (btnSelectAll) {
        if (allSelected) {
            btnSelectAll.innerHTML = '🚫 <span class="btn-text">Desmarcar Tudo</span>';
            btnSelectAll.title = "Desmarcar todos os itens";
        } else {
            btnSelectAll.innerHTML = '☑️ <span class="btn-text">Selecionar Tudo</span>';
            btnSelectAll.title = "Selecionar todos os itens";
        }
    }

    if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
}

// --- BUSCA TEMPO REAL COM DEBOUNCE ---
let searchTimeout = null;
function debounceSearch(val) {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => performSearch(val), 350);
}

async function performSearch(val) {
    val = val.trim();
    if (val === '') {
        AppState.isSearching = false;
        renderCurrentFolder(AppState.currentFiles);
        return;
    }
    AppState.isSearching = true;
    const scope = document.getElementById('search-scope')?.value || 'current';

    const container = document.getElementById('content-container');
    container.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:30px;">🔍 Buscando por "' + htmlEscape(val) + '"...</div>';

    const res = await apiGet('search', { query: val, scope: scope, current_path: AppState.currentPath });
    if (res.success && res.results) {
        AppState.searchResults = res.results;
        renderCurrentFolder(res.results);
    }
}
function htmlEscape(str) { return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

// --- MENU DE CONTEXTO ---
function showContextMenu(event, path, idx) {
    event.preventDefault();
    if (!AppState.selectedItems.includes(path)) {
        AppState.selectedItems = [path];
        lastSelectedIndex = idx;
        renderCurrentFolder();
        if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
    }

    const isDir = AppState.currentFiles.find(f => f.path === path)?.is_dir;
    
    const btnOpen = document.getElementById('ctx-btn-open');
    if (btnOpen) btnOpen.style.display = 'block';
    
    const btnNewFolder = document.getElementById('ctx-btn-new-folder');
    if (btnNewFolder) btnNewFolder.style.display = 'none';
    
    const btnNewFile = document.getElementById('ctx-btn-new-file');
    if (btnNewFile) btnNewFile.style.display = 'none';
    
    const btnShare = document.getElementById('ctx-btn-share');
    if (btnShare) btnShare.style.display = isDir ? 'none' : 'block';
    
    const btnDelete = document.getElementById('ctx-btn-delete');
    if (btnDelete) btnDelete.style.display = 'block';

    const ctxItem = AppState.currentFiles.find(f => f.path === path) || (AppState.searchResults || []).find(f => f.path === path);
    const btnExtract = document.getElementById('ctx-btn-extract');
    if (btnExtract) btnExtract.style.display = (AppState.selectedItems.length === 1 && ctxItem && !ctxItem.is_dir && strToExt(ctxItem.ext) === 'zip') ? 'block' : 'none';

    const btnIde = document.getElementById('ctx-btn-ide');
    if (btnIde) btnIde.style.display = (typeof IDE_URL !== 'undefined' && IDE_URL && AppState.selectedItems.length === 1 && ctxItem && !ctxItem.is_dir) ? 'block' : 'none';

    const btnFav = document.getElementById('ctx-btn-fav');
    if (btnFav) {
        const single = AppState.selectedItems.length === 1 && ctxItem && ctxItem.is_dir;
        btnFav.style.display = single ? 'block' : 'none';
        if (single) btnFav.textContent = isFavorite(ctxItem.path) ? '⭐ Remover das favoritas' : '⭐ Fixar nas favoritas';
    }

    const btnCopyPath = document.getElementById('ctx-btn-copy-path');
    if (btnCopyPath) btnCopyPath.style.display = (AppState.selectedItems.length === 1) ? 'block' : 'none';

    const menu = document.getElementById('file-context-menu');
    if (!menu) return;
    if (typeof hideFavoriteContextMenu === 'function') hideFavoriteContextMenu();
    if (typeof hideTreeContextMenu === 'function') hideTreeContextMenu();
    placeContextMenu(menu, event.clientX, event.clientY);

    // Ocultar ao clicar fora
    document.addEventListener('click', () => menu.classList.remove('active'), { once: true });
}

// --- AÇÕES DO TOOLBAR E DO MENU DE CONTEXTO ---
async function handleAction(actionType) {
    let count = AppState.selectedItems.length;
    let targetPaths = [...AppState.selectedItems];
    let firstPath = targetPaths[0];
    let firstItem = null;

    if (count === 0) {
        if (actionType !== 'open' && actionType !== 'download' && actionType !== 'share' && actionType !== 'get_link' && actionType !== 'rename' && actionType !== 'copy' && actionType !== 'move' && actionType !== 'delete' && actionType !== 'details' && actionType !== 'terminal' && actionType !== 'copy_path') {
            return;
        }
        firstPath = AppState.currentPath;
        targetPaths = [firstPath];
        firstItem = {
            name: firstPath === '' ? 'Raiz' : basename(firstPath),
            is_dir: true,
            path: firstPath
        };
        count = 1;

        if (firstPath === '' && (actionType === 'delete' || actionType === 'rename' || actionType === 'move')) {
            showToast("Ação não permitida na pasta raiz.", "error");
            return;
        }
    } else {
        firstItem = (AppState.isSearching ? AppState.searchResults : AppState.currentFiles).find(f => f.path === firstPath);
    }

    switch (actionType) {
        case 'compress': {
            if (!AppState.selectedItems.length) return showToast('Selecione o que compactar.', 'warning');
            const suggested = (count === 1 ? (firstItem ? firstItem.name.replace(/\.[^.]+$/, '') : 'arquivos') : (basename(AppState.currentPath) || 'arquivos')) + '.zip';
            const name = await AppDialog.prompt('Nome do arquivo .zip (criado nesta pasta):', suggested, 'Compactar');
            if (!name) return;
            showToast('Compactando...', 'info');
            const res = await apiPost('files', { action: 'compress', items: targetPaths, folder: AppState.currentPath, name });
            if (res.success) {
                showToast(res.message, 'success');
                AppState.selectedItems = [res.path];
                loadCurrentFolder();
            } else showToast(res.error || 'Erro ao compactar.', 'error');
            break;
        }
        case 'open_ide': {
            if (!firstItem || firstItem.is_dir || !IDE_URL) return;
            // O caminho vai no hash: não chega aos logs do servidor. A janela com nome reaproveita a IDE aberta.
            const root = String(INITIAL_WORKSPACE).replace(/\\/g, '/').replace(/\/+$/, '');
            const abs = root + '/' + firstItem.path;
            window.open(IDE_URL + '#open=' + encodeURIComponent(abs), 'kodeweb-ide');
            break;
        }
        case 'favorite': {
            if (!firstItem || !firstItem.is_dir) return;
            await toggleFavorite(firstItem.path);
            break;
        }
        case 'copy_path': {
            if (count > 1) {
                showToast('Selecione apenas 1 item para copiar o caminho.', 'warning');
                return;
            }
            const displayPath = !firstPath ? '/' : ('/' + String(firstPath).replace(/\\/g, '/').replace(/^\/+/, ''));
            if (typeof copyTextToClipboard === 'function') {
                copyTextToClipboard(displayPath, 'Caminho copiado para a área de transferência');
            }
            break;
        }
        case 'extract': {
            if (!firstItem || strToExt(firstItem.ext) !== 'zip') return showToast('Escolha um arquivo .zip.', 'warning');
            showToast('Extraindo...', 'info');
            const res = await apiPost('files', { action: 'extract', path: firstItem.path });
            if (res.success) {
                showToast(res.message, 'success');
                AppState.selectedItems = [res.path];
                loadCurrentFolder();
                if (typeof loadTreeRoot === 'function') loadTreeRoot();
            } else showToast(res.error || 'Erro ao extrair.', 'error');
            break;
        }
        case 'open':
            if (!firstItem) return;
            if (firstItem.is_dir) {
                // If the user double clicked current folder in details panel... it should just reload or go to it.
                // But navigateTo already reloads if same.
                navigateTo(firstItem.path);
            } else {
                openFileViewer(firstItem.path, firstItem.name);
            }
            break;

        case 'download':
            showToast(`Iniciando download de ${count} item(ns)...`, "info");
            const dlUrl = `api/download.php?items=${encodeURIComponent(JSON.stringify(targetPaths))}`;
            window.location.href = dlUrl;
            break;

        case 'share':
            if (count > 1) {
                showToast("Selecione apenas 1 item para compartilhar nativamente.", "warning");
                return;
            }
            if (navigator.share) {
                showToast("Preparando arquivo para compartilhamento...", "info");
                try {
                    const dlUrlSingle = `api/download.php?items=${encodeURIComponent(JSON.stringify([firstPath]))}`;
                    const response = await fetch(dlUrlSingle);
                    if (!response.ok) throw new Error("Erro no download");
                    const blob = await response.blob();
                    const file = new File([blob], firstItem.name, { type: blob.type });

                    if (navigator.canShare && navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            title: firstItem.name,
                            files: [file]
                        });
                    } else {
                        // Fallback sharing link if file sharing isn't supported
                        const baseUrl = window.location.origin + window.location.pathname.replace('index.php', '');
                        const cleanBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
                        const hash = await getShareHash(firstPath);
                        if (hash) {
                            await navigator.share({
                                title: firstItem.name,
                                url: cleanBase + "public.php?code=" + hash
                            });
                        } else {
                            showToast("Falha ao gerar link seguro.", "error");
                        }
                    }
                } catch (err) {
                    console.error(err);
                    showToast("Falha ao compartilhar o arquivo.", "error");
                }
            } else {
                showToast("Compartilhamento nativo não suportado neste navegador.", "error");
            }
            break;

        case 'get_link':
            if (count > 1) {
                showToast("Selecione apenas 1 item para gerar o link.", "warning");
                return;
            }
            const baseUrlLink = window.location.origin + window.location.pathname.replace('index.php', '');
            const cleanBaseLink = baseUrlLink.endsWith('/') ? baseUrlLink : baseUrlLink + '/';
            const appUrl = cleanBaseLink + "index.php?dir=" + encodeURIComponent(firstPath);

            const wantsPublic = await AppDialog.confirm("Qual tipo de link deseja gerar?\n\n- Público: para compartilhar com outras pessoas (com validade, senha e permissão de download).\n- App: link direto no explorador, só para quem tem acesso.", "Gerar Link", "Público", "App");

            // Se fechou no X, quer cancelar
            if (wantsPublic === null) return;

            if (wantsPublic) {
                openSharesModal({ path: firstPath, name: basename(firstPath) || 'Raiz', isDir: !!(firstItem && firstItem.is_dir) });
                return;
            }

            if (typeof copyTextToClipboard === 'function') {
                copyTextToClipboard(appUrl, "Link gerado e copiado para a área de transferência!");
            }
            break;

        case 'delete':
            if (!(await AppDialog.confirm(`Mover ${count} item(ns) para a Lixeira?\nÉ possível restaurar pela Lixeira por 30 dias.`, "Excluir Item", "Mover para a Lixeira", "Cancelar"))) return;
            const resDel = await apiPost('files', { action: 'delete', items: targetPaths });
            if (resDel.success) {
                const trashIds = resDel.trash_ids || [];
                showToast(resDel.message, resDel.failed && resDel.failed.length ? "warning" : "success", 7000,
                    trashIds.length ? { label: 'Desfazer', onClick: () => restoreFromTrash(trashIds) } : null);
                AppState.selectedItems = [];
                loadCurrentFolder();
                if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
            } else {
                showToast(resDel.error || 'Não foi possível excluir.', "error");
            }
            break;

        case 'rename':
            if (count > 1) {
                showToast("Renomeie apenas 1 item por vez.", "warning");
                return;
            }
            const oldName = basename(firstPath);
            const newName = await AppDialog.prompt("Digite o novo nome para o item:", oldName, "Renomear Item");
            if (newName && newName.trim() !== '' && newName !== oldName) {
                const resRen = await apiPost('files', { action: 'rename', path: firstPath, new_name: newName.trim() });
                if (resRen.success) {
                    showToast(resRen.message, "success");
                    AppState.selectedItems = [resRen.new_path];
                    loadCurrentFolder();
                }
            }
            break;

        case 'copy':
        case 'move':
            openDestinationModal(actionType);
            break;

        case 'details':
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

        case 'terminal':
            let termPath = firstItem.is_dir ? firstPath : firstPath.split('/').slice(0, -1).join('/');
            if (termPath === '') termPath = '/';
            if (typeof openTerminalModal === 'function') {
                openTerminalModal(termPath);
            }
            break;
    }
}

function basename(str) { return str.split('/').pop(); }

async function getShareHash(path) {
    try {
        const response = await fetch('api/share_link.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: path })
        });
        const data = await response.json();
        if (data.success) return data.hash;
        return null;
    } catch (e) {
        console.error("Erro ao gerar hash", e);
        return null;
    }
}

// --- UPLOAD MANUAL E DRAG & DROP OVERLAY ---
function triggerFileUpload() {
    const input = document.getElementById('hidden-file-input');
    if (input) input.click();
}

function triggerFolderUpload() {
    const input = document.getElementById('hidden-folder-input');
    if (input) input.click();
}

async function handleFilesSelected(input) {
    if (!input.files || input.files.length === 0) return;
    await performFileUpload(input.files);
    input.value = '';
}

async function handleFolderSelected(input) {
    if (!input.files || input.files.length === 0) return;
    const relPaths = Array.from(input.files).map(f => f.webkitRelativePath || f.name);
    await performFileUpload(input.files, relPaths);
    input.value = '';
}

let totalUploads = 0;
let completedUploads = 0;

function toggleUploadManager() {
    const manager = document.getElementById('upload-manager');
    manager.classList.toggle('minimized');
}

function hideUploadManager() {
    const manager = document.getElementById('upload-manager');
    const fab = document.getElementById('mobile-upload-fab');
    
    manager.style.display = 'none';
    manager.classList.remove('mobile-active');
    manager.classList.remove('minimized');
    
    if (isPhoneLayout()) {
        if (totalUploads > completedUploads) {
            fab.style.display = 'flex';
        } else {
            fab.style.display = 'none';
        }
    } else {
        // Desktop: if uploads are not done, we might want to keep it minimized or fully hide?
        // the user said "cliquei em fechar e a janelinha só ficou menor". They want it closed.
        // So just hide it.
    }
}

function showUploadManager() {
    const manager = document.getElementById('upload-manager');
    const fab = document.getElementById('mobile-upload-fab');
    manager.style.display = 'flex';
    manager.classList.remove('minimized');
    
    if (isPhoneLayout()) {
        manager.classList.add('mobile-active');
        fab.style.display = 'none';
    }
}

function createUploadItemUI(id, name) {
    const body = document.getElementById('upload-manager-body');
    const div = document.createElement('div');
    div.className = 'upload-item';
    div.id = `up-item-${id}`;
    div.innerHTML = `
        <div class="upload-item-name" title="${escapeHTML(name)}">${escapeHTML(name)}</div>
        <div class="upload-status uploading" id="up-status-${id}">0%</div>
    `;
    body.prepend(div);
}

function updateUploadItemUI(id, status, isError = false) {
    const statusEl = document.getElementById(`up-status-${id}`);
    if (statusEl) {
        statusEl.innerText = status;
        statusEl.className = 'upload-status ' + (isError ? 'error' : (status === 'Concluído' ? 'success' : 'uploading'));
    }
}

function updateUploadCounts() {
    document.getElementById('upload-count-done').innerText = completedUploads;
    document.getElementById('upload-count-total').innerText = totalUploads;
    const badge = document.getElementById('upload-badge');
    if (badge) {
        badge.innerText = totalUploads - completedUploads;
        badge.style.display = (totalUploads - completedUploads <= 0) ? 'none' : 'block';
    }
}

function uploadFileWithProgress(formData, id) {
    return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', 'api/files.php', true);
        
        xhr.upload.onprogress = function(e) {
            if (e.lengthComputable) {
                const percent = Math.round((e.loaded / e.total) * 100);
                updateUploadItemUI(id, `${percent}%`);
            }
        };
        
        xhr.onload = function() {
            if (xhr.status >= 200 && xhr.status < 300) {
                try {
                    const res = JSON.parse(xhr.responseText);
                    resolve(res);
                } catch (e) {
                    resolve({ success: false, error: 'Invalid JSON response' });
                }
            } else {
                resolve({ success: false, error: `HTTP ${xhr.status}` });
            }
        };
        
        xhr.onerror = function() {
            resolve({ success: false, error: 'Network error' });
        };
        
        xhr.send(formData);
    });
}

// --- UPLOAD EM PARTES (arquivos grandes, com retomada) ---
// Arquivos acima de 5 MB vão em partes de até 5 MB. O servidor guarda o que já chegou,
// então uma falha de rede (ou fechar a página) continua de onde parou no próximo envio
// do mesmo arquivo para o mesmo lugar.
const CHUNK_THRESHOLD = 5 * 1024 * 1024;

// Identificador estável do upload: mesmo arquivo + mesmo destino = mesmo id
function chunkUploadId(file, basePath, relPath) {
    const key = [basePath, relPath, file.name, file.size, file.lastModified].join('|');
    let hex = '';
    for (let seed = 1; seed <= 4; seed++) {
        let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
        for (let i = 0; i < key.length; i++) {
            const ch = key.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        hex += (h1 >>> 0).toString(16).padStart(8, '0');
    }
    return hex; // 32 caracteres hex
}

function sendChunk(uploadId, offset, total, blob, onProgress) {
    return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        const qs = `action=chunk_put&upload_id=${uploadId}&offset=${offset}&total=${total}`;
        xhr.open('POST', 'api/chunked.php?' + qs, true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
        xhr.onload = () => {
            try { resolve(JSON.parse(xhr.responseText)); }
            catch (e) { resolve({ success: false, network: true, error: `HTTP ${xhr.status}` }); }
        };
        xhr.onerror = () => resolve({ success: false, network: true, error: 'Falha de rede' });
        xhr.send(blob);
    });
}

async function uploadInChunks(file, basePath, relPath, id) {
    const uploadId = chunkUploadId(file, basePath, relPath);
    const total = file.size;
    const status = await apiPost('chunked', { action: 'chunk_status', upload_id: uploadId });
    if (!status || !status.success) return { success: false, resumable: true, error: (status && status.error) || 'Erro' };

    const chunkSize = status.chunk_size;
    let offset = Math.min(status.received, total);
    let failures = 0;
    const pct = (n) => `${Math.floor((n / total) * 100)}%`;
    if (offset > 0) updateUploadItemUI(id, `Retomando ${pct(offset)}`);

    while (offset < total) {
        const end = Math.min(offset + chunkSize, total);
        const res = await sendChunk(uploadId, offset, total, file.slice(offset, end, 'application/octet-stream'),
            (loaded) => updateUploadItemUI(id, pct(offset + loaded)));
        if (res.success) {
            offset = res.received;
            failures = 0;
            updateUploadItemUI(id, pct(offset));
        } else if (res.mismatch) {
            offset = Math.min(res.received, total); // o servidor diz de onde seguir
        } else if (res.network && failures < 4) {
            failures++;
            updateUploadItemUI(id, `Tentando de novo (${failures})...`);
            await new Promise(r => setTimeout(r, 1000 * Math.pow(2, failures - 1)));
        } else {
            return { success: false, resumable: !!res.network, error: res.error || 'Erro' };
        }
    }

    updateUploadItemUI(id, 'Finalizando...');
    const done = await apiPost('chunked', {
        action: 'chunk_finish', upload_id: uploadId, total: String(total),
        target_path_b64: utf8ToBase64(basePath), relative_path_b64: utf8ToBase64(relPath)
    });
    // Se o destino recusou (nome inválido etc.), descarta a parte guardada
    if (!done.success && !/^HTTP|fetch|network/i.test(done.error || '')) {
        apiPost('chunked', { action: 'chunk_cancel', upload_id: uploadId });
        return done;
    }
    return done.success ? done : { ...done, resumable: true };
}

// Falha de rede num upload em partes: o que já foi enviado fica no servidor e o botão continua dali
function showUploadRetry(id, error, file, basePath, relPath) {
    const statusEl = document.getElementById(`up-status-${id}`);
    if (!statusEl) return;
    statusEl.className = 'upload-status error';
    statusEl.innerHTML = '';
    statusEl.append(document.createTextNode((error || 'Erro') + ' '));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upload-retry-btn';
    btn.textContent = 'Retomar';
    btn.onclick = async () => {
        btn.remove();
        updateUploadItemUI(id, 'Retomando...');
        completedUploads--;
        updateUploadCounts();
        const res = await uploadInChunks(file, basePath, relPath, id);
        if (res.success) updateUploadItemUI(id, 'Concluído');
        else if (res.resumable) showUploadRetry(id, res.error, file, basePath, relPath);
        else updateUploadItemUI(id, res.error || 'Erro', true);
        completedUploads++;
        updateUploadCounts();
        if (res.success) loadCurrentFolder();
    };
    statusEl.append(btn);
}

async function performFileUpload(fileList, relativePaths = null, destinationPath = null) {
    showUploadManager();
    const basePath = destinationPath !== null ? destinationPath : AppState.currentPath;
    
    // Convert to array to avoid issues with FileList object during async iteration
    const filesArray = Array.from(fileList);
    
    for (let i = 0; i < filesArray.length; i++) {
        const file = filesArray[i];
        const relPath = relativePaths ? relativePaths[i] : file.name;
        
        totalUploads++;
        const id = Date.now() + '-' + i + '-' + Math.floor(Math.random() * 1000);
        createUploadItemUI(id, relPath);
        updateUploadCounts();
        
        let res;
        if (file.size > CHUNK_THRESHOLD) {
            res = await uploadInChunks(file, basePath, relPath, id);
        } else {
            const formData = new FormData();
            formData.append('action', 'upload_file');
            formData.append('target_path_b64', utf8ToBase64(basePath));
            formData.append('relative_path_b64', utf8ToBase64(relPath));
            const safeBlob = file.slice(0, file.size, 'application/octet-stream');
            formData.append('file', safeBlob, 'upload.bin');
            res = await uploadFileWithProgress(formData, id);
        }
        
        if (res.success) {
            updateUploadItemUI(id, 'Concluído');
        } else if (res.resumable) {
            showUploadRetry(id, res.error, file, basePath, relPath);
        } else {
            updateUploadItemUI(id, res.error || 'Erro', true);
        }
        
        completedUploads++;
        updateUploadCounts();
    }
    
    loadCurrentFolder();
    if (typeof loadTreeRoot === 'function') loadTreeRoot();
    
    // Hide mobile fab if done and panel is not open
    const manager = document.getElementById('upload-manager');
    if (isPhoneLayout() && !manager.classList.contains('mobile-active')) {
        document.getElementById('mobile-upload-fab').style.display = 'none';
    }
}

async function processExternalDrop(dataTransfer, destinationPath = null) {
    const items = dataTransfer.items;
    if (items && items.length > 0 && items[0].webkitGetAsEntry) {
        let queue = [];
        for (let i = 0; i < items.length; i++) {
            const entry = items[i].webkitGetAsEntry();
            if (entry) queue.push(entry);
        }
        
        const files = [];
        const relativePaths = [];

        while (queue.length > 0) {
            let entry = queue.shift();
            
            if (entry.isFile) {
                const file = await new Promise((resolve) => entry.file(resolve));
                files.push(file);
                const path = entry.fullPath.startsWith('/') ? entry.fullPath.substring(1) : entry.fullPath;
                relativePaths.push(path);
            } else if (entry.isDirectory) {
                let dirReader = entry.createReader();
                let entries = await new Promise((resolve) => {
                    let allEntries = [];
                    function readEntries() {
                        dirReader.readEntries((results) => {
                            if (!results.length) {
                                resolve(allEntries);
                            } else {
                                allEntries = allEntries.concat(Array.from(results));
                                readEntries();
                            }
                        });
                    }
                    readEntries();
                });
                queue.push(...entries);
            }
        }
        
        if (files.length > 0) {
            await performFileUpload(files, relativePaths, destinationPath);
        }
    } else if (dataTransfer.files && dataTransfer.files.length > 0) {
        await performFileUpload(dataTransfer.files, null, destinationPath);
    }
}

// Vinculação de eventos de Drag & Drop no Viewport Central
document.addEventListener('DOMContentLoaded', () => {
    const viewport = document.getElementById('center-viewport');
    const overlay = document.getElementById('drag-drop-overlay');
    if (!viewport || !overlay) return;

    let dragCounter = 0;

    viewport.addEventListener('dragenter', (e) => {
        if (e.dataTransfer.types.includes('internal_move')) return;
        e.preventDefault();
        dragCounter++;
        overlay.classList.add('active');
    });

    viewport.addEventListener('dragover', (e) => {
        if (e.dataTransfer.types.includes('internal_move')) return;
        e.preventDefault();
    });

    viewport.addEventListener('dragleave', (e) => {
        if (e.dataTransfer.types.includes('internal_move')) return;
        e.preventDefault();
        dragCounter--;
        if (dragCounter <= 0) {
            dragCounter = 0;
            overlay.classList.remove('active');
        }
    });

    viewport.addEventListener('drop', async (e) => {
        if (e.dataTransfer.types.includes('internal_move')) {
            dragCounter = 0;
            overlay.classList.remove('active');
            return;
        }
        e.preventDefault();
        dragCounter = 0;
        overlay.classList.remove('active');

        await processExternalDrop(e.dataTransfer);
    });
});

// Evento de menu de contexto para a área vazia (pasta atual)
document.addEventListener('DOMContentLoaded', () => {
    // Escuta no center-viewport inteiro (incluindo a área abaixo dos arquivos)
    const viewport = document.getElementById('center-viewport');
    if (viewport) {
        viewport.addEventListener('contextmenu', (event) => {
            // Se o clique foi em um arquivo/pasta, ignora para deixar o showContextMenu agir
            if (event.target.closest('.grid-item') || event.target.closest('.list-row')) return;
            
            event.preventDefault();
            
            // Limpa a seleção para garantir que a ação seja sobre a pasta atual
            AppState.selectedItems = [];
            renderCurrentFolder();
            if (typeof updateDetailsPanel === 'function') updateDetailsPanel();
            
            const btnOpen = document.getElementById('ctx-btn-open');
            if (btnOpen) btnOpen.style.display = 'none'; // Não faz sentido reabrir a pasta atual
            
            const btnNewFolder = document.getElementById('ctx-btn-new-folder');
            if (btnNewFolder) btnNewFolder.style.display = 'block';
            
            const btnNewFile = document.getElementById('ctx-btn-new-file');
            if (btnNewFile) btnNewFile.style.display = 'block';
            
            const btnShare = document.getElementById('ctx-btn-share');
            if (btnShare) btnShare.style.display = 'none'; // Pasta não pode ser compartilhada
            
            const btnDelete = document.getElementById('ctx-btn-delete');
            if (btnDelete) btnDelete.style.display = 'none'; // Evita excluir a pasta atual

            const btnCopyPath = document.getElementById('ctx-btn-copy-path');
            if (btnCopyPath) btnCopyPath.style.display = 'block';
            
            const menu = document.getElementById('file-context-menu');
            if (!menu) return;
            if (typeof hideFavoriteContextMenu === 'function') hideFavoriteContextMenu();
            if (typeof hideTreeContextMenu === 'function') hideTreeContextMenu();
            
            placeContextMenu(menu, event.clientX, event.clientY);
            
            document.addEventListener('click', () => menu.classList.remove('active'), { once: true });
        });
    }
});

// --- MOVIMENTAÇÃO DE ITENS COM DRAG & DROP INTERNO ---
function handleItemDragStart(event, path) {
    if (!AppState.selectedItems.includes(path)) {
        AppState.selectedItems = [path];
        renderCurrentFolder();
    }
    event.dataTransfer.setData('application/json', JSON.stringify({ type: 'internal_move', paths: AppState.selectedItems }));
    event.dataTransfer.setData('internal_move', 'true');
    event.dataTransfer.effectAllowed = "move";
}

function handleItemDragOver(event, isDir, el) {
    if (isDir) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        
        document.querySelectorAll('.drag-over').forEach(node => {
            if (node !== el) node.classList.remove('drag-over');
        });
        if (el) el.classList.add('drag-over');
    }
}

function handleItemDragLeave(event, el) {
    if (el) el.classList.remove('drag-over');
}

async function handleItemDrop(event, path, isDir, el) {
    if (!isDir) return;
    event.preventDefault();
    event.stopPropagation();
    
    if (el) el.classList.remove('drag-over');
    document.querySelectorAll('.drag-over').forEach(n => n.classList.remove('drag-over'));
    
    const data = event.dataTransfer.getData('application/json');
    if (!data) {
        if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
            processExternalDrop(event.dataTransfer, path);
        }
        return;
    }
    
    try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'internal_move') {
            const items = parsed.paths;
            if (items.includes(path)) return; // Não pode mover para si mesmo
            
            showToast("Movendo itens...", "info");
            const res = await apiPost('files', { action: 'move', items: items, destination: path });
            if (res.success) {
                showToast(res.message, "success");
                AppState.selectedItems = [];
                loadCurrentFolder();
                if (typeof loadTreeRoot === 'function') loadTreeRoot();
            } else {
                showToast(res.error || "Erro ao mover itens", "error");
            }
        }
    } catch (e) {
        console.error(e);
    }
}
