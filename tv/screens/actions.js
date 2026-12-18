// tv/screens/actions.js - Ações de um item ou dos marcados (Enter segurado, Y ou botão direito):
// fixar nas favoritas, criar link de compartilhamento com QR code, marcar e detalhes.
// O Modo TV só altera favoritas e links; renomear, mover e excluir ficam no Explorer.
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    /** Menu em lista: [{ label, note, act }] */
    function menu(title, sub, items) {
        let layer = null;
        const close = () => { if (layer) TV.router.pop(layer); };
        const run = (fn) => () => { close(); fn(); };
        const list = items.map((it, i) => {
            const b = f(h('button', { class: 'tv-mitem' }, h('span', { text: it.label }), it.note ? h('span', { class: 'tv-mnote', text: it.note }) : null),
                { act: run(it.act), key: 'm:' + i });
            b.dataset.ring = 'flat';
            return b;
        });
        const el = h('div', null,
            h('div', { class: 'tv-backdrop', onclick: close }),
            h('div', { class: 'tv-menu', role: 'dialog', 'aria-label': title },
                h('div', { class: 'tv-menu-head' }, h('span', { class: 'tv-menu-sub', text: sub }), h('span', { class: 'tv-menu-title', text: title })),
                list));
        layer = {
            name: 'menu', overlay: true, el,
            hints: [{ k: '↑ ↓', label: 'Escolher' }, { k: 'Enter', p: 'A', label: 'Confirmar' }, { k: 'Backspace', p: 'B', label: 'Fechar' }],
            first: () => list[0],
            onKey: (cmd) => cmd === 'left' || cmd === 'right' || cmd === 'mark' || cmd === 'hold',
        };
        TV.router.push(layer);
    }

    async function favState(path) {
        try {
            const res = await TV.api.favorites();
            return (res.favorites || []).some((x) => x.path === path);
        } catch (e) { return false; }
    }

    async function forItem(item, ctx) {
        const marked = ctx ? ctx.marked() : [];
        if (marked.length) {
            const photos = marked.filter((x) => x.kind === 'image');
            const songs = marked.filter((x) => x.kind === 'audio');
            const list = [];
            if (photos.length) list.push({ label: 'Apresentação dos marcados', note: fmt.plural(photos.length, 'image'), act: () => slideshow(photos) });
            if (songs.length) list.push({ label: 'Tocar os marcados', note: fmt.plural(songs.length, 'audio'), act: () => playAll(songs) });
            list.push(
                { label: item && !ctx.isMarked(item) ? 'Marcar este também' : 'Desmarcar este', note: 'Espaço', act: () => ctx.toggleMark(item) },
                { label: 'Limpar a marcação', note: 'Backspace', act: () => ctx.clearMarks() });
            menu(marked.length === 1 ? '1 item marcado' : marked.length + ' itens marcados', 'Ações', list);
            return;
        }
        if (!item) return;
        const items = [{ label: 'Abrir', note: 'Enter', act: () => TV.openItem(item) }];
        if (item.is_dir) {
            const [fav, sum] = await Promise.all([favState(item.path), TV.api.summary(item.path).catch(() => null)]);
            const c = (sum && sum.counts) || {};
            if (c.image) items.push({ label: 'Apresentação das fotos', note: fmt.plural(c.image, 'image'), act: () => folderMedia(item.path, 'image') });
            if (c.audio) items.push({ label: 'Tocar a pasta', note: fmt.plural(c.audio, 'audio'), act: () => folderMedia(item.path, 'audio') });
            items.push({
                label: fav ? 'Tirar das favoritas' : 'Fixar nas favoritas', note: 'Início e Locais',
                act: () => setFavorite(item, !fav),
            });
        }
        if (item.kind === 'image') items.push({ label: 'Apresentação a partir desta', note: TV.settings.slide + ' s por foto', act: () => TV.viewer.open(item, { slideshow: true }) });
        if (ctx) items.push({ label: ctx.isMarked(item) ? 'Desmarcar' : 'Marcar', note: 'Espaço', act: () => ctx.toggleMark(item) });
        items.push({ label: 'Criar link de compartilhamento', note: 'QR code', act: () => share(item) });
        items.push({ label: 'Detalhes', note: item.is_dir ? 'Pasta' : fmt.kindLabel(item.kind), act: () => details(item) });
        if (!item.is_dir) items.push({ label: 'Abrir no Explorer', note: 'sai do Modo TV', act: () => TV.exit(item.path) });
        menu(item.name, 'Ações', items);
    }

    // ---------------------------------------------------------------- apresentação e fila de músicas
    function slideshow(list) {
        if (!list.length) return;
        TV.viewer.open(list[0], { list, slideshow: true });
    }
    function playAll(list) {
        if (!list.length) return;
        TV.player.play(list, list[0]);
        TV.viewer.open(list[0], { list });
    }
    /** Fotos ou músicas de uma pasta, na ordem da pasta (só o primeiro nível). */
    async function folderMedia(path, kind) {
        try {
            const res = await TV.api.list(path);
            if (!res.success) throw new Error(res.error || 'Pasta não encontrada.');
            const list = res.items.filter((x) => x.kind === kind);
            if (!list.length) { TV.toast(kind === 'image' ? 'Nenhuma foto nesta pasta.' : 'Nenhuma música nesta pasta.'); return; }
            if (kind === 'image') slideshow(list); else playAll(list);
        } catch (e) { TV.toast(e.message); }
    }

    async function setFavorite(item, on) {
        try {
            const res = await TV.api.post('options', { action: 'favorites', op: on ? 'add' : 'remove', path: item.path });
            if (!res.success) throw new Error(res.error || 'Não foi possível alterar as favoritas.');
            TV.api.forget('fav');
            TV.toast(on ? '“' + item.name + '” está nas favoritas.' : '“' + item.name + '” saiu das favoritas.');
        } catch (e) { TV.toast(e.message); }
    }

    // ---------------------------------------------------------------- link de compartilhamento
    const DAYS = [[1, '1 dia'], [7, '7 dias'], [30, '30 dias'], [0, 'Sem validade']];

    function publicUrl(code) {
        const base = location.origin + location.pathname.replace(/[^/]*$/, '');
        return base + 'public.php?code=' + encodeURIComponent(code);
    }
    const b64 = (s) => { const bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin); };

    function share(item) {
        let di = 1;
        let layer = null;
        const close = () => { if (layer) TV.router.pop(layer); };
        const val = h('span', { class: 'tv-place-val', text: DAYS[di][1] });
        const cycle = (d) => { di = (di + d + DAYS.length) % DAYS.length; val.textContent = DAYS[di][1]; };
        const days = f(h('button', { class: 'tv-place is-cycle tv-opt' }, h('span', { text: 'Validade' }), val), { act: () => cycle(1), side: cycle, key: 'days' });
        days.dataset.ring = 'flat';
        const create = f(h('button', { class: 'tv-btn is-primary', text: 'Criar link' }), { act: () => doCreate(), key: 'ok' });
        const cancel = f(h('button', { class: 'tv-btn', text: 'Cancelar' }), { act: close, key: 'cancel' });
        const el = h('div', null,
            h('div', { class: 'tv-backdrop', onclick: close }),
            h('div', { class: 'tv-dialog', role: 'dialog', 'aria-label': 'Criar link' },
                h('h2', { text: 'Criar link de compartilhamento' }),
                h('p', { text: 'Qualquer pessoa com o link vê “' + item.name + '”' + (item.is_dir ? ' e o que tem dentro' : '') + ' e pode baixar. Senha e outras opções ficam no Explorer.' }),
                days,
                h('div', { class: 'tv-actions' }, cancel, create)));
        layer = {
            name: 'share', overlay: true, el,
            hints: [{ k: '← →', label: 'Validade' }, { k: 'Enter', p: 'A', label: 'Confirmar' }, { k: 'Backspace', p: 'B', label: 'Cancelar' }],
            first: () => create,
        };
        TV.router.push(layer);

        let busy = false;
        async function doCreate() {
            if (busy) return;
            busy = true;
            try {
                const res = await TV.api.post('shares', {
                    action: 'create', path_b64: b64(item.path), days: DAYS[di][0],
                    allow_download: '1', allow_zip: item.is_dir ? '1' : '0',
                });
                if (!res.success) throw new Error(res.error || 'Não foi possível criar o link.');
                TV.api.forget('shares');
                close();
                showLink(item, publicUrl(res.code), DAYS[di][0]);
            } catch (e) { busy = false; TV.toast(e.message); }
        }
    }

    function showLink(item, url, days) {
        let layer = null;
        const close = () => { if (layer) TV.router.pop(layer); };
        const qr = TV.qr && TV.qr.svg(url);
        const ok = f(h('button', { class: 'tv-btn is-primary', text: 'Fechar' }), { act: close });
        const el = h('div', null,
            h('div', { class: 'tv-backdrop', onclick: close }),
            h('div', { class: 'tv-dialog is-link', role: 'dialog', 'aria-label': 'Link criado' },
                h('div', { class: 'tv-link' },
                    qr ? h('div', { class: 'tv-qr' }, qr) : null,
                    h('div', { class: 'tv-link-text' },
                        h('h2', { text: 'Link criado' }),
                        h('p', { text: 'Aponte a câmera do celular para o QR code para abrir “' + item.name + '”.' }),
                        h('div', { class: 'tv-url mono', text: url }),
                        h('p', { class: 'tv-small', text: days ? 'Vale por ' + (days === 1 ? '1 dia' : days + ' dias') + '. Os links ficam em Locais › Links compartilhados.' : 'Sem validade. Os links ficam em Locais › Links compartilhados.' }),
                        h('div', { class: 'tv-actions' }, ok)))));
        layer = { name: 'link', overlay: true, el, hints: [{ k: 'Enter', p: 'A', label: 'Fechar' }, { k: 'Backspace', p: 'B', label: 'Fechar' }], first: () => ok };
        TV.router.push(layer);
    }

    // ---------------------------------------------------------------- detalhes
    function details(item) {
        let layer = null;
        const close = () => { if (layer) TV.router.pop(layer); };
        const dl = h('dl', { class: 'tv-dl' });
        const rows = [
            ['Nome', item.name],
            ['Tipo', item.is_dir ? 'Pasta' : fmt.kindLabel(item.kind) + (item.ext ? ' · ' + item.ext.toUpperCase() : '')],
            ['Tamanho', item.is_dir ? '' : fmt.size(item.size)],
            ['Modificado', item.modified ? fmt.date(item.modified) : ''],
            ['Local', fmt.parentOf(item.path) || fmt.folderLabel('')],
        ];
        const paint = (extra) => dl.replaceChildren(...rows.concat(extra || []).filter((r) => r[1]).flatMap((r) => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]));
        paint();
        if (item.is_dir) TV.api.summary(item.path).then((s) => paint([['Conteúdo', fmt.summaryText(s)], ['Tamanho dos arquivos', s && s.bytes ? fmt.size(s.bytes) + (s.truncated ? ' (parcial)' : '') : '']])).catch(() => {});
        const ok = f(h('button', { class: 'tv-btn is-primary', text: 'Fechar' }), { act: close });
        const el = h('div', null,
            h('div', { class: 'tv-backdrop', onclick: close }),
            h('div', { class: 'tv-dialog', role: 'dialog', 'aria-label': 'Detalhes' }, h('h2', { text: 'Detalhes' }), dl, h('div', { class: 'tv-actions' }, ok)));
        layer = { name: 'details', overlay: true, el, hints: [{ k: 'Enter', p: 'A', label: 'Fechar' }, { k: 'Backspace', p: 'B', label: 'Fechar' }], first: () => ok };
        TV.router.push(layer);
    }

    TV.actions = { forItem, menu, share, details, setFavorite, slideshow, playAll, folderMedia };
})();
