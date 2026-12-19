// tv/viewers/shell.js - Moldura comum dos visualizadores em tela cheia (foto, vídeo, música, PDF, texto).
// A tela (o arquivo) recebe o cursor; ↓ ou Enter levam à barra de controles e, abaixo dela, à faixa "Nesta pasta".
// [ ] trocam de arquivo, I abre os detalhes, Enter segurado (Y) abre as ações e Backspace volta.
//
// Cada tipo registra TV.VIEWERS[kind] = (item, sh) => impl, com:
//   stage (elemento), controls ([botões TV.f]), timeline? (elemento acima dos controles),
//   onKey?(cmd, e) com o cursor na tela, ok?() (Enter na tela; sem ele, Enter abre os controles),
//   canHide?() (os controles podem sumir sozinhos?), onBack?(), status?(), hints?, first? (controle inicial), destroy?()
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;
    const VIEWERS = TV.VIEWERS = {};
    const HIDE_MS = 3000;
    const STRIP_SIDE = 40;

    const serveUrl = (item) => 'api/serve.php?path=' + encodeURIComponent(item.path) + '&v=' + (item.modified || 0);

    /** Tira da lista as legendas que acompanham um vídeo ("Filme.srt" ao lado de "Filme.mp4"). */
    function withoutSubtitles(list, keep) {
        const stem = (n) => n.replace(/\.[^.]+$/, '').toLowerCase();
        const videos = new Set(list.filter((x) => x.kind === 'video').map((x) => stem(x.name)));
        return list.filter((x) => x.path === keep || !/^(srt|vtt)$/.test(x.ext) || !videos.has(stem(x.name).replace(/\.[a-z]{2,3}([-_][a-z0-9]{2,8})?$/i, '')) && !videos.has(stem(x.name)));
    }

    /** Arquivos da pasta na ordem em que aparecem lá (a mesma ordenação e o mesmo filtro, se a pasta está aberta). */
    async function siblingsOf(item) {
        const parent = fmt.parentOf(item.path);
        const below = TV.router.find((l) => l.name === 'folder' && l.path === parent && l.siblings);
        if (below) { const list = below.siblings(); if (list.some((x) => x.path === item.path)) return withoutSubtitles(list, item.path); }
        const res = await TV.api.list(parent);
        if (!res.success) return [item];
        const list = withoutSubtitles(res.items.filter((x) => !x.is_dir), item.path);
        return list.some((x) => x.path === item.path) ? list : [item].concat(list);
    }

    function open(item, opts) {
        opts = opts || {};
        // Já aberto por baixo de um menu (ações → Abrir): só troca o arquivo
        const top = TV.router.top();
        if (top && top.name === 'viewer') { top.sh.setItem(item, opts); return top; }
        const layer = create(item, opts);
        TV.router.push(layer);
        return layer;
    }

    function create(first, opts) {
        const st = { item: first, list: opts.list ? opts.list.slice() : [first], impl: null, hideTimer: 0, slide: !!opts.slideshow, slideTimer: 0 };

        // ------------------------------------------------------------ estrutura
        const stage = h('div', { class: 'tv-v-stage' });
        const hit = f(h('div', { class: 'tv-v-hit', role: 'button', 'aria-label': 'Arquivo' }), {
            act: () => stageOk(), hold: () => TV.actions.forItem(st.item), key: 'stage',
        });
        hit.dataset.ring = 'flat';
        const oKind = h('span', { class: 'tv-v-kind' });
        const oName = h('span', { class: 'tv-v-name' });
        const oPos = h('span', { class: 'tv-v-pos' });
        const oStatus = h('span', { class: 'tv-v-status' });
        const osd = h('div', { class: 'tv-v-osd' },
            h('div', { class: 'tv-v-title' }, oKind, oName), h('div', { class: 'tv-v-right' }, oStatus, oPos, h('span', { class: 'tv-clock' })));
        const timeline = h('div', { class: 'tv-v-timeline' });
        const controls = h('div', { class: 'tv-v-controls' });
        const strip = h('div', { class: 'tv-shelf tv-v-strip' });
        const stripTrack = h('div', { class: 'tv-shelf-track' });
        strip.append(stripTrack);
        const stripBox = h('section', { class: 'tv-v-stripbox' }, h('h2', { class: 'tv-v-striptitle', text: 'Nesta pasta' }), strip);
        const bottom = h('div', { class: 'tv-v-bottom' }, timeline, controls, stripBox);
        const el = h('div', { class: 'tv-viewer is-chrome' }, stage, hit, osd, bottom);

        const layer = {
            name: 'viewer', path: first.path, el,
            hints: [],
            first: () => hit,
            onKey, onBack, onFocus,
            onShow() { showChrome(); },
            onHide() { stopSlides(); document.body.classList.remove('tv-immersive'); if (st.impl && st.impl.onHide) st.impl.onHide(); },
            destroy() {
                stopSlides();
                clearTimeout(st.hideTimer);
                document.body.classList.remove('tv-immersive');
                if (st.impl && st.impl.destroy) st.impl.destroy();
                el.removeEventListener('mousemove', onActivity);
                el.removeEventListener('touchstart', onActivity);
            },
        };
        const onActivity = () => showChrome();
        el.addEventListener('mousemove', onActivity);
        el.addEventListener('touchstart', onActivity, { passive: true });

        // ------------------------------------------------------------ o que a tela mostra
        const sh = {
            get item() { return st.item; },
            get list() { return st.list; },
            layer, el, stage, serveUrl,
            setItem, go, showChrome, toControls, toStage, refresh: paintOsd,
            setStatus(t) { oStatus.textContent = t || ''; },
            isTop: () => TV.router.top() === layer,
            isStage: () => TV.focus.current === hit,
            get sliding() { return st.slide; },
            startSlides, stopSlides,
            /** Outro arquivo do mesmo tipo, na direção (sem dar a volta, a não ser na apresentação). */
            neighbor(delta, kind, wrap) {
                const n = st.list.length;
                let i = st.list.findIndex((x) => x.path === st.item.path);
                for (let k = 1; k <= n; k++) {
                    let j = i + delta * k;
                    if (wrap) j = (j % n + n) % n;
                    if (j < 0 || j >= n) return null;
                    const x = st.list[j];
                    if (x.path !== st.item.path && (kind ? x.kind === kind : VIEWERS[x.kind])) return x;
                }
                return null;
            },
        };
        layer.sh = sh;

        function setItem(item, o) {
            o = o || {};
            if (st.impl && st.impl.destroy) st.impl.destroy();
            st.impl = null;
            st.item = item;
            layer.path = item.path;
            if (o.list) st.list = o.list.slice();
            if (o.slideshow) st.slide = true;
            TV.recent.add(item);
            // A pasta por baixo fica com o cursor no arquivo visto por último
            const folder = TV.router.find((l) => l.name === 'folder' && l.path === fmt.parentOf(item.path));
            if (folder) { folder.lastKey = item.path; folder.lastFocus = null; }

            stage.replaceChildren();
            controls.replaceChildren();
            timeline.replaceChildren();
            oStatus.textContent = '';
            const make = VIEWERS[item.kind];
            const impl = st.impl = make ? make(item, sh) : null;
            if (impl) {
                stage.append(impl.stage);
                if (impl.timeline) timeline.append(impl.timeline);
                controls.append(...(impl.controls || []));
            }
            timeline.hidden = !(impl && impl.timeline);
            el.dataset.kind = item.kind;
            controls.append(f(h('button', { class: 'tv-btn' }, 'Detalhes'), { act: () => TV.actions.details(st.item), key: 'c:details' }));
            controls.querySelectorAll('.tv-f').forEach((b) => { b.dataset.ringPad = '3'; });
            const hints = (impl && impl.hints) || [{ k: '↓', label: 'Controles' }];
            layer.hints = hints.concat([{ k: '[ ]', p: 'LB RB', label: 'Arquivo' }, { k: 'I', label: 'Detalhes' }, { k: 'Backspace', p: 'B', label: 'Voltar' }]);
            if (TV.router.top() === layer) TV.hints(layer.hints);
            paintOsd();
            paintStrip();
            if (TV.router.top() === layer && TV.focus.current !== hit && !o.quiet) toStage();
            if (!o.quiet) showChrome();
            if (st.slide) scheduleSlide();
        }

        function paintOsd() {
            oKind.textContent = fmt.kindLabel(st.item.kind);
            oName.textContent = st.item.name;
            const i = st.list.findIndex((x) => x.path === st.item.path);
            oPos.textContent = st.list.length > 1 && i >= 0 ? (i + 1).toLocaleString('pt-BR') + ' de ' + st.list.length.toLocaleString('pt-BR') : '';
            oStatus.textContent = st.impl && st.impl.status ? st.impl.status() : oStatus.textContent;
        }

        // Faixa "Nesta pasta": só uma janela em volta do arquivo atual (pastas com milhares de fotos)
        function paintStrip() {
            const i = Math.max(0, st.list.findIndex((x) => x.path === st.item.path));
            const from = Math.max(0, i - STRIP_SIDE), to = Math.min(st.list.length, i + STRIP_SIDE + 1);
            const tiles = st.list.slice(from, to).map((x) => {
                const t = TV.tile(x, { key: 'strip:' + x.path, act: () => { if (VIEWERS[x.kind]) setItem(x); else TV.openDetails(x); }, hold: () => TV.actions.forItem(x) });
                if (x.path === st.item.path) t.classList.add('is-current');
                return t;
            });
            stripTrack.replaceChildren(...tiles);
            stripBox.hidden = st.list.length < 2;
        }

        function go(delta, kind) {
            const next = sh.neighbor(delta, kind || null, false);
            if (!next) { TV.toast(delta > 0 ? 'Este é o último arquivo da pasta.' : 'Este é o primeiro arquivo da pasta.'); return false; }
            setItem(next);
            return true;
        }

        // ------------------------------------------------------------ apresentação (fotos)
        function scheduleSlide() {
            clearTimeout(st.slideTimer);
            if (!st.slide || st.item.kind !== 'image') return;
            st.slideTimer = setTimeout(() => {
                if (TV.router.top() !== layer) { scheduleSlide(); return; }
                const next = sh.neighbor(1, 'image', true);
                if (next) setItem(next, { quiet: true }); else stopSlides();
            }, TV.settings.slide * 1000);
        }
        function startSlides() { st.slide = true; scheduleSlide(); paintOsd(); TV.toast('Apresentação: uma foto a cada ' + TV.settings.slide + ' s. Backspace para.'); hideSoon(true); }
        function stopSlides() { if (!st.slide) return; st.slide = false; clearTimeout(st.slideTimer); if (st.impl && st.impl.onSlides) st.impl.onSlides(false); }

        // ------------------------------------------------------------ controles que somem
        function showChrome() {
            el.classList.add('is-chrome');
            if (TV.router.top() === layer) document.body.classList.remove('tv-immersive');
            hideSoon();
        }
        function hideSoon(fast) {
            clearTimeout(st.hideTimer);
            st.hideTimer = setTimeout(() => {
                if (TV.router.top() !== layer || TV.focus.current !== hit) return;
                if (st.impl && st.impl.canHide && !st.impl.canHide()) return;
                el.classList.remove('is-chrome');
                document.body.classList.add('tv-immersive');
            }, fast ? 1200 : HIDE_MS);
        }
        function toControls() {
            const b = (st.impl && st.impl.first && st.impl.first()) || controls.querySelector('.tv-f');
            if (b) TV.focus.set(b);
        }
        function toStage() { TV.focus.set(hit, { scroll: false }); showChrome(); }
        function onFocus(cur) {
            el.classList.toggle('is-panel', cur !== hit);
            showChrome();
        }

        function stageOk() {
            if (st.slide) { stopSlides(); TV.toast('Apresentação parada.'); showChrome(); return; }
            if (st.impl && st.impl.ok) st.impl.ok(); else toControls();
        }

        // ------------------------------------------------------------ teclas
        function onKey(cmd, e) {
            const cur = TV.focus.current;
            const onStage = cur === hit;
            if (cmd !== 'ok' && cmd !== 'hold') showChrome();
            if (cmd === 'prev' || cmd === 'next') { go(cmd === 'next' ? 1 : -1); return true; }
            if (cmd === 'info') { TV.actions.details(st.item); return true; }
            // Teclas de mídia do controle remoto valem com o cursor em qualquer lugar do visualizador
            if (cmd === 'play' && st.impl && st.impl.media) { if (TV.media.first()) st.impl.ok(); return true; }
            if ((cmd === 'ff' || cmd === 'rw') && st.impl && st.impl.media) { st.impl.onKey(cmd === 'ff' ? 'right' : 'left', e); return true; }
            if (cmd === 'play' || cmd === 'ff' || cmd === 'rw') return false;
            if (onStage) {
                if (st.slide && (cmd === 'left' || cmd === 'right')) scheduleSlide();
                if (st.impl && st.impl.onKey && st.impl.onKey(cmd, e)) return true;
                if (cmd === 'down') { toControls(); return true; }
                if (cmd === 'up' || cmd === 'left' || cmd === 'right' || cmd === 'mark' || cmd === 'letter' || cmd === 'zoomin' || cmd === 'zoomout') return true;
                return false;
            }
            if (cmd === 'zoomin' || cmd === 'zoomout' || cmd === 'mark') {
                if (st.impl && st.impl.onKey) st.impl.onKey(cmd, e);
                return true;
            }
            const inControls = controls.contains(cur);
            if (inControls && cmd === 'up') { toStage(); return true; }
            if (inControls && cmd === 'down') {
                if (stripBox.hidden) return true;
                const t = stripTrack.querySelector('.is-current') || stripTrack.querySelector('.tv-f');
                if (t) TV.focus.set(t);
                return true;
            }
            if (strip.contains(cur) && cmd === 'down') return true;
            if (cmd === 'left' || cmd === 'right' || cmd === 'up' || cmd === 'down') {
                if ((cmd === 'left' || cmd === 'right') && cur && cur.tvSide) return false;
                // A área da tela cobre tudo: entre controles e faixa, ela não conta como vizinha
                const next = TV.focus.nearest(cur, cmd, TV.focus.candidates(el).filter((x) => x !== hit));
                if (next) TV.focus.set(next);
                return true;
            }
            return false;
        }

        function onBack() {
            if (TV.focus.current !== hit) { toStage(); return true; }
            if (st.slide) { stopSlides(); TV.toast('Apresentação parada.'); showChrome(); return true; }
            if (st.impl && st.impl.onBack && st.impl.onBack()) return true;
            return false;
        }

        setItem(first, {});
        setTimeout(TV.tick, 0);
        if (!opts.list) {
            siblingsOf(first).then((list) => {
                if (!TV.router.all().includes(layer)) return;
                st.list = list;
                paintOsd();
                paintStrip();
                if (st.impl && st.impl.onList) st.impl.onList(list);
            }).catch(() => {});
        }
        return layer;
    }

    /** Mensagem no lugar do arquivo (formato que o navegador não abre, arquivo grande demais...). */
    function message(title, text, item) {
        return h('div', { class: 'tv-v-msg' }, TV.icon(item ? item.kind : 'other'), h('h2', { text: title }), text ? h('p', { text }) : null);
    }
    const explorerBtn = (item) => f(h('button', { class: 'tv-btn' }, TV.icon('open'), 'Abrir no Explorer'), { act: () => TV.exit(item.path), key: 'c:explorer' });

    /** Carrega um script de outro site uma vez só (PDF.js). */
    const scripts = {};
    function loadScript(src) {
        if (!scripts[src]) {
            scripts[src] = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = src;
                s.referrerPolicy = 'no-referrer';
                s.onload = resolve;
                s.onerror = () => { delete scripts[src]; reject(new Error('Sem acesso a ' + new URL(src).host)); };
                document.head.append(s);
            });
        }
        return scripts[src];
    }

    function clock(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        const hh = Math.floor(sec / 3600), mm = Math.floor(sec / 60) % 60, ss = sec % 60;
        const p = (n) => (n < 10 ? '0' : '') + n;
        return (hh ? hh + ':' + p(mm) : mm) + ':' + p(ss);
    }

    /** Linha do tempo (vídeo e música): clique leva ao ponto; o teclado usa ← →. */
    function timelineBar(onSeek) {
        const fill = h('div', { class: 'tv-tl-fill' });
        const bar = h('div', { class: 'tv-tl-bar' }, fill);
        const now = h('span', { class: 'tv-tl-time', text: '0:00' });
        const total = h('span', { class: 'tv-tl-time', text: '0:00' });
        const el = h('div', { class: 'tv-tl' }, now, bar, total);
        bar.addEventListener('click', (e) => {
            const r = bar.getBoundingClientRect();
            onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
        });
        return {
            el,
            set(cur, dur) {
                fill.style.width = dur ? Math.min(100, cur / dur * 100) + '%' : '0';
                now.textContent = clock(cur);
                total.textContent = dur ? clock(dur) : '–:––';
            },
        };
    }

    TV.viewer = { open, siblingsOf, serveUrl, message, explorerBtn, loadScript, clock, timelineBar };

    TV.openItem = function (item, opts) {
        if (!item) return;
        if (item.is_dir) { TV.openFolder(item.path); return; }
        if (VIEWERS[item.kind]) open(item, opts);
        else TV.openDetails(item);
    };
})();
