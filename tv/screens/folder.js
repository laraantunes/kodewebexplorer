// tv/screens/folder.js - Uma pasta: grade ou lista virtualizadas (só desenha o que está na tela), filtro por tipo,
// ordenação, pular para a letra, marcar itens e ações com Enter segurado.
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    const FILTERS = [
        ['all', 'Tudo', () => true],
        ['folder', 'Pastas', (x) => x.is_dir],
        ['image', 'Fotos', (x) => x.kind === 'image'],
        ['video', 'Vídeos', (x) => x.kind === 'video'],
        ['audio', 'Músicas', (x) => x.kind === 'audio'],
        ['docs', 'Documentos', (x) => x.kind === 'pdf' || x.kind === 'doc' || x.kind === 'text'],
        ['other', 'Outros', (x) => !x.is_dir && x.kind === 'other'],
    ];
    const SORTS = [['name', 'Nome'], ['recent', 'Mais recentes'], ['size', 'Tamanho'], ['kind', 'Tipo']];
    const KIND_ORDER = { folder: 0, image: 1, video: 2, audio: 3, pdf: 4, doc: 5, text: 6, other: 7 };
    const BUFFER_ROWS = 3;
    const ord = (k) => (k in KIND_ORDER ? KIND_ORDER[k] : 9);

    const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
    const pref = {
        get view() { return localStorage.getItem('kwx-tv-view') === 'list' ? 'list' : 'grid'; },
        set view(v) { localStorage.setItem('kwx-tv-view', v); },
        get sort() { const s = localStorage.getItem('kwx-tv-sort'); return SORTS.some((x) => x[0] === s) ? s : 'name'; },
        set sort(v) { localStorage.setItem('kwx-tv-sort', v); },
    };

    function sortItems(list, by) {
        const out = list.slice();
        out.sort((a, b) => {
            if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
            let d = 0;
            if (by === 'recent') d = (b.modified || 0) - (a.modified || 0);
            else if (by === 'size') d = (b.size || 0) - (a.size || 0);
            else if (by === 'kind') d = ord(a.kind) - ord(b.kind) || String(a.ext).localeCompare(String(b.ext));
            return d || collator.compare(a.name, b.name);
        });
        return out;
    }

    function create(path, opts) {
        opts = opts || {};
        const st = {
            all: [], items: [], filter: 'all', sort: pref.sort, view: pref.view,
            marks: new Set(), loaded: false,
            cols: 1, rowH: 1, rowGap: 0, tileW: 0, tileH: 0, offTop: 0, rendered: new Map(),
        };

        // ------------------------------------------------------------ estrutura
        const title = h('h1', { text: fmt.folderLabel(path) });
        const sub = h('span', { class: 'tv-sub', text: 'Carregando…' });
        const tools = h('div', { class: 'tv-actions' });
        const crumbs = h('nav', { class: 'tv-crumbs is-nav', 'aria-label': 'Caminho' });
        const chips = h('div', { class: 'tv-chips' });
        const vwrap = h('div', { class: 'tv-vwrap' });
        const empty = h('div', { class: 'tv-empty', hidden: true });
        const content = h('div', { class: 'tv-content tv-folder' },
            h('div', { class: 'tv-title-row' }, title, sub, tools), crumbs, chips, vwrap, empty);
        const scroll = h('div', { class: 'tv-scroll' }, content);
        const rail = h('nav', { class: 'tv-rail tv-scroll', 'aria-label': 'Pular para a letra', hidden: true });
        const jump = h('div', { class: 'tv-jump', 'aria-hidden': 'true' });
        const barName = h('span', { class: 'tv-fbar-name' });
        const barMeta = h('span', { class: 'tv-fbar-meta' });
        const barRight = h('span', { class: 'tv-fbar-right' });
        const bar = h('div', { class: 'tv-fbar' }, barName, barMeta, barRight);
        const el = h('div', { class: 'tv-folder-layer' }, TV.header(path === '' ? 'all' : null),
            h('div', { class: 'tv-folder-body' }, scroll, rail, jump), bar);

        const layer = {
            name: 'folder', path, el, upOnBack: !!opts.upOnBack,
            hints: [
                { k: '← → ↑ ↓', label: 'Navegar' }, { k: 'Enter', p: 'A', label: 'Abrir' },
                { k: 'Enter segurado', p: 'Y', label: 'Ações' }, { k: 'Espaço', p: 'X', label: 'Marcar' },
                { k: 'A–Z', label: 'Letra' }, { k: 'Backspace', p: 'B', label: 'Voltar' },
            ],
            first: () => {
                if (!st.loaded) return null;
                const i = layer.lastKey ? st.items.findIndex((x) => x.path === layer.lastKey) : -1;
                if (st.items.length) return focusIndex(Math.max(0, i), { instant: true, noFocus: true });
                return tools.querySelector('.tv-f');
            },
            onKey, onFocus: updateBar,
            onShow() { requestAnimationFrame(() => { if (TV.router.top() === layer) layout(); }); },
            onBack() {
                if (st.marks.size) { clearMarks(); return true; }
                // Aberta direto numa subpasta (vinda do Explorer): Backspace sobe uma pasta
                if (layer.upOnBack && path !== '') { TV.goUp(path); return true; }
                return false;
            },
            destroy() { ro && ro.disconnect(); scroll.removeEventListener('scroll', onScroll); },
            /** Os arquivos na ordem da tela (com o filtro e a ordenação atuais), para os visualizadores. */
            siblings: () => st.items.filter((x) => !x.is_dir),
            refreshItem(item) { const e = st.rendered.get(st.items.indexOf(item)); if (e) e.classList.toggle('is-marked', st.marks.has(item.path)); },
        };

        // ------------------------------------------------------------ barra de ferramentas
        const btnView = f(h('button', { class: 'tv-btn' }), { act: () => setView(st.view === 'grid' ? 'list' : 'grid'), key: 'tool:view' });
        const btnSort = f(h('button', { class: 'tv-btn' }), { act: () => cycleSort(1), side: (d) => cycleSort(d), key: 'tool:sort' });
        tools.append(btnView, btnSort);
        if (path !== '') tools.append(f(h('button', { class: 'tv-btn' }, TV.icon('up'), 'Pasta acima'), { act: () => TV.goUp(path), key: 'tool:up' }));
        function paintTools() {
            btnView.replaceChildren(TV.icon(st.view === 'grid' ? 'text' : 'grid'), st.view === 'grid' ? 'Ver em lista' : 'Ver em grade');
            btnSort.replaceChildren('Ordenar: ' + SORTS.find((s) => s[0] === st.sort)[1]);
        }

        // Caminho clicável: cada parte leva àquela pasta
        const parts = path ? path.split('/') : [];
        crumbs.append(...[''].concat(parts.map((_, i) => parts.slice(0, i + 1).join('/'))).map((p, i, arr) => {
            const last = i === arr.length - 1;
            const b = f(h('button', { class: 'tv-crumb' + (last ? ' is-here' : ''), text: fmt.folderLabel(p) }), { act: () => { if (!last) TV.goToFolder(p); }, key: 'crumb:' + p });
            return b;
        }));

        function paintChips() {
            const counts = {};
            FILTERS.forEach(([k, , test]) => { counts[k] = st.all.filter(test).length; });
            chips.replaceChildren(...FILTERS.filter(([k]) => k === 'all' || counts[k] > 0).map(([k, label]) =>
                f(h('button', { class: 'tv-chip' + (st.filter === k ? ' is-on' : '') }, label, h('span', { class: 'tv-chip-n', text: counts[k].toLocaleString('pt-BR') })),
                    { act: () => setFilter(k), key: 'flt:' + k })));
            chips.hidden = st.all.length === 0;
        }

        // ------------------------------------------------------------ dados
        function apply(keepPath) {
            const test = FILTERS.find((x) => x[0] === st.filter)[2];
            st.items = sortItems(st.all.filter(test), st.sort);
            const dirs = st.all.filter((x) => x.is_dir).length;
            sub.textContent = st.all.length ? [dirs ? fmt.plural(dirs, 'folder') : '', st.all.length - dirs ? fmt.plural(st.all.length - dirs, 'other') : ''].filter(Boolean).join(' · ') : '';
            empty.hidden = st.items.length > 0;
            empty.textContent = st.all.length ? 'Nada deste tipo nesta pasta.' : 'Esta pasta está vazia.';
            paintTools();
            paintChips();
            paintRail();
            layout(true);
            if (keepPath) {
                const i = st.items.findIndex((x) => x.path === keepPath);
                if (i >= 0) focusIndex(i, { instant: true });
            }
        }

        function setFilter(k, inGrid) {
            if (st.filter === k) return;
            st.filter = k;
            apply();
            // Pelo chip, o foco continua nele; por [ e ] (LB e RB), vai para o primeiro item
            const chip = chips.querySelector('[data-fkey="flt:' + k + '"]');
            if (inGrid && st.items.length) focusIndex(0, { instant: true });
            else if (chip) TV.focus.set(chip, { instant: true });
        }
        function cycleSort(d) {
            const i = SORTS.findIndex((s) => s[0] === st.sort);
            st.sort = pref.sort = SORTS[(i + d + SORTS.length) % SORTS.length][0];
            apply();
            TV.focus.set(btnSort, { instant: true });
        }
        function setView(v) {
            const cur = currentIndex();
            st.view = pref.view = v;
            apply();
            TV.focus.set(btnView, { instant: true });
            if (cur >= 0) layer.lastKey = st.items[cur] && st.items[cur].path;
        }

        // ------------------------------------------------------------ virtualização
        function measure() {
            const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
            const W = vwrap.clientWidth;
            const narrow = window.innerWidth <= 720;
            if (st.view === 'grid') {
                const gap = (narrow ? 0.85 : 1.25) * rem, minW = (narrow ? 9.5 : 12.5) * rem;
                st.cols = Math.max(1, Math.floor((W + gap) / (minW + gap)));
                st.tileW = (W - gap * (st.cols - 1)) / st.cols;
                st.tileH = st.tileW * 10 / 16 + 3.1 * rem;
                st.rowGap = (narrow ? 1.1 : 1.6) * rem;
                st.colGap = gap;
            } else {
                st.cols = 1;
                st.tileW = W;
                st.tileH = 3.6 * rem;
                st.rowGap = 0.35 * rem;
                st.colGap = 0;
            }
            st.rowH = st.tileH + st.rowGap;
        }

        function layout(rebuild) {
            if (!st.loaded || !vwrap.clientWidth) return;
            const prevCols = st.cols, prevRowH = st.rowH, prevView = vwrap.dataset.view;
            measure();
            vwrap.dataset.view = st.view;
            const rows = Math.ceil(st.items.length / st.cols);
            vwrap.style.height = Math.max(0, rows * st.rowH - st.rowGap) + 'px';
            if (rebuild || prevCols !== st.cols || prevRowH !== st.rowH || prevView !== st.view) clearRendered();
            render();
            const cur = TV.focus.current;
            if (cur && cur.dataset.idx != null && !cur.isConnected && TV.router.top() === layer) {
                focusIndex(Number(cur.dataset.idx), { instant: true });
            }
            TV.focus.place(false);
        }

        function clearRendered() {
            st.rendered.forEach((e) => dropEl(e));
            st.rendered.clear();
        }
        function dropEl(e) {
            e.remove();
            const th = e.querySelector('.tv-thumb');
            if (th) TV.lazy.drop(th);
            TV.lazy.drop(e);
        }

        function render(atTop) {
            if (!st.loaded) return;
            st.offTop = vwrap.offsetTop;
            const top = (atTop != null ? atTop : scroll.scrollTop) - st.offTop;
            const rows = Math.ceil(st.items.length / st.cols);
            const r0 = Math.max(0, Math.floor(top / st.rowH) - BUFFER_ROWS);
            const r1 = Math.min(rows - 1, Math.ceil((top + scroll.clientHeight) / st.rowH) + BUFFER_ROWS);
            const from = r0 * st.cols, to = Math.min(st.items.length, (r1 + 1) * st.cols);
            // Junta o que já estava desenhado com o que a rolagem pedida vai mostrar
            const keep = new Set();
            for (let i = from; i < to; i++) keep.add(i);
            if (atTop != null) {
                const t2 = scroll.scrollTop - st.offTop;
                const a = Math.max(0, Math.floor(t2 / st.rowH) - 1) * st.cols, b = Math.min(st.items.length, (Math.ceil((t2 + scroll.clientHeight) / st.rowH) + 1) * st.cols);
                for (let i = a; i < b; i++) keep.add(i);
            }
            st.rendered.forEach((e, i) => { if (!keep.has(i) && e !== TV.focus.current) { dropEl(e); st.rendered.delete(i); } });
            const frag = document.createDocumentFragment();
            keep.forEach((i) => { if (!st.rendered.has(i)) { const e = makeItem(i); st.rendered.set(i, e); frag.append(e); } });
            vwrap.append(frag);
        }

        function makeItem(i) {
            const item = st.items[i];
            const e = st.view === 'grid' ? TV.tile(item, {
                meta: item.is_dir ? null : fmt.size(item.size) + (item.modified ? ' · ' + fmt.date(item.modified) : ''),
                act: () => open(item), hold: () => TV.actions.forItem(item, ctx),
            }) : listRow(item);
            e.classList.add('tv-vitem');
            e.dataset.idx = i;
            e.classList.toggle('is-marked', st.marks.has(item.path));
            const r = Math.floor(i / st.cols), c = i % st.cols;
            e.style.transform = 'translate(' + (c * (st.tileW + st.colGap)) + 'px,' + (r * st.rowH) + 'px)';
            e.style.width = st.tileW + 'px';
            e.style.height = st.tileH + 'px';
            return e;
        }

        function listRow(item) {
            const ic = h('span', { class: 'tv-thumb tv-lthumb', dataset: { kind: item.kind } }, TV.icon(item.kind));
            if (item.thumb) TV.lazy.thumb(ic, TV.thumbUrl(item, 160));
            const meta = h('span', { class: 'tv-lcol is-size', text: item.is_dir ? '' : fmt.size(item.size) });
            const e = f(h('button', { class: 'tv-lrow' },
                ic,
                h('span', { class: 'tv-lname', text: item.name }),
                h('span', { class: 'tv-lcol is-kind', text: fmt.kindLabel(item.kind) + (item.ext ? ' · ' + item.ext.toUpperCase() : '') }),
                meta,
                h('span', { class: 'tv-lcol is-date', text: fmt.date(item.modified) })),
            { act: () => open(item), hold: () => TV.actions.forItem(item, ctx), key: item.path });
            e.dataset.ring = 'flat';
            if (item.is_dir) TV.lazy.summary(e, item.path, (s) => { meta.textContent = fmt.summaryText(s); });
            return e;
        }

        let raf = 0;
        function onScroll() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
        scroll.addEventListener('scroll', onScroll, { passive: true });
        const ro = 'ResizeObserver' in window ? new ResizeObserver(() => { if (!el.hidden) layout(); }) : null;
        if (ro) ro.observe(scroll);

        // ------------------------------------------------------------ foco por índice
        function currentIndex() {
            const cur = TV.focus.current;
            return cur && cur.dataset.idx != null && vwrap.contains(cur) ? Number(cur.dataset.idx) : -1;
        }

        /** Rola até o item (desenhando-o antes) e põe o cursor nele. */
        function focusIndex(i, o) {
            o = o || {};
            if (!st.items.length) return null;
            i = Math.max(0, Math.min(st.items.length - 1, i));
            const row = Math.floor(i / st.cols);
            st.offTop = vwrap.offsetTop;
            const rowTop = st.offTop + row * st.rowH, rowBottom = rowTop + st.tileH;
            const ch = scroll.clientHeight, m = Math.min(ch * 0.18, 120);
            let target = scroll.scrollTop;
            if (row === 0) target = 0;
            else if (rowTop < target + m) target = rowTop - m;
            else if (rowBottom > target + ch - m) target = rowBottom - ch + m;
            target = Math.max(0, Math.min(target, scroll.scrollHeight - ch));
            render(target);
            const e = st.rendered.get(i);
            if (!o.noFocus && e) TV.focus.set(e, { scroll: false, instant: o.instant });
            if (target !== scroll.scrollTop) scroll.scrollTo({ top: target, behavior: o.instant || document.documentElement.classList.contains('tv-rm') ? 'auto' : 'smooth' });
            return e;
        }

        function onKey(cmd, e) {
            layer.touched = true;
            const i = currentIndex();
            const n = st.items.length, C = st.cols;
            if (cmd === 'letter' || (cmd === 'info' && e)) { jumpTo(e.key); return true; }
            if (cmd === 'mark') { if (i >= 0) toggleMark(st.items[i]); return true; }
            if (cmd === 'prev' || cmd === 'next') {
                const avail = Array.from(chips.querySelectorAll('.tv-chip')).map((c) => c.dataset.fkey.slice(4));
                const k = avail.indexOf(st.filter);
                setFilter(avail[(k + (cmd === 'next' ? 1 : -1) + avail.length) % avail.length], true);
                return true;
            }
            if (i < 0) return false;
            if (cmd === 'left') { if (i % C > 0) focusIndex(i - 1); return true; }
            if (cmd === 'right') {
                if (i % C < C - 1 && i + 1 < n) { focusIndex(i + 1); return true; }
                return !moveToRail();
            }
            if (cmd === 'up') { if (i - C >= 0) { focusIndex(i - C); return true; } return false; }
            if (cmd === 'down') {
                if (i + C < n) focusIndex(i + C);
                else if (Math.floor(i / C) < Math.floor((n - 1) / C)) focusIndex(n - 1);
                return true;
            }
            return false;
        }

        // ------------------------------------------------------------ letras
        function paintRail() {
            const letters = [];
            if (st.sort === 'name' && st.items.length > 24) {
                st.items.forEach((x) => { const ch = fold(x.name).charAt(0).toUpperCase(); if (ch && !letters.includes(ch)) letters.push(ch); });
            }
            letters.sort((a, b) => collator.compare(a, b));
            rail.hidden = letters.length < 2;
            content.classList.toggle('has-rail', !rail.hidden);
            rail.replaceChildren(...letters.map((ch) => {
                const b = f(h('button', { class: 'tv-rail-l', text: ch }), { act: () => jumpTo(ch, true), key: 'rail:' + ch });
                b.dataset.ring = 'flat';
                return b;
            }));
        }
        function moveToRail() {
            if (rail.hidden) return false;
            const cur = TV.focus.current;
            const btns = Array.from(rail.querySelectorAll('.tv-f'));
            if (!btns.length) return false;
            const want = cur ? fold(st.items[Number(cur.dataset.idx)].name).charAt(0).toUpperCase() : '';
            TV.focus.set(btns.find((b) => b.textContent === want) || btns[0]);
            return true;
        }
        let jumpTimer = 0;
        function jumpTo(key, fromRail) {
            const ch = fold(key).charAt(0);
            if (!ch) return;
            const n = st.items.length;
            const start = fromRail ? -1 : currentIndex();
            let found = -1;
            for (let k = 1; k <= n; k++) {
                const j = (start + k + n) % n;
                if (fold(st.items[j].name).charAt(0) === ch) { found = j; break; }
            }
            jump.textContent = ch.toUpperCase();
            jump.classList.add('on');
            clearTimeout(jumpTimer);
            jumpTimer = setTimeout(() => jump.classList.remove('on'), 650);
            if (found < 0) { TV.toast('Nada começa com “' + ch.toUpperCase() + '” aqui.'); return; }
            focusIndex(found);
        }

        // ------------------------------------------------------------ marcar
        function toggleMark(item) {
            if (st.marks.has(item.path)) st.marks.delete(item.path); else st.marks.add(item.path);
            layer.refreshItem(item);
            updateBar(TV.focus.current);
        }
        function clearMarks() {
            const had = Array.from(st.marks);
            st.marks.clear();
            had.forEach((p) => { const it = st.items.find((x) => x.path === p); if (it) layer.refreshItem(it); });
            updateBar(TV.focus.current);
        }

        // ------------------------------------------------------------ barra inferior: o item focado ou as marcações
        function updateBar(cur) {
            if (st.marks.size) {
                barName.textContent = st.marks.size === 1 ? '1 item marcado' : st.marks.size + ' itens marcados';
                barName.classList.add('is-marks');
                barMeta.textContent = 'Enter segurado (ou Y) abre as ações dos marcados. Backspace limpa a marcação.';
                barRight.textContent = '';
                return;
            }
            barName.classList.remove('is-marks');
            const i = cur && cur.dataset && cur.dataset.idx != null ? Number(cur.dataset.idx) : -1;
            const it = i >= 0 ? st.items[i] : null;
            if (!it) { barName.textContent = fmt.folderLabel(path); barMeta.textContent = sub.textContent; barRight.textContent = ''; return; }
            barName.textContent = it.name;
            barMeta.textContent = it.is_dir ? 'Pasta' : fmt.kindLabel(it.kind) + ' · ' + fmt.size(it.size) + (it.modified ? ' · ' + fmt.date(it.modified) : '');
            barRight.textContent = (i + 1).toLocaleString('pt-BR') + ' de ' + st.items.length.toLocaleString('pt-BR');
        }

        function open(item) {
            if (st.marks.size && !item.is_dir) { toggleMark(item); return; }
            layer.lastKey = item.path;
            TV.openItem(item);
        }

        // Contexto para o menu de ações
        const ctx = {
            path,
            marked: () => st.items.filter((x) => st.marks.has(x.path)),
            toggleMark, clearMarks,
            isMarked: (item) => st.marks.has(item.path),
            reload: () => { TV.api.forget('list:' + path); load(); },
        };
        layer.ctx = ctx;

        function load() {
            TV.api.list(path).then((res) => {
                if (!res.success) throw new Error(res.error || 'Pasta não encontrada.');
                st.all = res.items;
                st.loaded = true;
                const keep = TV.focus.current && TV.focus.current.dataset.idx != null ? st.items[Number(TV.focus.current.dataset.idx)] : null;
                apply(keep && keep.path);
                updateBar(TV.focus.current);
                if (TV.router.top() === layer && !layer.touched) TV.focus.enter(layer, null);
            }).catch((e) => {
                sub.textContent = '';
                chips.hidden = true;
                empty.hidden = false;
                empty.textContent = e.message;
            });
        }

        paintTools();
        load();
        if (path !== '') TV.recent.add({ path, name: fmt.baseName(path), is_dir: true, kind: 'folder' });
        return layer;
    }

    function normalize(p) { return String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''); }

    /** Abre uma pasta por cima da tela atual (Backspace volta para ela). */
    TV.openFolder = function (path, opts) {
        path = normalize(path);
        const top = TV.router.top();
        if (top && top.name === 'folder' && top.path === path) return;
        TV.router.push(create(path, opts));
    };

    /** Vai para uma pasta do caminho: se ela está na pilha, volta até ela; senão troca a tela atual. */
    TV.goToFolder = function (path, focusKey) {
        path = normalize(path);
        const all = TV.router.all();
        const idx = all.map((l) => l.name === 'folder' && l.path === path).lastIndexOf(true);
        if (idx >= 0) {
            while (TV.router.all().length - 1 > idx) TV.router.pop();
            return;
        }
        const top = TV.router.top();
        const layer = create(path, { upOnBack: top && top.upOnBack });
        layer.lastKey = focusKey || null;
        TV.router.replace(layer);
    };

    /** Sobe uma pasta, deixando o cursor na pasta de onde se veio. */
    TV.goUp = function (path) {
        const parent = fmt.parentOf(path);
        const all = TV.router.all();
        const below = all[all.length - 2];
        if (below && below.name === 'folder' && below.path === parent) { below.lastKey = path; below.lastFocus = null; TV.router.pop(); return; }
        TV.goToFolder(parent, path);
    };

    TV.folder = { create };
})();
