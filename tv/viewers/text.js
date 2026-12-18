// tv/viewers/text.js - Texto e código com números de linha: ↑ ↓ rolam, ← → passam a tela, + − mudam a letra.
// Arquivos grandes demais ficam para o Explorer; fora do UTF-8, o texto é lido como Windows-1252.
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;
    const MAX_BYTES = 2 * 1024 * 1024;
    const MAX_LINES = 40000;
    const SIZES = [0.85, 1, 1.2, 1.45, 1.75];
    const pref = {
        get size() { const v = parseInt(localStorage.getItem('kwx-tv-textsize'), 10); return isNaN(v) ? 1 : Math.max(0, Math.min(SIZES.length - 1, v)); },
        set size(v) { localStorage.setItem('kwx-tv-textsize', String(v)); },
        get wrap() { return localStorage.getItem('kwx-tv-textwrap') !== '0'; },
        set wrap(v) { localStorage.setItem('kwx-tv-textwrap', v ? '1' : '0'); },
    };

    function decode(buf) {
        try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
    }

    TV.VIEWERS.text = function (item, sh) {
        const body = h('div', { class: 'tv-code' });
        const scroller = h('div', { class: 'tv-text' }, h('div', { class: 'tv-v-loading', text: 'Abrindo…' }));
        const stage = h('div', { class: 'tv-text-wrap' }, scroller);
        let done = false, lines = 0;

        const btn = (label, act, key) => f(h('button', { class: 'tv-btn', text: label }), { act, key });
        const wrapBtn = btn('', () => setWrap(!pref.wrap), 'c:wrap');
        const controls = [
            btn('Letra menor', () => size(-1), 'c:aminus'),
            btn('Letra maior', () => size(1), 'c:aplus'),
            wrapBtn,
            btn('Início do arquivo', () => scroller.scrollTo({ top: 0 }), 'c:top'),
        ];
        function size(d) {
            pref.size = Math.max(0, Math.min(SIZES.length - 1, pref.size + d));
            body.style.fontSize = SIZES[pref.size] + 'rem';
        }
        function setWrap(on) {
            pref.wrap = on;
            body.classList.toggle('is-wrap', on);
            wrapBtn.textContent = on ? 'Não quebrar linhas' : 'Quebrar linhas';
        }
        setWrap(pref.wrap);
        body.style.fontSize = SIZES[pref.size] + 'rem';

        if (item.size > MAX_BYTES) {
            scroller.replaceChildren(TV.viewer.message('Arquivo grande demais para o Modo TV', fmt.size(item.size) + '. O limite aqui é ' + fmt.size(MAX_BYTES) + '; é possível abrir no Explorer.', item));
            controls.forEach((b) => { b.hidden = true; });
        } else {
            fetch(sh.serveUrl(item), { credentials: 'same-origin' }).then((res) => {
                if (!res.ok) throw new Error(res.status === 404 ? 'O arquivo não existe mais.' : 'Erro ' + res.status + ' no servidor.');
                return res.arrayBuffer();
            }).then((buf) => {
                if (done) return;
                let all = decode(buf).replace(/\r\n?/g, '\n').split('\n');
                if (all.length > 1 && all[all.length - 1] === '') all.pop();
                const cut = all.length > MAX_LINES;
                if (cut) all = all.slice(0, MAX_LINES);
                lines = all.length;
                // Uma linha por elemento: o número acompanha a linha mesmo quando ela quebra
                const frag = document.createDocumentFragment();
                all.forEach((ln) => { const d = document.createElement('div'); d.className = 'tv-ln'; d.textContent = ln || ' '; frag.append(d); });
                body.replaceChildren(frag);
                body.style.setProperty('--ln-w', String(lines).length + 'ch');
                scroller.replaceChildren(body);
                if (cut) scroller.append(h('div', { class: 'tv-note', text: 'Mostrando só as primeiras ' + MAX_LINES.toLocaleString('pt-BR') + ' linhas.' }));
                sh.setStatus(status());
            }).catch((e) => {
                if (done) return;
                scroller.replaceChildren(TV.viewer.message('Não foi possível abrir o arquivo', e.message, item));
            });
        }

        function status() { return lines ? lines.toLocaleString('pt-BR') + (lines === 1 ? ' linha' : ' linhas') : ''; }
        function scrollBy(frac) {
            const before = scroller.scrollTop;
            scroller.scrollBy({ top: frac * scroller.clientHeight, behavior: 'auto' });
            return scroller.scrollTop !== before;
        }

        return {
            stage, controls,
            hints: [{ k: '↑ ↓', label: 'Rolar' }, { k: '← →', label: 'Tela' }, { k: '+ −', label: 'Letra' }, { k: 'Enter', label: 'Controles' }],
            canHide: () => true,
            status,
            onKey(cmd) {
                if (cmd === 'zoomin') { size(1); return true; }
                if (cmd === 'zoomout') { size(-1); return true; }
                if (cmd === 'up') { if (!scrollBy(-0.12)) sh.showChrome(); return true; }
                if (cmd === 'down') return scrollBy(0.12);
                if (cmd === 'left' || cmd === 'right') { scrollBy(cmd === 'right' ? 0.85 : -0.85); return true; }
                return false;
            },
            destroy() { done = true; },
        };
    };
})();
