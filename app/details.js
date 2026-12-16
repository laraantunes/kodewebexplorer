// app/details.js - Controlador em Tempo Real do Painel Direito (Metadados & Miniaturas)

function updateDetailsPanel() {
    const iconBox = document.getElementById('detail-big-icon');
    const imgBox = document.getElementById('detail-preview-img');
    const title = document.getElementById('detail-title');
    const subtitle = document.getElementById('detail-subtitle');
    
    const typeVal = document.getElementById('detail-type');
    const sizeVal = document.getElementById('detail-size');
    const dateVal = document.getElementById('detail-date');
    const permsVal = document.getElementById('detail-perms');
    const pathVal = document.getElementById('detail-path');
    const gridActions = document.getElementById('detail-actions-grid');
    const btnOpen = document.getElementById('detail-btn-open');
    
    if (!title || !iconBox) return;
    
    const count = AppState.selectedItems.length;
    const list = AppState.isSearching ? (AppState.searchResults || AppState.currentFiles) : AppState.currentFiles;
    
    // Caso 1: Nenhuma seleção (exibir dados da Pasta Atual)
    if (count === 0) {
        iconBox.style.display = 'block';
        imgBox.style.display = 'none';
        iconBox.innerText = AppState.currentPath === '' ? '🏠' : '📂';
        title.innerText = AppState.currentPath === '' ? 'Raiz' : basename(AppState.currentPath);
        subtitle.innerText = 'Pasta atual na hospedagem';
        
        typeVal.innerText = 'Diretório / Pasta';
        sizeVal.innerText = `${list.length} item(ns) nesta pasta`;
        renderFolderSize(sizeVal, AppState.currentPath);
        dateVal.innerText = 'Em tempo real';
        permsVal.innerText = '0755';
        pathVal.innerText = AppState.currentPath === '' ? '/' : ('/' + AppState.currentPath);
        
        if (gridActions) gridActions.style.display = 'grid';
        if (btnOpen) btnOpen.style.display = 'none';
        
        const btnShare = document.getElementById('detail-btn-share');
        if (btnShare) btnShare.style.display = 'none';
        
        return;
    }

    if (gridActions) gridActions.style.display = 'grid';
    
    // Caso 2: Exibir dados precisos de 1 Item selecionado
    if (count === 1) {
        const path = AppState.selectedItems[0];
        const item = list.find(f => f.path === path) || { name: basename(path), is_dir: false, size_formatted: '-', modified: '-', perms: '-', path: path };
        
        title.innerText = item.name;
        subtitle.innerText = item.is_dir ? 'Pasta do Servidor' : ('Arquivo ' + (item.ext ? item.ext.toUpperCase() : ''));
        
        if (btnOpen) {
            btnOpen.style.display = 'block';
            btnOpen.innerHTML = item.is_dir ? '📁 Abrir Pasta' : '👁️ Abrir / Visualizar';
        }
        
        typeVal.innerText = item.is_dir ? 'Pasta' : (item.ext ? `Arquivo .${item.ext.toUpperCase()}` : 'Arquivo Básico');
        sizeVal.innerText = item.is_dir ? '' : item.size_formatted;
        if (item.is_dir) renderFolderSize(sizeVal, item.path);
        dateVal.innerText = item.modified || '-';
        permsVal.innerText = item.perms || '-';
        pathVal.innerText = '/' + item.path;
        
        const btnShare = document.getElementById('detail-btn-share');
        if (btnShare) btnShare.style.display = item.is_dir ? 'none' : 'block';

        // Se for imagem com tamanho razoável, carregar miniatura preview em alta definição
        if (!item.is_dir && isImage(item.ext) && item.size < 6000000) {
            iconBox.style.display = 'none';
            imgBox.style.display = 'block';
            imgBox.src = `api/serve.php?path=${encodeURIComponent(item.path)}`;
        } else {
            iconBox.style.display = 'block';
            imgBox.style.display = 'none';
            iconBox.innerText = getFileIcon(item);
        }
    } 
    // Caso 3: Múltiplos itens selecionados em lote
    else {
        iconBox.style.display = 'block';
        imgBox.style.display = 'none';
        iconBox.innerText = '🗂️';
        title.innerText = `${count} itens selecionados`;
        subtitle.innerText = 'Operação em lote';
        
        let totalBytes = 0;
        let foldersCount = 0;
        let filesCount = 0;
        
        AppState.selectedItems.forEach(p => {
            const el = list.find(f => f.path === p);
            if (el) {
                if (el.is_dir) foldersCount++;
                else {
                    filesCount++;
                    totalBytes += (el.size || 0);
                }
            }
        });
        
        if (btnOpen) btnOpen.innerHTML = '⚡ Processar Lote';
        
        typeVal.innerText = `${foldersCount} pasta(s), ${filesCount} arquivo(s)`;
        sizeVal.innerText = formatBytesJs(totalBytes) + ' (somando arquivos)';
        dateVal.innerText = 'Múltiplos datas';
        permsVal.innerText = 'Variadas';
        pathVal.innerText = 'Vários caminhos da seleção';
    }
}

