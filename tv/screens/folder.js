// tv/screens/folder.js - Uma pasta em grade (a fase 2 traz a lista, filtros, ordem e a grade virtualizada)
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    function create(path) {
        const grid = h('div', { class: 'tv-grid' });
        const sub = h('span', { class: 'tv-sub', text: 'Carregando…' });
        const actions = h('div', { class: 'tv-actions' });
        const crumbs = h('div', { class: 'tv-crumbs' }, crumbParts(path));
        const content = h('div', { class: 'tv-content' },
            h('div', { class: 'tv-title-row' }, h('h1', { text: fmt.folderLabel(path) }), sub, actions),
            path ? crumbs : null,
            grid);
        const el = h('div', null, TV.header(path === '' ? 'all' : null), h('div', { class: 'tv-scroll' }, content));

        if (path !== '') {
            actions.append(f(h('button', { class: 'tv-btn' }, TV.icon('up'), 'Pasta acima'), { act: () => TV.goUp(path), key: 'act:up' }));
        }

        const layer = {
            name: 'folder', path, el,
            hints: [
                { k: '← → ↑ ↓', label: 'Navegar' }, { k: 'Enter', p: 'A', label: 'Abrir' },
                { k: 'Backspace', p: 'B', label: 'Voltar' }, { k: 'M', p: 'Start', label: 'Locais' },
            ],
            first: () => grid.querySelector('.tv-f'),
        };

        TV.api.list(path).then((res) => {
            if (!res.success) throw new Error(res.error || 'Pasta não encontrada.');
            const items = res.items;
            const dirs = items.filter((x) => x.is_dir).length;
            sub.textContent = items.length ? (dirs ? fmt.plural(dirs, 'folder') + ' · ' : '') + fmt.plural(items.length - dirs, 'other') : '';
            if (!items.length) {
                grid.replaceWith(h('div', { class: 'tv-empty', text: 'Esta pasta está vazia.' }));
            } else {
                grid.replaceChildren(...items.map((it) => TV.tile(it, {
                    meta: it.is_dir ? null : fmt.size(it.size) + (it.modified ? ' · ' + fmt.date(it.modified) : ''),
                })));
            }
            // O cursor sai do topo e vai para o primeiro item, a menos que a pessoa já tenha mexido
            if (TV.router.top() === layer) {
                const cur = TV.focus.current;
                if (!cur || !cur.isConnected || !layer.el.contains(cur) || !layer.touched) TV.focus.enter(layer, null);
            }
        }).catch((e) => {
            sub.textContent = '';
            grid.replaceWith(h('div', { class: 'tv-empty', text: e.message }));
        });

        layer.onKey = () => { layer.touched = true; return false; };
        if (path !== '') TV.recent.add({ path, name: fmt.baseName(path), is_dir: true, kind: 'folder' });
        return layer;
    }

    function crumbParts(path) {
        const parts = path ? path.split('/') : [];
        return [h('span', { text: fmt.folderLabel('') })].concat(parts.map((p) => h('span', { text: p })));
    }

    /** Abre uma pasta por cima da tela atual (Backspace volta para ela). */
    TV.openFolder = function (path) {
        path = String(path || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        const top = TV.router.top();
        if (top && top.name === 'folder' && top.path === path) return;
        TV.router.push(create(path));
    };

    /** Sobe uma pasta: se a de cima já está na pilha logo abaixo, volta para ela; senão troca a tela. */
    TV.goUp = function (path) {
        const parent = fmt.parentOf(path);
        const all = TV.router.all();
        const below = all[all.length - 2];
        if (below && below.name === 'folder' && below.path === parent) { TV.router.pop(); return; }
        const layer = create(parent);
        layer.lastKey = path;
        TV.router.replace(layer);
    };

    TV.folder = { create };
})();
