// app/manage.js - Lixeira e Links compartilhados

function publicShareUrl(code) {
    const base = window.location.origin + window.location.pathname.replace(/index\.php$/, '');
    return (base.endsWith('/') ? base : base + '/') + 'public.php?code=' + encodeURIComponent(code);
}

// ---------- LIXEIRA ----------
async function openTrashModal() {
    if (typeof closeMobileDrawers === 'function') closeMobileDrawers();
    document.getElementById('modal-trash').classList.add('active');
    await loadTrashList();
}

async function loadTrashList() {
    const list = document.getElementById('trash-list');
    list.innerHTML = 'Carregando...';
    const res = await apiPost('trash', { action: 'list' });
    if (!res.success) {
        list.innerHTML = `<div class="kwx-manage-empty">${escapeHTML(res.error || 'Falha ao ler a Lixeira.')}</div>`;
        return;
    }
    document.getElementById('trash-empty-btn').disabled = !res.items.length;
    if (!res.items.length) {
        list.innerHTML = '<div class="kwx-manage-empty">A Lixeira está vazia.</div>';
        return;
    }
    list.innerHTML = res.items.map(it => `
        <div class="kwx-manage-row">
            <span>${it.is_dir ? '📁' : '📄'}</span>
            <div class="kwx-manage-main">
                <div class="kwx-manage-name" title="${escapeHTML(it.name)}">${escapeHTML(it.name)}</div>
                <div class="kwx-manage-meta" title="${escapeHTML(it.original)}">De: ${it.workspace ? escapeHTML(it.workspace) + ' › ' : ''}/${escapeHTML(it.original)} · ${escapeHTML(it.deleted_at)} · ${it.is_dir ? '' : escapeHTML(it.size_formatted) + ' · '}some em ${it.days_left} dia(s)</div>
            </div>
            <div class="kwx-manage-actions">
                <button type="button" onclick="restoreFromTrash([${jsArg(it.id)}])">Restaurar</button>
                <button type="button" class="is-danger" onclick="purgeFromTrash(${jsArg(it.id)}, ${jsArg(it.name)})">Excluir completamente</button>
            </div>
        </div>`).join('');
}

async function restoreFromTrash(ids) {
    const res = await apiPost('trash', { action: 'restore', ids: ids });
    if (!res.success) {
        showToast(res.error || 'Não foi possível restaurar.', 'error');
        return;
    }
    showToast(res.message, res.failed && res.failed.length ? 'warning' : 'success');
    if (typeof loadCurrentFolder === 'function') loadCurrentFolder();
    if (typeof loadTreeRoot === 'function') loadTreeRoot();
    if (document.getElementById('modal-trash').classList.contains('active')) loadTrashList();
}

async function purgeFromTrash(id, name) {
    const ok = await AppDialog.confirm(`Excluir "${name}" completamente?\nNão é possível desfazer.`, 'Excluir completamente', 'Excluir completamente', 'Cancelar');
    if (!ok) return;
    const res = await apiPost('trash', { action: 'purge', ids: [id] });
    showToast(res.success ? res.message : (res.error || 'Falha ao excluir.'), res.success ? 'success' : 'error');
    loadTrashList();
}

async function emptyTrash() {
    const ok = await AppDialog.confirm('Esvaziar a Lixeira?\nTodos os itens serão excluídos completamente e não é possível desfazer.', 'Esvaziar Lixeira', 'Esvaziar', 'Cancelar');
    if (!ok) return;
    const res = await apiPost('trash', { action: 'empty' });
    showToast(res.success ? res.message : (res.error || 'Falha ao esvaziar.'), res.success ? 'success' : 'error');
    loadTrashList();
}

// ---------- LINKS COMPARTILHADOS ----------
let pendingShareTarget = null;

// target (opcional): { path, name, isDir } abre já com o formulário de link novo
async function openSharesModal(target = null) {
    if (typeof closeMobileDrawers === 'function') closeMobileDrawers();
    document.getElementById('modal-shares').classList.add('active');
    if (target) showNewShareForm(target); else hideNewShareForm();
    await loadSharesList();
}