function formatBytesJs(bytes) {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function closePropertiesPanel() {
    if (window.innerWidth <= 768) {
        if (typeof closeMobileDrawers === 'function') closeMobileDrawers();
    } else {
        const pRight = document.getElementById('panel-right');
        const rRight = document.getElementById('resizer-right');
        if (pRight) pRight.style.display = 'none';
        if (rRight) rRight.style.display = 'none';
        const btnToggle = document.getElementById('btn-toggle-props');
        if (btnToggle) btnToggle.classList.remove('active');
    }
}

function togglePropertiesPanel() {
    if (window.innerWidth <= 768) {
        if (typeof toggleMobileDrawer === 'function') toggleMobileDrawer('right');
    } else {
        const pRight = document.getElementById('panel-right');
        const rRight = document.getElementById('resizer-right');
        const btnToggle = document.getElementById('btn-toggle-props');
        if (!pRight) return;
        
        if (pRight.style.display === 'none') {
            pRight.style.display = 'flex';
            if (rRight) rRight.style.display = 'block';
            if (btnToggle) btnToggle.classList.add('active');
            localStorage.setItem('kw_explorer_details_open', 'true');
        } else {
            pRight.style.display = 'none';
            if (rRight) rRight.style.display = 'none';
            if (btnToggle) btnToggle.classList.remove('active');
            localStorage.setItem('kw_explorer_details_open', 'false');
        }
    }
}

function copyDetailPath() {
    const pathVal = document.getElementById('detail-path');
    if (!pathVal) return;
    
    const pathText = pathVal.innerText;
    if (pathText && pathText !== '-' && pathText !== 'Vários caminhos da seleção') {
        if (typeof copyTextToClipboard === 'function') {
            copyTextToClipboard(pathText, 'Caminho copiado para a área de transferência');
        } else {
            console.warn("copyTextToClipboard indisponível");
        }
    } else if (pathText === 'Vários caminhos da seleção') {
        if (typeof showToast === 'function') {
            showToast('Não é possível copiar múltiplos caminhos de uma vez', 'warning');
        }
    }
}

// --- TAMANHO DA PASTA (sob demanda) ---
const folderSizeCache = {};

function folderSizeText(r) {
    return `${r.size_formatted} · ${r.files} arquivo(s), ${r.dirs} pasta(s)` + (r.partial ? ' (parcial)' : '');
}

function renderFolderSize(el, path) {
    const cached = folderSizeCache[path];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kwx-size-btn';
    if (cached) {
        const span = document.createElement('span');
        span.textContent = folderSizeText(cached);
        if (cached.partial) span.title = 'A contagem parou no limite de tempo ou em pastas sem permissão de leitura';
        el.innerHTML = '';
        el.append(span);
        btn.textContent = '↻';
        btn.title = 'Calcular de novo';
    } else {
        if (el.textContent) el.append(document.createTextNode(' · '));
        btn.textContent = 'Calcular tamanho';
    }
    btn.onclick = async (e) => {
        e.stopPropagation();
        btn.disabled = true;
        btn.textContent = 'Calculando...';
        const res = await apiPost('files', { action: 'folder_size', path });
        if (res && res.success) {
            folderSizeCache[path] = res;
        } else {
            showToast((res && res.error) || 'Erro ao calcular o tamanho.', 'error');
        }
        updateDetailsPanel(); // só redesenha; se a seleção mudou, mostra o item novo
    };
    el.append(btn);
}
