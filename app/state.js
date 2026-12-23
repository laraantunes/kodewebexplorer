// app/state.js - Gerenciamento Central de Estado e Toasts do KodeWeb Explorer

// Layout de celular: em pé, e também deitado (largo mas baixo). Mesmo critério do CSS e do Crayon.
const PHONE_LAYOUT_QUERY = '(max-width: 768px), (max-width: 1100px) and (max-height: 560px)';
function isPhoneLayout() {
    return window.matchMedia(PHONE_LAYOUT_QUERY).matches;
}

// Argumento de JS seguro dentro de um atributo onclick="...": vira uma string JSON escapada para HTML
function jsArg(value) {
    return escapeHTML(JSON.stringify(String(value ?? '')));
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const AppState = {
    currentPath: '',
    currentFiles: [],
    selectedItems: [], // array com caminhos relativos
    viewMode: 'grid',  // 'grid' ou 'list'
    clipboard: { action: null, items: [] },
    isSearching: false,
    searchQuery: '',
    focusedPanel: 'list' // 'list' ou 'tree'
};

// action (opcional): { label, onClick } mostra um botão no aviso, como o "Desfazer"
function showToast(message, type = 'info', duration = 3500, action = null) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.style.padding = '12px 18px';
    toast.style.borderRadius = '8px';
    toast.style.color = 'var(--ink-1, #ffffff)';
    toast.style.fontSize = '13px';
    toast.style.fontWeight = '500';
    toast.style.boxShadow = '0 6px 20px rgb(var(--shadow-rgb, 0 0 0) / calc(0.6 * var(--shadow-k, 1)))';
    toast.style.display = 'flex';
    toast.style.alignItems = 'center';
    toast.style.gap = '10px';
    toast.style.transition = 'opacity 0.3s, transform 0.3s';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(20px)';
    toast.style.pointerEvents = 'auto';
    
    let icon = 'ℹ️';
    if (type === 'success') {
        toast.style.background = 'linear-gradient(135deg, var(--paper-1, #0f442b), var(--paper-1, #0a2e1d))';
        toast.style.border = '1px solid var(--accent-success)';
        icon = '✅';
    } else if (type === 'error') {
        toast.style.background = 'linear-gradient(135deg, var(--paper-1, #440d1f), var(--paper-1, #2e0915))';
        toast.style.border = '1px solid var(--accent-danger)';
        icon = '⚠️';
    } else if (type === 'warning') {
        toast.style.background = 'linear-gradient(135deg, var(--paper-1, #443209), var(--paper-1, #2b1f05))';
        toast.style.border = '1px solid var(--accent-warning)';
        icon = '⏳';
    } else {
        toast.style.background = 'linear-gradient(135deg, var(--paper-1, #1c0931), var(--paper-1, #140523))';
        toast.style.border = '1px solid var(--accent)';
    }
    
    toast.innerHTML = `<span>${icon}</span> <span>${escapeHTML(message)}</span>`;
    if (action && action.label) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kwx-toast-action';
        btn.textContent = action.label;
        btn.addEventListener('click', () => {
            toast.remove();
            action.onClick();
        });
        toast.appendChild(btn);
    }
    container.appendChild(toast);
    
    requestAnimationFrame(() => {
        toast.style.opacity = '1';
        toast.style.transform = 'translateY(0)';
    });
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

/** Abre o Modo TV na pasta atual (mesma aba; a saída volta para cá). */
function openTvMode() {
    window.location.href = 'tv.php' + (AppState.currentPath ? '?path=' + encodeURIComponent(AppState.currentPath) : '');
}