function showNewShareForm(target) {
    pendingShareTarget = target;
    document.getElementById('share-new-name').textContent = target.name;
    document.getElementById('share-new-days').value = '7';
    document.getElementById('share-new-password').value = '';
    document.getElementById('share-new-download').checked = true;
    document.getElementById('share-new-zip').checked = false;
    document.getElementById('share-new-zip-row').style.display = target.isDir ? '' : 'none';
    document.getElementById('share-new-form').style.display = '';
}

function hideNewShareForm() {
    pendingShareTarget = null;
    document.getElementById('share-new-form').style.display = 'none';
}

async function submitNewShare() {
    if (!pendingShareTarget) return;
    const res = await apiPost('shares', {
        action: 'create',
        path_b64: utf8ToBase64(pendingShareTarget.path),
        days: document.getElementById('share-new-days').value,
        password: document.getElementById('share-new-password').value,
        allow_download: document.getElementById('share-new-download').checked ? '1' : '0',
        allow_zip: pendingShareTarget.isDir && document.getElementById('share-new-zip').checked ? '1' : '0'
    });
    if (!res.success) {
        showToast(res.error || 'Não foi possível criar o link.', 'error');
        return;
    }
    hideNewShareForm();
    copyTextToClipboard(publicShareUrl(res.code), 'Link criado e copiado para a área de transferência!');
    loadSharesList();
}

async function loadSharesList() {
    const list = document.getElementById('shares-list');
    list.innerHTML = 'Carregando...';
    const res = await apiPost('shares', { action: 'list' });
    if (!res.success) {
        list.innerHTML = `<div class="kwx-manage-empty">${escapeHTML(res.error || 'Falha ao ler os links.')}</div>`;
        return;
    }
    if (!res.items.length) {
        list.innerHTML = '<div class="kwx-manage-empty">Nenhum link público criado. Para criar, use "Gerar Link" → Público em um arquivo ou pasta.</div>';
        return;
    }
    list.innerHTML = res.items.map(s => {
        const badges = [
            s.expired ? '<span class="kwx-badge is-bad">Expirado</span>' : '',
            !s.exists ? '<span class="kwx-badge is-bad">Item não existe mais</span>' : '',
            s.has_password ? '<span class="kwx-badge">🔒 Senha</span>' : '',
            !s.allow_download ? '<span class="kwx-badge">Só visualizar</span>' : ''
        ].join('');
        const validity = s.expires ? (s.expired ? `expirou em ${escapeHTML(s.expires)}` : `vale até ${escapeHTML(s.expires)}`) : 'sem validade';
        return `
        <div class="kwx-manage-row ${s.expired ? 'is-expired' : ''}">
            <span>${s.is_dir ? '📁' : '📄'}</span>
            <div class="kwx-manage-main">
                <div class="kwx-manage-name" title="${escapeHTML(s.path)}">${escapeHTML(s.name)}${badges}</div>
                <div class="kwx-manage-meta">${s.workspace ? escapeHTML(s.workspace) + ' › ' : ''}/${escapeHTML(s.path)} · ${validity} · ${s.hits} acesso(s)</div>
            </div>
            <div class="kwx-manage-actions">
                ${s.expired ? '' : `<button type="button" onclick="copyTextToClipboard(publicShareUrl(${jsArg(s.code)}), 'Link copiado!')">Copiar</button>`}
                <button type="button" onclick="renewShare(${jsArg(s.code)})">Renovar 7 dias</button>
                <button type="button" class="is-danger" onclick="revokeShare(${jsArg(s.code)}, ${jsArg(s.name)})">Revogar</button>
            </div>
        </div>`;
    }).join('');
}

async function renewShare(code) {
    const res = await apiPost('shares', { action: 'renew', code: code, days: 7 });
    showToast(res.success ? res.message : (res.error || 'Falha ao renovar.'), res.success ? 'success' : 'error');
    loadSharesList();
}

async function revokeShare(code, name) {
    const ok = await AppDialog.confirm(`Revogar o link de "${name}"?\nQuem tiver o link não vai mais conseguir abrir.`, 'Revogar link', 'Revogar', 'Cancelar');
    if (!ok) return;
    const res = await apiPost('shares', { action: 'revoke', code: code });
    showToast(res.success ? res.message : (res.error || 'Falha ao revogar.'), res.success ? 'success' : 'error');
    loadSharesList();
}
