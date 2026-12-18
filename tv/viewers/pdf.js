// tv/viewers/pdf.js - PDF página a página com o PDF.js (carregado só quando um PDF abre).
// ← → trocam de página, + − dão zoom, ↑ ↓ rolam a página ampliada. A última página vista fica guardada no aparelho.
(function () {
    const TV = window.TV;
    const { h, f } = TV;
    const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
    const ZOOMS = [1, 1.5, 2, 3];
    const MAX_CANVAS = 4096;

    async function lib() {
        await TV.viewer.loadScript(PDFJS + 'pdf.min.js');
        const pdfjs = window.pdfjsLib;
        if (!pdfjs) throw new Error('PDF.js não carregou.');
        pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
        return pdfjs;
    }

    TV.VIEWERS.pdf = function (item, sh) {
        const pageKey = 'kwx-tv-pdfpage:' + item.path;
        const st = { doc: null, page: Math.max(1, parseInt(localStorage.getItem(pageKey), 10) || 1), pages: 0, z: 0, task: null, done: false };
        const canvas = h('canvas', { class: 'tv-pdf-canvas' });
        const sheet = h('div', { class: 'tv-pdf-sheet' }, canvas);
        const loading = h('div', { class: 'tv-v-loading', text: 'Abrindo o PDF…' });
        const scroller = h('div', { class: 'tv-pdf' }, sheet, loading);
        const stage = h('div', { class: 'tv-pdf-wrap' }, scroller);

        const btn = (label, act, key) => f(h('button', { class: 'tv-btn', text: label }), { act, key });
        const controls = [
            btn('Página anterior', () => page(-1), 'c:pprev'),
            btn('Próxima página', () => page(1), 'c:pnext'),
            btn('Zoom −', () => zoom(-1), 'c:zout'),
            btn('Zoom +', () => zoom(1), 'c:zin'),
            btn('Primeira página', () => goTo(1), 'c:pfirst'),
        ];

        function status() { return st.pages ? 'Página ' + st.page + ' de ' + st.pages + (st.z ? ' · ' + Math.round(ZOOMS[st.z] * 100) + '%' : '') : ''; }

        async function render(keepScroll) {
            if (!st.doc || st.done) return;
            const n = st.page;
            const pg = await st.doc.getPage(n);
            if (st.done || n !== st.page) return;
            const base = pg.getViewport({ scale: 1 });
            const W = scroller.clientWidth, H = scroller.clientHeight;
            const fit = Math.min((H - TV.remPx(1)) / base.height, (W - TV.remPx(2)) / base.width);
            const scale = fit * ZOOMS[st.z];
            const css = pg.getViewport({ scale });
            const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS / Math.max(css.width, css.height));
            const vp = pg.getViewport({ scale: scale * dpr });
            if (st.task) { try { st.task.cancel(); } catch (e) { /* já terminou */ } }
            const off = document.createElement('canvas');
            off.width = Math.floor(vp.width);
            off.height = Math.floor(vp.height);
            st.task = pg.render({ canvasContext: off.getContext('2d'), viewport: vp });
            try { await st.task.promise; } catch (e) { return; }
            if (st.done || n !== st.page) return;
            // Troca de uma vez (sem piscar a página em branco)
            canvas.width = off.width;
            canvas.height = off.height;
            canvas.getContext('2d').drawImage(off, 0, 0);
            canvas.style.width = css.width + 'px';
            canvas.style.height = css.height + 'px';
            if (!keepScroll) scroller.scrollTo({ top: 0, left: Math.max(0, (css.width - W) / 2) });
            sh.setStatus(status());
        }
        function goTo(n) {
            n = Math.max(1, Math.min(st.pages || 1, n));
            if (n === st.page && st.doc) return;
            st.page = n;
            try { localStorage.setItem(pageKey, String(n)); } catch (e) { /* cheio */ }
            sh.setStatus(status());
            render(false);
        }
        function page(d) {
            if (!st.pages) return;
            if (st.page + d < 1 || st.page + d > st.pages) { TV.toast(d > 0 ? 'Esta é a última página.' : 'Esta é a primeira página.'); return; }
            goTo(st.page + d);
        }
        function zoom(d) {
            const z = Math.max(0, Math.min(ZOOMS.length - 1, st.z + d));
            if (z === st.z) return;
            const cx = (scroller.scrollLeft + scroller.clientWidth / 2) / (scroller.scrollWidth || 1);
            const cy = (scroller.scrollTop + scroller.clientHeight / 2) / (scroller.scrollHeight || 1);
            st.z = z;
            render(true).then(() => {
                scroller.scrollTo({ left: cx * scroller.scrollWidth - scroller.clientWidth / 2, top: cy * scroller.scrollHeight - scroller.clientHeight / 2 });
            });
        }
        function scrollBy(dx, dy) {
            const before = [scroller.scrollLeft, scroller.scrollTop];
            scroller.scrollBy({ left: dx * scroller.clientWidth * 0.25, top: dy * scroller.clientHeight * 0.25, behavior: 'auto' });
            return before[0] !== scroller.scrollLeft || before[1] !== scroller.scrollTop;
        }

        lib().then((pdfjs) => pdfjs.getDocument({ url: sh.serveUrl(item), withCredentials: true }).promise).then((doc) => {
            if (st.done) { doc.destroy(); return; }
            st.doc = doc;
            st.pages = doc.numPages;
            if (st.page > st.pages) st.page = 1;
            loading.remove();
            sh.setStatus(status());
            render(false);
        }).catch((e) => {
            if (st.done) return;
            const offline = /Sem acesso|não carregou/.test(e.message);
            stage.replaceChildren(TV.viewer.message('Não foi possível abrir este PDF',
                offline ? 'O leitor de PDF vem da internet (cdnjs) e não carregou. É possível abrir no Explorer.'
                    : e && e.name === 'PasswordException' ? 'O PDF é protegido por senha. É possível abrir no Explorer.'
                        : 'O arquivo parece danificado. É possível abrir no Explorer ou baixar.', item));
            controls.forEach((b) => { b.hidden = true; });
        });

        const onResize = () => render(true);
        window.addEventListener('resize', onResize);

        return {
            stage, controls,
            hints: [{ k: '← →', label: 'Páginas' }, { k: '+ −', p: 'LT RT', label: 'Zoom' }, { k: '↓', label: 'Controles' }],
            canHide: () => true,
            status,
            onKey(cmd) {
                if (cmd === 'zoomin') { zoom(1); return true; }
                if (cmd === 'zoomout') { zoom(-1); return true; }
                if (cmd === 'left' || cmd === 'right') {
                    const d = cmd === 'right' ? 1 : -1;
                    if (st.z > 0 && scrollBy(d, 0)) return true;
                    page(d);
                    return true;
                }
                if (cmd === 'up') { if (!scrollBy(0, -1)) sh.showChrome(); return true; }
                if (cmd === 'down') return scrollBy(0, 1);
                return false;
            },
            onBack() { if (st.z > 0) { st.z = 0; render(false); return true; } return false; },
            destroy() {
                st.done = true;
                window.removeEventListener('resize', onResize);
                if (st.task) { try { st.task.cancel(); } catch (e) { /* nada */ } }
                if (st.doc) st.doc.destroy();
            },
        };
    };
})();
