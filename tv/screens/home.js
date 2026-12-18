// tv/screens/home.js - Início: continuar assistindo, pastas favoritas, recentes deste aparelho e as pastas da raiz
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    // ---------------------------------------------------------------- recentes (por aparelho e workspace)
    const RKEY = 'kwx-tv-recent:' + (TV.BOOT.workspaceRoot || '');
    TV.recent = {
        list() {
            try { return JSON.parse(localStorage.getItem(RKEY) || '[]'); } catch (e) { return []; }
        },
        add(item) {
            if (!item || item.path == null || item.path === '') return;
            const keep = { path: item.path, name: item.name || fmt.baseName(item.path), is_dir: !!item.is_dir, kind: item.kind, ext: item.ext || '', thumb: !!item.thumb, modified: item.modified || 0, size: item.size || 0, t: Date.now() };
            const list = this.list().filter((x) => x.path !== item.path);
            list.unshift(keep);
            try { localStorage.setItem(RKEY, JSON.stringify(list.slice(0, 24))); } catch (e) { /* armazenamento cheio */ }
        },
        clear() { localStorage.removeItem(RKEY); },
    };

    function section(title, sub, body) {
        return h('section', { class: 'tv-section' }, h('h2', null, title, sub ? h('small', { text: sub }) : null), body);
    }
    const shelf = (tiles) => h('div', { class: 'tv-shelf' }, h('div', { class: 'tv-shelf-track' }, tiles));

    function create() {
        const content = h('div', { class: 'tv-content' });
        const scroll = h('div', { class: 'tv-scroll' }, content);
        const el = h('div', null, TV.header('home'), scroll);

        const contBox = h('div');
        const favBox = h('div');
        const recentBox = h('div');
        const rootBox = h('div');
        content.append(
            h('div', { class: 'tv-title-row' }, h('h1', { text: 'Início' }), h('span', { class: 'tv-sub', text: TV.BOOT.workspace || '' })),
            contBox, favBox, recentBox, rootBox);

        function renderFavorites() {
            TV.api.favorites().then((res) => {
                const favs = (res.favorites || []).filter((x) => x.exists);
                const tiles = favs.map((x) => TV.tile({ path: x.path, name: x.name, label: x.label, is_dir: true, kind: 'folder' }, { key: 'fav:' + x.path }));
                tiles.push(TV.tile({ path: '', name: 'Todas as pastas', is_dir: true, kind: 'folder' }, { key: 'fav:*', meta: fmt.folderLabel(''), summary: false }));
                favBox.replaceChildren(section('Pastas favoritas', favs.length ? '' : 'as favoritas do Explorer aparecem aqui', shelf(tiles)));
                restore();
            }).catch((e) => favBox.replaceChildren(h('div', { class: 'tv-note', text: 'Não foi possível carregar as favoritas: ' + e.message })));
        }

        // Vídeos que ficaram pela metade (guardado no servidor: vale para todos os aparelhos)
        function renderContinue() {
            TV.progress.changed = false;
            TV.progress.list().then((res) => {
                const list = (res.items || []).filter((x) => x.kind === 'video').slice(0, 20);
                if (!list.length) { contBox.replaceChildren(); restore(); return; }
                const tiles = list.map((x) => {
                    const t = TV.tile(x, { key: 'cont:' + x.path, meta: 'Parou em ' + TV.viewer.clock(x.pos) + (x.dur ? ' de ' + TV.viewer.clock(x.dur) : '') });
                    const th = t.querySelector('.tv-thumb');
                    if (th && x.dur) th.append(h('div', { class: 'tv-prog' }, h('div', { style: { width: Math.min(100, x.pos / x.dur * 100) + '%' } })));
                    return t;
                });
                contBox.replaceChildren(section('Continuar assistindo', '', shelf(tiles)));
                restore();
            }).catch(() => {});
        }

        function renderRecent() {
            const list = TV.recent.list();
            if (!list.length) { recentBox.replaceChildren(); return; }
            const tiles = list.map((x) => TV.tile(x, { key: 'rec:' + x.path, meta: x.is_dir ? fmt.parentOf(x.path) || fmt.folderLabel('') : fmt.date(Math.floor(x.t / 1000)) }));
            recentBox.replaceChildren(section('Recentes', 'neste aparelho', shelf(tiles)));
            restore();
        }

        function renderRoot() {
            TV.api.list('').then((res) => {
                if (!res.success) throw new Error(res.error || 'erro');
                const folders = res.items.filter((x) => x.is_dir).slice(0, 30);
                if (!folders.length) { rootBox.replaceChildren(); return; }
                rootBox.replaceChildren(section('Pastas em ' + fmt.folderLabel(''), res.items.length + ' itens', shelf(folders.map((x) => TV.tile(x, { key: 'root:' + x.path })))));
                restore();
            }).catch((e) => rootBox.replaceChildren(h('div', { class: 'tv-note', text: 'Não foi possível abrir a raiz: ' + e.message })));
        }

        // Quando os dados chegam depois do foco inicial, o cursor vai para o primeiro item (ou o lembrado)
        function restore() {
            // Sem a pessoa ter mexido no Início, o foco é sempre o primeiro item, na ordem final das prateleiras
            if (!layer.touched) { layer.lastKey = null; layer.lastFocus = null; }
            if (TV.router.top() !== layer) return;
            if (!layer.touched) { TV.focus.enter(layer, null); return; }
            const cur = TV.focus.current;
            if (cur && cur.isConnected && layer.el.contains(cur)) return;
            if (cur && cur.dataset.fkey) layer.lastKey = cur.dataset.fkey;
            TV.focus.enter(layer, null);
        }

        const layer = {
            name: 'home', el,
            hints: [
                { k: '← → ↑ ↓', label: 'Navegar' }, { k: 'Enter', p: 'A', label: 'Abrir' },
                { k: 'M', p: 'Start', label: 'Locais' }, { k: '?', label: 'Atalhos' }, { k: 'Backspace', p: 'B', label: 'Sair' },
            ],
            first: () => el.querySelector('.tv-scroll .tv-f') || null,
            onKey() { layer.touched = true; return false; },
            // Voltando de um vídeo, a prateleira "Continuar assistindo" e os recentes mudaram
            onShow() { if (TV.progress.changed) { renderContinue(); renderRecent(); } },
            refresh() { renderRecent(); renderContinue(); TV.api.forget('fav'); renderFavorites(); },
        };
        renderContinue();
        renderFavorites();
        renderRecent();
        renderRoot();
        return layer;
    }

    TV.home = { create };
})();
