// app/workspaces.js - Workspaces (root folders): list in Opções > Ambiente and switcher above the folder tree.
// Each workspace remembers the folder that was open (localStorage "kw_explorer_ws_path:<root>").

let kwxWorkspaces = [];
let kwxWorkspacesLoaded = false;

function kwxWsKey(path) {
    let p = String(path || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (/^[A-Za-z]:$/.test(p)) p += '/';
    return /^[A-Za-z]:\//.test(p) ? p.toLowerCase() : p;
}

function kwxWsTimeAgo(ts) {
    if (!ts) return 'nunca usado';
    const diff = Math.max(0, Date.now() / 1000 - ts);
    if (diff < 120) return 'agora';
    if (diff < 3600) return 'há ' + Math.round(diff / 60) + ' min';
    if (diff < 86400) return 'há ' + Math.round(diff / 3600) + ' h';
    const days = Math.round(diff / 86400);
    if (days === 1) return 'ontem';
    if (days < 30) return 'há ' + days + ' dias';
    return new Date(ts * 1000).toLocaleDateString('pt-BR');
}

const KWX_WS_ICON_FOLDER = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const KWX_WS_ICON_TRASH = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
const KWX_WS_ICON_EDIT = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const KWX_WS_ICON_LOCK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

async function kwxWsCall(op, fields = {}) {
    const res = await apiPost('options', Object.assign({ action: 'workspaces', op }, fields));
    if (!res.success) throw new Error(res.error || 'Erro ao atualizar os workspaces.');
    if (res.workspaces) {
        kwxWorkspaces = res.workspaces;
        kwxWorkspacesLoaded = true;
        renderWorkspacesManager();
    }
    return res;
}

async function loadWorkspaces() {
    try {
        await kwxWsCall('list');
    } catch (err) {
        const box = document.getElementById('kwx-ws-list');
        if (box) box.innerHTML = `<div class="kwx-ws-empty">${escapeHTML(err.message)}</div>`;
    }
}

function kwxWsSetMsg(text, kind) {
    const el = document.getElementById('kwx-ws-msg');
    if (!el) return;
    el.textContent = text;
    el.className = 'kwx-ws-msg' + (kind ? ' is-' + kind : '');
}

function renderWorkspacesManager() {
    const box = document.getElementById('kwx-ws-list');
    if (!box) return;
    const count = document.getElementById('kwx-ws-count');
    if (count) count.textContent = kwxWorkspaces.length + (kwxWorkspaces.length === 1 ? ' pasta' : ' pastas');
    box.innerHTML = '';
    kwxWorkspaces.forEach(w => {
        const row = document.createElement('div');
        row.className = 'kwx-ws-row' + (w.is_active ? ' is-active' : '') + (w.exists ? '' : ' is-missing');
        row.setAttribute('role', 'listitem');
        const badges = (w.is_active ? '<span class="kwx-ws-badge is-active">Ativo</span>' : '')
            + (w.is_default ? '<span class="kwx-ws-badge">Padrão</span>' : '')
            + (w.exists ? '' : '<span class="kwx-ws-badge is-missing">Pasta não encontrada</span>');
        const lockedWhy = w.is_active ? 'É o workspace aberto agora: troque antes de remover' : 'A pasta padrão fica sempre na lista';
        row.innerHTML = `
            <span class="kwx-ws-icon">${KWX_WS_ICON_FOLDER}</span>
            <div class="kwx-ws-info">
                <div class="kwx-ws-name">${escapeHTML(w.name)}${badges}</div>
                <div class="kwx-ws-path" title="${escapeHTML(w.path)}">${escapeHTML(w.path)}</div>
            </div>
            <div class="kwx-ws-used">${w.is_active ? 'em uso' : kwxWsTimeAgo(w.last_used)}</div>
            <button type="button" class="kwx-ws-icon-btn" data-act="rename" aria-label="Renomear ${escapeHTML(w.name)}" title="Renomear">${KWX_WS_ICON_EDIT}</button>
            ${w.is_active ? '' : `<button type="button" class="kwx-ws-use" data-act="use" ${w.exists ? '' : 'disabled'}>Usar</button>`}
            ${(w.is_active || w.is_default)
                ? `<span class="kwx-ws-lock" title="${lockedWhy}" aria-label="${lockedWhy}">${KWX_WS_ICON_LOCK}</span>`
                : `<button type="button" class="kwx-ws-icon-btn kwx-ws-remove" data-act="remove" aria-label="Remover ${escapeHTML(w.name)} da lista" title="Remover da lista">${KWX_WS_ICON_TRASH}</button>`}
        `;
        row.querySelectorAll('[data-act]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.act;
                if (act === 'use') kwxWsUse(w);
                else if (act === 'remove') kwxWsAskRemove(w);
                else if (act === 'rename') kwxWsRename(w);
            });
        });
        box.appendChild(row);
    });
}

