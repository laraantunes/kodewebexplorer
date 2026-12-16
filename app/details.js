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
        if (CAN_CHMOD_UI && item.perms) {
            const edit = document.createElement('button');
            edit.type = 'button';
            edit.className = 'kwx-size-btn';
            edit.textContent = 'Alterar';
            edit.onclick = (e) => { e.stopPropagation(); openChmodModal(item); };
            permsVal.append(' ', edit);
        }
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
    if (isPhoneLayout()) {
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
    if (isPhoneLayout()) {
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

function folderSizeSubText(r) {
    const files = Number(r.files || 0).toLocaleString('pt-BR');
    const dirs = Number(r.dirs || 0).toLocaleString('pt-BR');
    return `${files} arquivo(s), ${dirs} pasta(s)` + (r.partial ? ' (parcial)' : '');
}

function renderFolderSize(el, path) {
    const cached = folderSizeCache[path];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kwx-size-btn';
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

    if (cached) {
        const wrap = document.createElement('span');
        wrap.className = 'kwx-size-wrap';

        const main = document.createElement('span');
        main.className = 'kwx-size-main';
        const sizeLabel = document.createElement('span');
        sizeLabel.textContent = cached.size_formatted;
        btn.textContent = '↻';
        btn.title = 'Calcular de novo';
        main.append(sizeLabel, btn);

        const sub = document.createElement('span');
        sub.className = 'kwx-size-sub';
        sub.textContent = folderSizeSubText(cached);
        if (cached.partial) sub.title = 'A contagem parou no limite de tempo ou em pastas sem permissão de leitura';

        wrap.append(main, sub);
        el.innerHTML = '';
        el.append(wrap);
    } else {
        if (el.textContent) el.append(document.createTextNode(' · '));
        btn.textContent = 'Calcular tamanho';
        el.append(btn);
    }
}

// --- PERMISSÕES (CHMOD), só em servidores Linux/macOS ---
const CAN_CHMOD_UI = typeof CAN_CHMOD !== 'undefined' && CAN_CHMOD;
let chmodTarget = null;

function chmodGridToOctal() {
    let out = '';
    document.querySelectorAll('#modal-chmod tbody tr').forEach(tr => {
        let n = 0;
        tr.querySelectorAll('input').forEach(cb => { if (cb.checked) n += Number(cb.dataset.bit); });
        out += n;
    });
    return out;
}

function chmodOctalToGrid(octal) {
    const digits = String(octal).replace(/^0(?=\d{3}$)/, '');
    if (!/^[0-7]{3}$/.test(digits)) return;
    document.querySelectorAll('#modal-chmod tbody tr').forEach((tr, i) => {
        const n = Number(digits[i]);
        tr.querySelectorAll('input').forEach(cb => { cb.checked = (n & Number(cb.dataset.bit)) !== 0; });
    });
}

// Arquivos dentro de uma pasta: o mesmo número sem execução (755 -> 644)
function chmodWithoutExec(octal) {
    return String(octal).replace(/^0(?=\d{3}$)/, '').split('').map(d => Number(d) & 6).join('');
}

function openChmodModal(item) {
    chmodTarget = item;
    const current = String(item.perms || '0644').slice(-3);
    document.getElementById('chmod-item-name').textContent = (item.is_dir ? '📁 ' : '📄 ') + item.name;
    document.getElementById('chmod-octal').value = current;
    chmodOctalToGrid(current);
    document.getElementById('chmod-recursive-box').style.display = item.is_dir ? '' : 'none';
    document.getElementById('chmod-recursive').checked = false;
    document.getElementById('chmod-files-octal').value = chmodWithoutExec(current);
    toggleChmodRecursive();
    document.getElementById('modal-chmod').classList.add('active');
}

function toggleChmodRecursive() {
    const on = document.getElementById('chmod-recursive').checked;
    document.getElementById('chmod-files-row').style.display = on ? '' : 'none';
    document.getElementById('chmod-files-hint').style.display = on ? '' : 'none';
}

async function submitChmod(event) {
    event.preventDefault();
    if (!chmodTarget) return;
    const mode = document.getElementById('chmod-octal').value.trim();
    const recursive = chmodTarget.is_dir && document.getElementById('chmod-recursive').checked;
    const payload = { action: 'chmod', path: chmodTarget.path, mode };
    if (recursive) {
        payload.recursive = '1';
        payload.files_mode = document.getElementById('chmod-files-octal').value.trim();
        const ok = await AppDialog.confirm(`Aplicar ${mode} nas subpastas e ${payload.files_mode} em todos os arquivos dentro de "${chmodTarget.name}"?`, 'Permissões', 'Aplicar');
        if (!ok) return;
    }
    const res = await apiPost('files', payload);
    if (res && res.success) {
        showToast(res.message, 'success');
        closeModal('modal-chmod');
        loadCurrentFolder();
    } else {
        showToast((res && res.error) || 'Erro ao alterar as permissões.', 'error');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('modal-chmod');
    if (!modal) return;
    modal.querySelectorAll('tbody input').forEach(cb => cb.addEventListener('change', () => {
        const octal = chmodGridToOctal();
        document.getElementById('chmod-octal').value = octal;
        document.getElementById('chmod-files-octal').value = chmodWithoutExec(octal);
    }));
    document.getElementById('chmod-octal').addEventListener('input', (e) => {
        chmodOctalToGrid(e.target.value.trim());
        if (/^0?[0-7]{3}$/.test(e.target.value.trim())) document.getElementById('chmod-files-octal').value = chmodWithoutExec(e.target.value.trim());
    });
    document.getElementById('chmod-recursive').addEventListener('change', toggleChmodRecursive);
});
