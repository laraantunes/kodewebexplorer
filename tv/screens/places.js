// tv/screens/places.js - Locais: menu lateral com destinos, favoritas, telas do Explorer e ajustes do Modo TV
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    // ---------------------------------------------------------------- ajustes deste aparelho
    const SIZES = [['Normal', 1], ['Grande', 1.2], ['Enorme', 1.45]];
    const SLIDES = [3, 5, 10];
    const read = (k, d) => { const v = parseInt(localStorage.getItem(k), 10); return isNaN(v) ? d : v; };
    TV.settings = {
        get size() { return Math.min(SIZES.length - 1, Math.max(0, read('kwx-tv-size', 0))); },
        set size(i) { localStorage.setItem('kwx-tv-size', String(i)); TV.settings.apply(); },
        get slide() { return SLIDES.includes(read('kwx-tv-slide', 5)) ? read('kwx-tv-slide', 5) : 5; },
        set slide(s) { localStorage.setItem('kwx-tv-slide', String(s)); },
        apply() { document.documentElement.style.setProperty('--tv-scale', String(SIZES[TV.settings.size][1])); requestAnimationFrame(() => {
            // Com tudo maior, o item focado pode ter saído da área visível
            const cur = TV.focus.current;
            if (cur && cur.isConnected) TV.focus.reveal(cur, true);
            TV.focus.place(false);
        }); },
    };
    TV.settings.apply();

    let layer = null;

    function close() { if (layer && TV.router.top() === layer) TV.router.pop(); }

    /** Fecha a gaveta e só então abre o destino (o Voltar do destino volta para onde a pessoa estava). */
    const go = (fn) => () => { close(); fn(); };

    function open() {
        if (layer && TV.router.all().includes(layer)) { if (TV.router.top() !== layer) return; close(); return; }
        const list = h('div', { class: 'tv-scroll' });
        const drawer = h('aside', { class: 'tv-drawer', 'aria-label': 'Locais' }, list);
        const el = h('div', null, h('div', { class: 'tv-backdrop', onclick: close }), drawer);
        const vals = {};

        const item = (key, label, dot, act, o) => {
            o = o || {};
            const val = h('span', { class: 'tv-place-val', text: o.value || '' });
            vals[key] = val;
            const btn = f(h('button', { class: 'tv-place' + (o.side ? ' is-cycle' : '') },
                h('span', { class: 'tv-place-label' }, h('span', { class: 'tv-dot', style: { background: dot } }), h('span', { text: label })), val),
            { act, side: o.side, key });
            btn.dataset.ring = 'flat';
            return btn;
        };
        const group = (label) => h('div', { class: 'tv-group', text: label });
        const favBox = h('div');

        const sizeItem = item('size', 'Tamanho da interface', '#F9A8D4', () => cycleSize(1), { value: SIZES[TV.settings.size][0], side: (d) => cycleSize(d) });
        const slideItem = item('slide', 'Tempo da apresentação', '#F9A8D4', () => cycleSlide(1), { value: TV.settings.slide + ' s', side: (d) => cycleSlide(d) });
        function cycleSize(d) {
            TV.settings.size = (TV.settings.size + d + SIZES.length) % SIZES.length;
            vals.size.textContent = SIZES[TV.settings.size][0];
        }
        function cycleSlide(d) {
            const i = SLIDES.indexOf(TV.settings.slide);
            TV.settings.slide = SLIDES[(i + d + SLIDES.length) % SLIDES.length];
            vals.slide.textContent = TV.settings.slide + ' s';
        }

        const now = TV.player && TV.player.item;
        list.append(...[
            h('div', { class: 'tv-drawer-title' }, TV.icon('menu'), 'Locais'),
            now ? group('Música') : null,
            now ? item('now', 'Tocando agora', '#86EFAC', go(() => TV.player.openNowPlaying()), { value: now.name }) : null,
            group('Ir para'),
            item('home', 'Início', '#A78BFA', go(() => TV.router.home())),
            item('all', 'Todas as pastas', '#A78BFA', go(() => TV.openFolder('')), { value: fmt.folderLabel('') }),
            group('Favoritas'),
            favBox,
            group('Explorer'),
            item('links', 'Links compartilhados', '#C4B5FD', go(() => TV.lists.links())),
            item('trash', 'Lixeira', '#C4B5FD', go(() => TV.lists.trash())),
            item('ws', 'Workspace', '#C4B5FD', go(() => TV.lists.workspaces()), { value: fmt.folderLabel('') }),
            group('Modo TV'),
            sizeItem, slideItem,
            item('help', 'Atalhos do teclado e do controle', '#F9A8D4', go(() => TV.help.open()), { value: '?' }),
            item('exit', 'Sair do Modo TV', '#FCA5A5', () => TV.exit(), { value: 'Explorer' })].filter(Boolean));

        // Valores que dependem do servidor chegam depois, sem mexer no foco
        TV.api.favorites().then((res) => {
            const favs = (res.favorites || []).filter((x) => x.exists);
            favBox.replaceChildren(...(favs.length
                ? favs.map((x) => {
                    const b = item('fav:' + x.path, x.label, '#FDE68A', go(() => TV.openFolder(x.path)));
                    TV.lazy.summary(b, x.path, (s) => { vals['fav:' + x.path].textContent = fmt.summaryText(s); });
                    return b;
                })
                : [h('div', { class: 'tv-group', style: { textTransform: 'none', letterSpacing: '0', fontWeight: '500' }, text: 'Nenhuma pasta favorita' })]));
            TV.focus.place(false);
        }).catch(() => {});
        TV.api.shares().then((res) => {
            const active = (res.items || []).filter((x) => !x.expired).length;
            vals.links.textContent = active ? (active === 1 ? '1 ativo' : active + ' ativos') : 'nenhum';
        }).catch(() => {});
        TV.api.trash().then((res) => {
            const n = (res.items || []).length;
            vals.trash.textContent = n ? (n === 1 ? '1 item' : n + ' itens') : 'vazia';
        }).catch(() => {});

        layer = {
            name: 'places', overlay: true, el,
            hints: [{ k: '↑ ↓', label: 'Escolher' }, { k: 'Enter', p: 'A', label: 'Ir' }, { k: '← →', label: 'Trocar valor' }, { k: 'Backspace', p: 'B', label: 'Fechar' }],
            first: () => list.querySelector('.tv-f'),
            onKey(cmd) {
                const cur = TV.focus.current;
                if (cmd === 'menu') { close(); return true; }
                // ← fecha (a não ser num valor que alterna); → num item comum não faz nada
                if (cmd === 'left' && !(cur && cur.tvSide)) { close(); return true; }
                if (cmd === 'right' && !(cur && cur.tvSide)) return true;
                return false;
            },
            destroy() { layer = null; },
        };
        TV.router.push(layer);
    }

    TV.places = { open, close, toggle: open };
})();