async function kwxWsAdd(event) {
    event.preventDefault();
    const nameInput = document.getElementById('kwx-ws-name');
    const pathInput = document.getElementById('kwx-ws-path');
    const path = pathInput.value.trim();
    if (!path) {
        kwxWsSetMsg('Informe o caminho da pasta.', 'error');
        pathInput.focus();
        return;
    }
    try {
        await kwxWsCall('add', { name: nameInput.value.trim(), path });
        const added = kwxWorkspaces.find(w => kwxWsKey(w.path) === kwxWsKey(path));
        kwxWsSetMsg('Pasta encontrada e adicionada' + (added ? ': “' + added.name + '”.' : '.'), 'ok');
        nameInput.value = '';
        pathInput.value = '';
    } catch (err) {
        kwxWsSetMsg(err.message, 'error');
    }
}

async function kwxWsAskRemove(w) {
    const ok = await AppDialog.confirm(`Remover “${w.name}” da lista de workspaces?\nA pasta e os arquivos continuam no disco.`, 'Remover da lista', 'Remover', 'Cancelar');
    if (!ok) return;
    try {
        await kwxWsCall('remove', { path: w.path });
        localStorage.removeItem('kw_explorer_ws_path:' + kwxWsKey(w.path));
        showToast(`“${w.name}” removido da lista.`, 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function kwxWsRename(w) {
    const value = await AppDialog.prompt('Nome do workspace (em branco usa o nome da pasta)', w.custom_name || '', 'Renomear workspace');
    if (value === null || value === undefined || value === false) return;
    try {
        await kwxWsCall('rename', { path: w.path, name: String(value).trim() });
        const active = kwxWorkspaces.find(x => x.is_active);
        const label = document.getElementById('kwx-ws-switch-name');
        if (active && label) label.textContent = active.name;
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function kwxWsUse(w) {
    closeWorkspaceMenu();
    try {
        await kwxWsCall('use', { path: w.path });
        // Remember the open folder of this workspace and go back to the one of the next
        try {
            localStorage.setItem('kw_explorer_ws_path:' + kwxWsKey(INITIAL_WORKSPACE), AppState.currentPath || '');
            const next = localStorage.getItem('kw_explorer_ws_path:' + kwxWsKey(w.path));
            localStorage.setItem('kw_explorer_path', next || '');
        } catch (e) {}
        showToast(`Raiz trocada para “${w.name}”. Recarregando…`, 'success');
        setTimeout(() => window.location.reload(), 700);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ---------- Switcher above the folder tree ----------
function renderWorkspaceMenu() {
    const menu = document.getElementById('kwx-ws-menu');
    if (!menu) return;
    menu.innerHTML = '<div class="kwx-ws-menu-title">Trocar de workspace</div>';
    if (!kwxWorkspacesLoaded) {
        menu.insertAdjacentHTML('beforeend', '<div class="kwx-ws-menu-empty">Carregando…</div>');
    }
    kwxWorkspaces.forEach(w => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'kwx-ws-menu-item' + (w.is_active ? ' is-active' : '');
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', w.is_active ? 'true' : 'false');
        item.disabled = !w.exists && !w.is_active;
        item.innerHTML = `
            <span class="kwx-ws-menu-check" aria-hidden="true">${w.is_active ? '✓' : ''}</span>
            <span class="kwx-ws-menu-text">
                <span class="kwx-ws-menu-name">${escapeHTML(w.name)}</span>
                <span class="kwx-ws-menu-path">${escapeHTML(w.path)}</span>
            </span>`;
        item.addEventListener('click', () => {
            if (w.is_active) { closeWorkspaceMenu(); return; }
            kwxWsUse(w);
        });
        menu.appendChild(item);
    });
    const sep = document.createElement('div');
    sep.className = 'kwx-ws-menu-sep';
    menu.appendChild(sep);
    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'kwx-ws-menu-item kwx-ws-menu-manage';
    manage.setAttribute('role', 'menuitem');
    manage.textContent = 'Gerenciar workspaces…';
    manage.addEventListener('click', () => { closeWorkspaceMenu(); openOptionsModal('workspace'); });
    menu.appendChild(manage);
}

function closeWorkspaceMenu() {
    const menu = document.getElementById('kwx-ws-menu');
    const btn = document.getElementById('kwx-ws-switch-btn');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
}

async function toggleWorkspaceMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('kwx-ws-menu');
    const btn = document.getElementById('kwx-ws-switch-btn');
    if (!menu) return;
    if (!menu.hidden) { closeWorkspaceMenu(); return; }
    renderWorkspaceMenu();
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    if (!kwxWorkspacesLoaded) {
        await loadWorkspaces();
        if (!menu.hidden) renderWorkspaceMenu();
    }
    const first = menu.querySelector('.kwx-ws-menu-item:not(:disabled)');
    if (first) first.focus();
}

document.addEventListener('click', (e) => {
    const menu = document.getElementById('kwx-ws-menu');
    if (menu && !menu.hidden && !e.target.closest('.kwx-ws-switch')) closeWorkspaceMenu();
});

document.addEventListener('keydown', (e) => {
    const menu = document.getElementById('kwx-ws-menu');
    if (!menu || menu.hidden) return;
    if (e.key === 'Escape') {
        closeWorkspaceMenu();
        const btn = document.getElementById('kwx-ws-switch-btn');
        if (btn) btn.focus();
        e.stopPropagation();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = Array.from(menu.querySelectorAll('.kwx-ws-menu-item:not(:disabled)'));
        const i = items.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? items[(i + 1) % items.length] : items[(i - 1 + items.length) % items.length];
        if (next) { next.focus(); e.preventDefault(); }
    }
});
