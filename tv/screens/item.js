// tv/screens/item.js - Detalhes de um arquivo que o Modo TV não mostra (documentos do Office e outros tipos),
// com "Abrir no Explorer". Fotos, vídeos, músicas, PDFs e textos abrem nos visualizadores (tv/viewers).
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;

    function create(item) {
        const thumb = h('div', { class: 'tv-thumb', dataset: { kind: item.kind || 'other' } }, TV.icon(item.kind || 'other'));
        const dl = h('dl');
        const title = h('h1', { text: item.name || fmt.baseName(item.path) });
        const parent = fmt.parentOf(item.path);
        const openExplorer = f(h('button', { class: 'tv-btn is-primary' }, TV.icon('open'), 'Abrir no Explorer'), {
            act: () => TV.exit(item.path), key: 'act:explorer',
        });
        const openFolder = f(h('button', { class: 'tv-btn' }, TV.icon('folder'), 'Abrir a pasta'), {
            act: () => TV.openFolder(parent), key: 'act:folder',
        });
        const el = h('div', null, TV.header(null), h('div', { class: 'tv-scroll' },
            h('div', { class: 'tv-content' },
                h('div', { class: 'tv-item' }, thumb,
                    h('div', { class: 'tv-props' }, title, dl, h('div', { class: 'tv-actions' }, openExplorer, openFolder))))));

        function fill(it) {
            const rows = [
                ['Tipo', fmt.kindLabel(it.kind) + (it.ext ? ' · ' + it.ext.toUpperCase() : '')],
                ['Tamanho', it.size != null ? fmt.size(it.size) : ''],
                ['Modificado', it.modified ? fmt.date(it.modified) : ''],
                ['Pasta', parent ? parent : fmt.folderLabel('')],
            ];
            dl.replaceChildren(...rows.filter((r) => r[1]).flatMap((r) => [h('dt', { text: r[0] }), h('dd', { text: r[1] })]));
            thumb.dataset.kind = it.kind || 'other';
            if (it.thumb && !thumb.classList.contains('has-img')) {
                thumb.classList.add('is-tall');
                TV.lazy.thumb(thumb, TV.thumbUrl(it, 720), true);
            }
        }
        fill(item);
        // Vindo dos recentes ou de um link, os dados podem estar velhos: a lista da pasta tem os atuais
        TV.api.list(parent).then((res) => {
            const found = res.success && res.items.find((x) => x.path === item.path);
            if (found) { fill(found); TV.recent.add(found); }
            else if (res.success) { dl.replaceChildren(h('dt', { text: 'Situação' }), h('dd', { text: 'O arquivo não existe mais.' })); openExplorer.disabled = true; }
        }).catch(() => {});

        return {
            name: 'item', path: item.path, el,
            hints: [{ k: '← →', label: 'Escolher' }, { k: 'Enter', p: 'A', label: 'Confirmar' }, { k: 'Backspace', p: 'B', label: 'Voltar' }],
            first: () => openExplorer,
        };
    }

    TV.openDetails = function (item) {
        if (!item) return;
        if (item.is_dir) { TV.openFolder(item.path); return; }
        TV.recent.add(item);
        TV.router.push(create(item));
    };
    TV.openItem = TV.openDetails;
})();
