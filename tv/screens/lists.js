// tv/screens/lists.js - Telas de lista do menu Locais: links compartilhados, Lixeira (só para ver) e workspaces
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    function row(o) {
        const btn = f(h('button', { class: 'tv-row' + (o.off ? ' is-off' : '') },
            h('span', { class: 'tv-row-ic' }, TV.icon(o.icon || 'other')),
            h('span', { class: 'tv-row-main' }, h('span', { class: 'tv-row-title', text: o.title }), o.sub ? h('span', { class: 'tv-row-sub', text: o.sub }) : null),
            o.value ? h('span', { class: 'tv-row-val', text: o.value }) : null),
        { act: o.act, key: o.key });
        return btn;
    }

    /** Tela com título e uma lista que chega do servidor. */
    function listScreen(o) {
        const rows = h('div', { class: 'tv-rows' });
        const sub = h('span', { class: 'tv-sub', text: 'Carregando…' });
        const content = h('div', { class: 'tv-content' },
            h('div', { class: 'tv-title-row' }, h('h1', { text: o.title }), sub),
            o.note ? h('div', { class: 'tv-note', text: o.note }) : null,
            rows);
        const el = h('div', null, TV.header(null), h('div', { class: 'tv-scroll' }, content));
        const layer = {
            name: o.name, el,
            hints: [{ k: '↑ ↓', label: 'Navegar' }, { k: 'Enter', p: 'A', label: 'Abrir' }, { k: 'Backspace', p: 'B', label: 'Voltar' }],
            first: () => rows.querySelector('.tv-f'),
        };
        o.load().then((res) => {
            sub.textContent = res.sub || '';
            if (!res.rows.length) rows.replaceWith(h('div', { class: 'tv-empty', text: o.empty }));
            else rows.replaceChildren(...res.rows.map(row));
            if (TV.router.top() === layer) {
                const cur = TV.focus.current;
                if (!cur || !layer.el.contains(cur) || cur.closest('.tv-header')) TV.focus.enter(layer, null);
            }
        }).catch((e) => { sub.textContent = ''; rows.replaceWith(h('div', { class: 'tv-empty', text: e.message })); });
        TV.router.push(layer);
        return layer;
    }

    function links() {
        TV.api.forget('shares');
        listScreen({
            name: 'links', title: 'Links compartilhados', empty: 'Nenhum link compartilhado.',
            note: 'Criar e revogar links fica no Explorer. Aqui é possível abrir o que cada link mostra.',
            load: () => TV.api.shares().then((res) => {
                if (!res.success) throw new Error(res.error || 'Não foi possível carregar os links.');
                const items = res.items || [];
                return {
                    sub: items.length ? items.filter((x) => !x.expired).length + ' ativos de ' + items.length : '',
                    rows: items.map((x) => {
                        const other = !!x.workspace;
                        const parts = [x.path || fmt.folderLabel('')];
                        if (other) parts.push('workspace ' + x.workspace);
                        if (x.has_password) parts.push('com senha');
                        return {
                            key: 'link:' + x.code,
                            icon: x.is_dir ? 'folder' : 'link',
                            title: x.name,
                            sub: parts.join(' · '),
                            value: x.expired ? 'Expirado' : (x.expires ? 'Até ' + x.expires : 'Sem validade') + ' · ' + x.hits + (x.hits === 1 ? ' acesso' : ' acessos'),
                            off: x.expired || !x.exists,
                            act: () => {
                                if (other) { TV.toast('Este link é de outro workspace.'); return; }
                                if (!x.exists) { TV.toast('O item deste link não existe mais.'); return; }
                                if (x.is_dir) TV.openFolder(x.path);
                                else TV.openItem({ path: x.path, name: x.name, is_dir: false });
                            },
                        };
                    }),
                };
            }),
        });
    }

    function trash() {
        TV.api.forget('trash');
        listScreen({
            name: 'trash', title: 'Lixeira', empty: 'A Lixeira está vazia.',
            note: 'No Modo TV a Lixeira é só para ver. Restaurar e excluir de vez ficam no Explorer.',
            load: () => TV.api.trash().then((res) => {
                if (!res.success) throw new Error(res.error || 'Não foi possível carregar a Lixeira.');
                const items = res.items || [];
                return {
                    sub: items.length ? items.length + (items.length === 1 ? ' item' : ' itens') + ' · apagados depois de ' + res.days + ' dias' : '',
                    rows: items.map((x) => ({
                        key: 'trash:' + x.id,
                        icon: x.is_dir ? 'folder' : 'trash',
                        title: x.name,
                        sub: (x.original || '') + (x.workspace ? ' · workspace ' + x.workspace : '') + ' · ' + x.size_formatted,
                        value: 'Apagado em ' + x.deleted_at + ' · ' + (x.days_left === 1 ? 'resta 1 dia' : 'restam ' + x.days_left + ' dias'),
                        act: () => TV.toast('Restaurar ou excluir de vez fica no Explorer.'),
                    })),
                };
            }),
        });
    }

    function workspaces() {
        TV.api.forget('ws');
        listScreen({
            name: 'workspaces', title: 'Workspace', empty: 'Nenhum workspace cadastrado.',
            note: 'Trocar o workspace aqui também troca o do Explorer.',
            load: () => TV.api.workspaces().then((res) => {
                if (!res.success) throw new Error(res.error || 'Não foi possível carregar os workspaces.');
                const items = res.workspaces || [];
                return {
                    sub: items.length + (items.length === 1 ? ' workspace' : ' workspaces'),
                    rows: items.map((w) => ({
                        key: 'ws:' + w.path,
                        icon: w.is_active ? 'check' : 'server',
                        title: w.name || w.label || w.path,
                        sub: w.path,
                        value: w.is_active ? 'Em uso' : (w.exists === false ? 'Pasta não encontrada' : ''),
                        off: w.exists === false,
                        act: () => useWorkspace(w),
                    })),
                };
            }),
        });
    }

    async function useWorkspace(w) {
        if (w.is_active) { TV.toast('Este workspace já está em uso.'); return; }
        if (w.exists === false) { TV.toast('A pasta deste workspace não foi encontrada.'); return; }
        const ok = await TV.confirm({ title: 'Trocar de workspace?', text: 'O Modo TV e o Explorer passam a mostrar “' + (w.name || w.path) + '”.', ok: 'Trocar', focusOk: true });
        if (!ok) return;
        try {
            const res = await TV.api.post('options', { action: 'workspaces', op: 'use', path: w.path });
            if (!res.success) throw new Error(res.error || 'Não foi possível trocar.');
            TV.leaving = true;
            location.replace('tv.php');
        } catch (e) { TV.toast(e.message); }
    }

    TV.lists = { links, trash, workspaces };
})();