function navigateTo(targetPath) {
    // "\" separates folders only on a Windows server; on Linux it can be part of a name
    const winServer = /^([A-Za-z]:|\\\\|\/\/)/.test(String(INITIAL_WORKSPACE));
    AppState.currentPath = (winServer ? targetPath.replace(/\\/g, '/') : targetPath).replace(/^\/+|\/+$/g, '');
    localStorage.setItem('kw_explorer_path', AppState.currentPath);
    AppState.selectedItems = [];
    AppState.isSearching = false;
    
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.value = '';
    
    renderBreadcrumb();
    updateSelectionUI();
    loadCurrentFolder();
    
    if (typeof highlightTreeItem === 'function') {
        highlightTreeItem(AppState.currentPath);
    }
    if (typeof renderFavorites === 'function') renderFavorites();
}

function renderBreadcrumb() {
    const list = document.getElementById('breadcrumb-list');
    if (!list) return;
    
    list.innerHTML = '';
    
    // Raiz do servidor
    const rootLi = document.createElement('li');
    rootLi.className = 'breadcrumb-item ' + (AppState.currentPath === '' ? 'active' : '');
    rootLi.innerHTML = '📁 Raiz';
    rootLi.onclick = () => navigateTo('');
    list.appendChild(rootLi);
    
    if (AppState.currentPath !== '') {
        const parts = AppState.currentPath.split('/');
        let accum = '';
        
        parts.forEach((part, idx) => {
            if (!part) return;
            accum += (accum === '' ? '' : '/') + part;
            const target = accum;
            
            const sep = document.createElement('span');
            sep.className = 'breadcrumb-separator';
            sep.innerText = '›';
            list.appendChild(sep);
            
            const li = document.createElement('li');
            li.className = 'breadcrumb-item ' + (idx === parts.length - 1 ? 'active' : '');
            li.innerText = part;
            li.onclick = () => navigateTo(target);
            list.appendChild(li);
        });
    }
    
    // Rolagem automática para a direita na barra de pão de forma
    const container = document.getElementById('breadcrumb-bar');
    if (container) container.scrollLeft = container.scrollWidth;
    
    // Atualiza estado do botão "Voltar" (desabilitado se estiver na raiz)
    const btnUp = document.getElementById('btn-navigate-up');
    if (btnUp) {
        if (AppState.currentPath === '') {
            btnUp.disabled = true;
            btnUp.style.opacity = '0.5';
            btnUp.style.pointerEvents = 'none';
        } else {
            btnUp.disabled = false;
            btnUp.style.opacity = '1';
            btnUp.style.pointerEvents = 'auto';
        }
    }
}

function navigateUp() {
    if (!AppState.currentPath || AppState.currentPath === '') {
        showToast("Você já está na raiz da hospedagem.", "warning", 2000);
        return;
    }
    const parts = AppState.currentPath.split('/');
    parts.pop();
    const parentPath = parts.join('/');
    navigateTo(parentPath);
}

function copyTextToClipboard(text, successMsg = 'Copiado para a área de transferência') {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => {
            if (typeof showToast === 'function') showToast(successMsg, 'success');

        }).catch(err => {
            console.error('Erro ao copiar', err);
            if (typeof showToast === 'function') showToast('Erro ao copiar', 'error');
        });
    } else {
        try {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            textArea.style.top = "-9999px";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            if (successful) {
                if (typeof showToast === 'function') showToast(successMsg, 'success');

            } else {
                if (typeof showToast === 'function') showToast('Falha ao copiar', 'error');
            }
        } catch (err) {
            console.error('Fallback copy error', err);
            if (typeof showToast === 'function') showToast('Erro ao copiar', 'error');
        }
    }
}

// Places a context menu at the pointer, kept inside the window. offsetWidth/offsetHeight
// ignore the opening animation's scale(0.95), which made getBoundingClientRect() short.
function placeContextMenu(menu, clientX, clientY) {
    menu.style.left = clientX + 'px';
    menu.style.top = clientY + 'px';
    menu.classList.add('active');
    const w = menu.offsetWidth, h = menu.offsetHeight;
    let x = clientX, y = clientY;
    if (x + w > window.innerWidth - 8) x = Math.max(8, window.innerWidth - w - 8);
    if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
}
