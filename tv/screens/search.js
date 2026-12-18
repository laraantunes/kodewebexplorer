// tv/screens/search.js - Busca: teclado na tela (setas + Enter) ou o teclado do computador, resultados em grade.
// Backspace apaga uma letra; com o campo vazio, fecha a busca. Sem acento e sem maiúsculas: "ferias" acha "Férias".
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;
    const MIN_CHARS = 2;
    const DEBOUNCE_MS = 400;
    const MAX_RESULTS = 250;
    const RKEY = 'kwx-tv-searches:' + (TV.BOOT.workspaceRoot || '');

    const KEYS = 'abcdefghijklmnopqrstuvwxyz1234567890'.split('');
    const FILTERS = [
        ['all', 'Tudo', () => true],
        ['folder', 'Pastas', (x) => x.is_dir],
        ['image', 'Fotos', (x) => x.kind === 'image'],
        ['video', 'Vídeos', (x) => x.kind === 'video'],
        ['audio', 'Músicas', (x) => x.kind === 'audio'],
        ['docs', 'Documentos', (x) => x.kind === 'pdf' || x.kind === 'doc' || x.kind === 'text'],
        ['other', 'Outros', (x) => !x.is_dir && x.kind === 'other'],
    ];

    const recent = {
        list() { try { return JSON.parse(localStorage.getItem(RKEY) || '[]'); } catch (e) { return []; } },
        add(q) {
            q = q.trim();
            if (q.length < MIN_CHARS) return;
            const list = recent.list().filter((x) => x.toLowerCase() !== q.toLowerCase());
            list.unshift(q);
            try { localStorage.setItem(RKEY, JSON.stringify(list.slice(0, 8))); } catch (e) { /* cheio */ }
        },
    };

    /** Pasta de onde a busca foi aberta (a pasta na tela, ou a do arquivo aberto). */
    function scopeFromScreen() {
        const top = TV.router.top();
        if (!top) return '';
        if (top.name === 'folder') return top.path;
        if (top.name === 'viewer' || top.name === 'item') return fmt.parentOf(top.path);
        return '';
    }

    function open() {
        const existing = TV.router.find((l) => l.name === 'search');
        if (existing) { while (TV.router.top() !== existing) TV.router.pop(); return; }
        TV.router.push(create(scopeFromScreen()));
    }

    function create(folder) {
        const st = { q: '', scope: folder ? 'current' : 'all', filter: 'all', results: [], seq: 0, timer: 0, ctl: null, busy: false, lastKey: null };

        // ------------------------------------------------------------ teclado na tela
        const qText = h('span', { class: 'tv-sq-text' });
        const qBox = h('div', { class: 'tv-sq' }, TV.icon('search'), qText, h('span', { class: 'tv-sq-caret' }));
        const key = (label, act, cls, fkey) => {
            const b = f(h('button', { class: 'tv-key' + (cls ? ' ' + cls : ''), text: label }), { act, key: fkey });
            b.dataset.ringPad = '2';
            return b;
        };
        const kb = h('div', { class: 'tv-kb' },
            KEYS.map((c) => key(c, () => type(c), null, 'k:' + c)),
            key('Espaço', () => type(' '), 'is-wide', 'k:space'),
            key('Apagar', () => erase(), 'is-wide is-soft', 'k:del'),
            key('Limpar', () => setQuery(''), 'is-wide is-soft', 'k:clear'));
        const left = h('div', { class: 'tv-sleft tv-scroll' }, qBox, kb,
            h('p', { class: 'tv-small', text: 'O teclado do computador também digita. Backspace apaga; com o campo vazio, fecha a busca.' }));

        // ------------------------------------------------------------ resultados
        const status = h('span', { class: 'tv-sub' });
        const chips = h('div', { class: 'tv-chips' });
        const grid = h('div', { class: 'tv-grid tv-sgrid' });
        const note = h('div', { class: 'tv-empty', hidden: true });
        const recentBox = h('div', { class: 'tv-rows tv-srecent' });
        const content = h('div', { class: 'tv-content' },
            h('div', { class: 'tv-title-row' }, h('h1', { text: 'Buscar' }), status), chips, recentBox, note, grid);
        const right = h('div', { class: 'tv-scroll tv-sright' }, content);
        const el = h('div', { class: 'tv-search' }, TV.header(null), h('div', { class: 'tv-sbody' }, left, right));

        const layer = {
            name: 'search', el, wantsText: true,
            hints: [
                { k: '← → ↑ ↓', label: 'Navegar' }, { k: 'Enter', p: 'A', label: 'Digitar / abrir' },
                { k: 'Letras', label: 'Digitar' }, { k: 'Backspace', p: 'B', label: 'Apagar / fechar' },
            ],
            first: () => kb.querySelector('[data-fkey="k:a"]'),
            onKey,
            destroy() { clearTimeout(st.timer); if (st.ctl) st.ctl.abort(); },
        };

        // ------------------------------------------------------------ digitar
        function type(c) { setQuery(st.q + c); }
        function erase() { setQuery(st.q.slice(0, -1)); }
        function setQuery(q) {
            st.q = q.replace(/\s{2,}/g, ' ').slice(0, 80);
            qText.textContent = st.q;
            qBox.classList.toggle('is-empty', !st.q);
            clearTimeout(st.timer);
            if (st.q.trim().length < MIN_CHARS) {
                if (st.ctl) st.ctl.abort();
                st.results = [];
                st.busy = false;
                paint();
                return;
            }
            st.busy = true;
            paintStatus();
            st.timer = setTimeout(run, DEBOUNCE_MS);
        }

        async function run() {
            const q = st.q.trim();
            const seq = ++st.seq;
            if (st.ctl) st.ctl.abort();
            const ctl = st.ctl = new AbortController();
            st.busy = true;
            paintStatus();
            try {
                const url = new URL('api/search.php', location.href);
                url.searchParams.set('query', q);
                url.searchParams.set('scope', st.scope === 'current' && folder ? 'current' : 'all');
                url.searchParams.set('current_path', folder);
                const res = await fetch(url, { credentials: 'same-origin', signal: ctl.signal }).then((r) => r.json());
                if (seq !== st.seq) return;
                if (res && res.redirect && res.error === 'Unauthorized') { location.href = res.redirect; return; }
                if (!res.success) throw new Error(res.error || 'Não foi possível buscar.');
                st.results = res.results.map((r) => ({
                    name: r.name, path: r.path, is_dir: !!r.is_dir, kind: r.kind || (r.is_dir ? 'folder' : 'other'),
                    ext: r.ext || '', size: r.size || 0, modified: r.mtime || 0, thumb: !!r.thumb, parent: r.parent_path || '',
                }));
                st.busy = false;
                paint();
            } catch (e) {
                if (e.name === 'AbortError' || seq !== st.seq) return;
                st.busy = false;
                st.results = [];
                paint(e.message);
            }
        }

        // ------------------------------------------------------------ desenhar
        function paintStatus(err) {
            if (err) { status.textContent = err; return; }
            if (st.q.trim().length < MIN_CHARS) { status.textContent = st.q ? 'Digite pelo menos ' + MIN_CHARS + ' letras' : ''; return; }
            if (st.busy) { status.textContent = 'Buscando “' + st.q.trim() + '”…'; return; }
            const n = st.results.length;
            status.textContent = n >= MAX_RESULTS ? 'Mais de ' + MAX_RESULTS + ' resultados: refine a busca'
                : n ? (n === 1 ? '1 resultado' : n.toLocaleString('pt-BR') + ' resultados') : 'Nada encontrado';
        }

        function paintChips() {
            const items = [];
            if (folder) {
                items.push(chip('scope:current', 'Em ' + fmt.folderLabel(folder), st.scope === 'current', () => setScope('current')));
                items.push(chip('scope:all', 'Em tudo', st.scope === 'all', () => setScope('all')));
            }
            if (st.results.length) {
                const counts = {};
                FILTERS.forEach(([k, , test]) => { counts[k] = st.results.filter(test).length; });
                if (items.length) items.push(h('span', { class: 'tv-chip-sep' }));
                FILTERS.filter(([k]) => k === 'all' || counts[k] > 0).forEach(([k, label]) => {
                    items.push(chip('flt:' + k, label, st.filter === k, () => setFilter(k), counts[k]));
                });
            }
            chips.replaceChildren(...items);
            chips.hidden = !items.length;
        }
        function chip(fkey, label, on, act, n) {
            return f(h('button', { class: 'tv-chip' + (on ? ' is-on' : '') }, label, n != null ? h('span', { class: 'tv-chip-n', text: n.toLocaleString('pt-BR') }) : null), { act, key: fkey });
        }

        function paint(err) {
            const keepKey = TV.focus.current && right.contains(TV.focus.current) ? TV.focus.current.dataset.fkey : null;
            paintStatus(err);
            paintChips();
            const test = (FILTERS.find((x) => x[0] === st.filter) || FILTERS[0])[2];
            const list = st.results.filter(test);
            if (!list.length && st.filter !== 'all' && st.results.length) { st.filter = 'all'; paint(err); return; }
            grid.replaceChildren(...list.map((x) => TV.tile(x, {
                key: 'r:' + x.path,
                meta: x.is_dir ? 'Pasta em ' + fmt.folderLabel(x.parent) : fmt.folderLabel(x.parent),
                act: () => { recent.add(st.q); TV.openItem(x); },
            })));
            // Campo vazio: as buscas recentes
            const showRecent = !st.q;
            const rec = showRecent ? recent.list() : [];
            recentBox.replaceChildren(...(rec.length ? [h('h2', { class: 'tv-srecent-title', text: 'Buscas recentes' })].concat(rec.map((q, i) => {
                const b = f(h('button', { class: 'tv-row' }, h('span', { class: 'tv-row-ic' }, TV.icon('clock')), h('span', { class: 'tv-row-main' }, h('span', { class: 'tv-row-title', text: q }))),
                    { act: () => setQuery(q), key: 'rec:' + i });
                b.dataset.ring = 'flat';
                return b;
            })) : []));
            recentBox.hidden = !rec.length;
            note.hidden = !(showRecent && !rec.length);
            note.textContent = folder
                ? 'Digite o nome de um arquivo ou pasta. A busca começa em “' + fmt.folderLabel(folder) + '” e inclui as subpastas.'
                : 'Digite o nome de um arquivo ou pasta. A busca olha o workspace inteiro.';
            // O cursor que estava nos resultados continua lá (ou vai para o teclado)
            if (keepKey && TV.router.top() === layer) {
                const again = right.querySelector('.tv-f[data-fkey="' + CSS.escape(keepKey) + '"]') || grid.querySelector('.tv-f') || chips.querySelector('.tv-f');
                TV.focus.set(again || lastKeyEl());
            }
            TV.focus.place(false);
        }

        function setScope(s) {
            if (st.scope === s) return;
            st.scope = s;
            st.filter = 'all';
            // Os resultados do outro escopo saem da tela enquanto a busca nova roda
            if (st.q.trim().length >= MIN_CHARS) { st.results = []; st.busy = true; paint(); run(); } else paintChips();
        }
        function setFilter(k) { st.filter = k; paint(); }

        // ------------------------------------------------------------ teclas
        function lastKeyEl() { return (st.lastKey && st.lastKey.isConnected && st.lastKey) || kb.querySelector('[data-fkey="k:a"]'); }
        layer.onFocus = (cur) => { if (kb.contains(cur)) st.lastKey = cur; };

        function onKey(cmd, e) {
            // O teclado do computador digita direto (letras, números, espaço, ponto...)
            if (e && e.type === 'keydown' && e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                type(e.key);
                return true;
            }
            if (cmd === 'back') {
                if (e && e.key === 'Escape') { TV.router.pop(layer); return true; }
                const cur = TV.focus.current;
                // Nos resultados, Backspace volta para o teclado
                if (cur && right.contains(cur)) { TV.focus.set(lastKeyEl()); return true; }
                if (st.q) erase(); else TV.router.pop(layer);
                return true;
            }
            if (cmd === 'search') { TV.router.pop(layer); return true; }
            if (cmd === 'prev' || cmd === 'next') {
                if (!st.results.length) return true;
                const avail = Array.from(chips.querySelectorAll('[data-fkey^="flt:"]')).map((c) => c.dataset.fkey.slice(4));
                const k = avail.indexOf(st.filter);
                setFilter(avail[(k + (cmd === 'next' ? 1 : -1) + avail.length) % avail.length]);
                return true;
            }
            return false;
        }

        setQuery('');
        return layer;
    }

    TV.openSearch = open;
    TV.search = { open, recent };
})();
