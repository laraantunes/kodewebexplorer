// tv/core/ui.js - Elementos, ícones, textos e pequenos componentes do Modo TV
(function () {
    const TV = window.TV = window.TV || {};
    const BOOT = window.TV_BOOT || {};

    /** h('button', {class, text, onclick...}, ...filhos): cria elementos sem innerHTML (nomes de arquivo nunca viram HTML). */
    function h(tag, props, ...kids) {
        const el = document.createElement(tag);
        if (props) {
            for (const k in props) {
                const v = props[k];
                if (v == null || v === false) continue;
                if (k === 'class') el.className = v;
                else if (k === 'text') el.textContent = v;
                else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
                else if (k === 'dataset') Object.assign(el.dataset, v);
                else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
                else el.setAttribute(k, v === true ? '' : v);
            }
        }
        for (const c of kids.flat(Infinity)) {
            if (c == null || c === false) continue;
            el.append(c instanceof Node ? c : document.createTextNode(String(c)));
        }
        return el;
    }

    /**
     * Torna o elemento um alvo do cursor.
     * act: Enter / clique / A. hold: Enter segurado / Y. side: ← → (valor que alterna). key: para recuperar o foco depois de redesenhar.
     */
    function f(el, o) {
        el.classList.add('tv-f');
        if (el.tagName === 'BUTTON') { el.type = 'button'; el.tabIndex = -1; }
        if (o) {
            if (o.act) el.tvAct = o.act;
            if (o.hold) el.tvHold = o.hold;
            if (o.side) el.tvSide = o.side;
            if (o.key != null) el.dataset.fkey = String(o.key);
        }
        return el;
    }

    // Ícones (SVG fixo, nunca com dados do usuário)
    const P = {
        folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" stroke="none"/>',
        image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
        video: '<rect x="3" y="5" width="14" height="14" rx="2"/><path d="m17 10 4-2.5v9L17 14"/>',
        audio: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
        pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
        doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 12h6M9 15h6M9 18h3"/>',
        text: '<path d="M4 6h16M4 10h16M4 14h10M4 18h7"/>',
        other: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
        menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
        exit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
        home: '<path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10"/>',
        link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
        trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
        star: '<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.3l1-6.2L3 9.7l6.2-.9z"/>',
        server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        up: '<path d="m6 15 6-6 6 6"/>',
        lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
        check: '<path d="m5 12 5 5 9-10"/>',
        play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
        pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
        prev: '<path d="M18 5v14L8 12z" fill="currentColor"/><path d="M6 5v14"/>',
        next: '<path d="M6 5v14l10-7z" fill="currentColor"/><path d="M18 5v14"/>',
        back10: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6"/><path d="M4 4v4.6h4.6"/>',
        fwd10: '<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.6"/><path d="M20 4v4.6h-4.6"/>',
        grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    };
    function icon(name, cls) {
        const span = document.createElement('span');
        span.className = 'tv-icon' + (cls ? ' ' + cls : '');
        span.setAttribute('aria-hidden', 'true');
        span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (P[name] || P.other) + '</svg>';
        return span;
    }

    // ---------------------------------------------------------------- textos
    const KIND = {
        folder: ['Pasta', 'pasta', 'pastas'], image: ['Foto', 'foto', 'fotos'], video: ['Vídeo', 'vídeo', 'vídeos'],
        audio: ['Música', 'música', 'músicas'], pdf: ['PDF', 'PDF', 'PDFs'], doc: ['Documento', 'documento', 'documentos'],
        text: ['Texto', 'texto', 'textos'], other: ['Arquivo', 'arquivo', 'arquivos'],
    };
    const kindLabel = (k) => (KIND[k] || KIND.other)[0];
    const plural = (n, k) => n.toLocaleString('pt-BR') + ' ' + (KIND[k] || KIND.other)[n === 1 ? 1 : 2];

    function size(bytes) {
        if (!bytes) return '0 B';
        const u = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.min(u.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
        const v = bytes / Math.pow(1024, i);
        return (i === 0 ? v : v.toFixed(v < 10 ? 1 : 0)).toString().replace('.', ',') + ' ' + u[i];
    }
    function date(ts) {
        if (!ts) return '';
        const d = new Date(ts * 1000), now = new Date();
        const p = (n) => (n < 10 ? '0' : '') + n;
        const sameDay = (a, b) => a.toDateString() === b.toDateString();
        const y = new Date(now); y.setDate(now.getDate() - 1);
        const hm = p(d.getHours()) + ':' + p(d.getMinutes());
        if (sameDay(d, now)) return 'Hoje, ' + hm;
        if (sameDay(d, y)) return 'Ontem, ' + hm;
        return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
    }
    /** "12 fotos · 3 vídeos" a partir do folder_summary. */
    function summaryText(s) {
        if (!s || !s.success) return '';
        if (!s.total) return 'Vazia';
        if (s.truncated) return 'Mais de ' + s.total.toLocaleString('pt-BR') + ' itens';
        const parts = Object.keys(s.counts).filter((k) => s.counts[k] > 0).sort((a, b) => s.counts[b] - s.counts[a]);
        return parts.slice(0, 2).map((k) => plural(s.counts[k], k)).join(' · ');
    }
    const baseName = (p) => { const s = String(p || '').replace(/\/+$/, ''); return s.slice(s.lastIndexOf('/') + 1); };
    const parentOf = (p) => { const s = String(p || '').replace(/\/+$/, ''); const i = s.lastIndexOf('/'); return i < 0 ? '' : s.slice(0, i); };
    const folderLabel = (p) => (p ? baseName(p) : (BOOT.workspace || 'Raiz'));

    // ---------------------------------------------------------------- aviso
    let toastTimer = 0;
    function toast(msg, ms) {
        const el = document.getElementById('tv-toast');
        el.textContent = msg;
        el.classList.add('on');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('on'), ms || 3000);
    }

    // ---------------------------------------------------------------- dicas do rodapé
    const PADC = { A: '#86EFAC', B: '#FCA5A5', X: '#93C5FD', Y: '#FDE68A' };
    let padOn = false;
    let lastHints = [];
    function hints(list) {
        lastHints = list || [];
        const bar = document.getElementById('tv-hints');
        bar.replaceChildren(...lastHints.map((x) => h('span', { class: 'tv-hint' },
            x.k ? h('span', { class: 'tv-kbd mono', text: x.k }) : null,
            x.p ? h('span', { class: 'tv-pad', style: { background: PADC[x.p] || '#C4B5FD' }, text: x.p }) : null,
            x.label)));
        if (padOn) bar.append(h('span', { class: 'tv-padon', text: 'Controle conectado' }));
    }
    function setPad(on) { if (padOn !== on) { padOn = on; hints(lastHints); } }

    // ---------------------------------------------------------------- relógio
    function tick() {
        const d = new Date();
        const t = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
        document.querySelectorAll('.tv-clock').forEach((c) => { c.textContent = t; });
    }
    setInterval(tick, 15000);

    // ---------------------------------------------------------------- cabeçalho das telas
    function header(active) {
        const hb = (key, label, ic, act, cls) => f(h('button', { class: 'tv-hbtn' + (cls ? ' ' + cls : '') + (active === key ? ' is-active' : '') },
            ic ? icon(ic) : null, h('span', { text: label })), { act, key: 'h:' + key });
        const rb = (key, label, ic, act, text) => f(h('button', { class: 'tv-round', 'aria-label': label, title: label },
            ic ? icon(ic) : text), { act, key: 'h:' + key });
        const clock = h('span', { class: 'tv-clock' });
        const el = h('header', { class: 'tv-header' },
            hb('menu', 'Locais', 'menu', () => TV.places.open(), 'is-menu'),
            h('nav', { class: 'tv-tabs' },
                hb('home', 'Início', null, () => TV.router.home()),
                hb('all', 'Todas as pastas', null, () => TV.openFolder(''))),
            h('div', { class: 'tv-hright' },
                rb('search', 'Buscar', 'search', () => TV.openSearch()),
                rb('help', 'Atalhos', null, () => TV.help.open(), '?'),
                clock,
                rb('exit', 'Sair do Modo TV', 'exit', () => TV.exit())));
        setTimeout(tick, 0);
        return el;
    }

    // ---------------------------------------------------------------- tiles
    function thumbUrl(item, w) {
        return 'api/thumb.php?size=' + (w || 320) + '&path=' + encodeURIComponent(item.path) + '&v=' + (item.modified || 0);
    }
    /** Tile de pasta ou arquivo. meta: texto fixo; summary: true para contar o conteúdo da pasta quando aparecer. */
    function tile(item, o) {
        o = o || {};
        const kind = item.kind || (item.is_dir ? 'folder' : 'other');
        const thumb = h('div', { class: 'tv-thumb', dataset: { kind } }, icon(kind));
        if (!item.is_dir && item.ext && kind !== 'image' && kind !== 'video') thumb.append(h('span', { class: 'tv-badge', text: item.ext }));
        const meta = h('div', { class: 'tv-tmeta', text: o.meta != null ? o.meta : (item.is_dir ? '' : size(item.size)) });
        const el = f(h('button', { class: 'tv-tile', 'aria-label': item.label || item.name },
            thumb, h('div', { class: 'tv-tname', text: item.label || item.name }), meta),
        { act: o.act || (() => TV.openItem(item)), hold: o.hold || (() => TV.actions.forItem(item)), key: o.key != null ? o.key : item.path });
        el.dataset.ring = 'thumb';
        if (item.thumb) TV.lazy.thumb(thumb, thumbUrl(item, 320));
        if (item.is_dir && o.summary !== false) {
            TV.lazy.summary(el, item.path, (s) => {
                if (o.meta == null || o.meta === '') meta.textContent = summaryText(s);
                if (s && s.cover && !thumb.classList.contains('has-img')) {
                    thumb.dataset.kind = 'image';
                    TV.lazy.thumb(thumb, thumbUrl({ path: s.cover, modified: item.modified }, 320), true);
                }
            });
        }
        return el;
    }

    // ---------------------------------------------------------------- confirmação (modal do próprio app)
    function confirm(o) {
        return new Promise((resolve) => {
            let done = false;
            const finish = (v) => { if (done) return; done = true; TV.router.pop(layer); resolve(v); };
            const ok = f(h('button', { class: 'tv-btn is-primary', text: o.ok || 'Confirmar' }), { act: () => finish(true) });
            const cancel = f(h('button', { class: 'tv-btn', text: o.cancel || 'Cancelar' }), { act: () => finish(false) });
            const el = h('div', { class: 'tv-layer tv-overlay' },
                h('div', { class: 'tv-backdrop', onclick: () => finish(false) }),
                h('div', { class: 'tv-dialog', role: 'dialog', 'aria-label': o.title },
                    h('h2', { text: o.title }), o.text ? h('p', { text: o.text }) : null,
                    h('div', { class: 'tv-actions' }, cancel, ok)));
            const layer = {
                name: 'confirm', overlay: true, el,
                hints: [{ k: '← →', label: 'Escolher' }, { k: 'Enter', p: 'A', label: 'Confirmar' }, { k: 'Backspace', p: 'B', label: 'Cancelar' }],
                first: () => (o.focusOk ? ok : cancel),
                onBack: () => { finish(false); return true; },
            };
            TV.router.push(layer);
        });
    }

    /** n rem em pixels (o tamanho da interface muda o rem). */
    const remPx = (n) => n * parseFloat(getComputedStyle(document.documentElement).fontSize);

    Object.assign(TV, {
        BOOT, h, f, icon, remPx, tick, toast, hints, setPad, header, tile, confirm, thumbUrl,
        fmt: { size, date, kindLabel, plural, summaryText, baseName, parentOf, folderLabel },
    });
})();
