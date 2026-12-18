// tv/viewers/video.js - Vídeo em tela cheia: Enter pausa, ← → voltam e avançam 10 s, legendas .srt/.vtt
// ao lado do vídeo, e o ponto onde parou fica guardado no servidor ("Continuar assistindo" no Início).
(function () {
    const TV = window.TV;
    const { h, f } = TV;
    const SAVE_EVERY_MS = 10000;
    const SKIP = 10;

    // ---------------------------------------------------------------- onde cada vídeo parou (data/tv_state.json)
    const csrf = () => (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
    TV.progress = {
        list: () => TV.api.get('tv', { action: 'progress' }),
        async of(path) {
            const res = await TV.api.get('tv', { action: 'progress', path });
            return res.success && res.items.length ? res.items[0] : null;
        },
        /** keepalive: a gravação termina mesmo saindo da página. */
        save(path, pos, dur) {
            const body = new URLSearchParams({ action: 'progress_set', path, pos: String(pos || 0), dur: String(dur || 0) });
            TV.progress.changed = true;
            return fetch('api/tv.php', { method: 'POST', credentials: 'same-origin', keepalive: true, body, headers: { 'X-CSRF-Token': csrf() } }).catch(() => {});
        },
        changed: false,
    };

    TV.VIEWERS.video = function (item, sh) {
        if (TV.player) TV.player.pause();
        const video = h('video', { class: 'tv-video', playsinline: true, preload: 'metadata' });
        const big = h('div', { class: 'tv-bigplay', hidden: true }, TV.icon('play'));
        const stage = h('div', { class: 'tv-video-wrap' }, video, big);
        const tl = TV.viewer.timelineBar((frac) => { if (video.duration) { video.currentTime = frac * video.duration; sh.showChrome(); } });
        let lastSave = 0, ended = false, done = false, nextTimer = 0;

        const btn = (ic, label, act, key) => f(h('button', { class: 'tv-btn' }, ic ? TV.icon(ic) : null, h('span', { text: label })), { act, key });
        const playBtn = btn('pause', 'Pausar', () => toggle(), 'c:play');
        const subBtn = btn(null, 'Legendas', () => cycleSub(1), 'c:subs');
        subBtn.tvSide = (d) => cycleSub(d);
        subBtn.hidden = true;
        const controls = [
            playBtn,
            btn('back10', '10 s', () => skip(-SKIP), 'c:back'),
            btn('fwd10', '10 s', () => skip(SKIP), 'c:fwd'),
            btn(null, 'Do início', () => { video.currentTime = 0; video.play().catch(() => {}); }, 'c:start'),
            subBtn,
        ];

        // ------------------------------------------------------------ legendas
        let tracks = [], sub = -1;
        TV.api.get('subtitle', { video: item.path }).then((res) => {
            if (done || !res.success || !res.tracks.length) return;
            tracks = res.tracks;
            tracks.forEach((t, i) => {
                video.append(h('track', { kind: 'subtitles', src: 'api/subtitle.php?path=' + encodeURIComponent(t.path), srclang: t.lang || 'pt', label: t.label }));
            });
            // Liga a primeira em português (ou a única)
            const pt = tracks.findIndex((t) => /^pt/i.test(t.lang));
            setSub(pt >= 0 ? pt : 0);
            subBtn.hidden = false;
        }).catch(() => {});
        function setSub(i) {
            sub = i;
            Array.from(video.textTracks).forEach((t, k) => { t.mode = k === i ? 'showing' : 'disabled'; });
            subBtn.lastChild.textContent = 'Legendas: ' + (i < 0 ? 'desligadas' : (tracks.length > 1 ? tracks[i].label : 'ligadas'));
        }
        function cycleSub(d) { const n = tracks.length + 1; setSub(((sub + 1 + d) % n + n) % n - 1); }

        // ------------------------------------------------------------ tocar, pausar, pular
        function toggle() { if (video.paused || video.ended) video.play().catch(() => {}); else video.pause(); }
        function skip(s) {
            if (!video.duration) return;
            video.currentTime = Math.max(0, Math.min(video.duration - 0.5, video.currentTime + s));
            sh.showChrome();
        }
        function paint() {
            const paused = video.paused;
            playBtn.firstChild.replaceWith(TV.icon(paused ? 'play' : 'pause'));
            playBtn.lastChild.textContent = paused ? 'Tocar' : 'Pausar';
            big.hidden = !paused || !video.duration;
            sh.el.classList.toggle('is-paused', paused);
        }
        function save(force) {
            if (!video.duration || !isFinite(video.duration)) return;
            const now = Date.now();
            if (!force && now - lastSave < SAVE_EVERY_MS) return;
            lastSave = now;
            TV.progress.save(item.path, ended ? video.duration : video.currentTime, video.duration);
        }

        video.addEventListener('play', () => { if (!done) { paint(); sh.showChrome(); } });
        video.addEventListener('pause', () => { if (!done) { paint(); save(true); sh.showChrome(); } });
        video.addEventListener('timeupdate', () => { tl.set(video.currentTime, video.duration); if (!video.paused) save(false); });
        video.addEventListener('durationchange', () => tl.set(video.currentTime, video.duration));
        video.addEventListener('ended', () => {
            ended = true;
            save(true);
            // O próximo vídeo da pasta começa sozinho, como num seriado
            const next = sh.neighbor(1, 'video', false);
            if (next) {
                TV.toast('A seguir: ' + next.name, 4000);
                nextTimer = setTimeout(() => { if (!done && sh.isTop()) sh.setItem(next); }, 4000);
            }
        });
        video.addEventListener('error', () => {
            if (done) return;
            stage.replaceChildren(TV.viewer.message('Este vídeo não toca no navegador', 'Formato .' + (item.ext || '?') + '. Os navegadores tocam MP4 (H.264) e WebM. É possível abrir no Explorer ou baixar.', item));
            controls.slice(0, 4).forEach((b) => { b.hidden = true; });
        });
        video.addEventListener('click', toggle);

        // Continua de onde parou
        TV.progress.of(item.path).then((p) => {
            if (done) return;
            const start = () => { video.play().catch(() => { paint(); }); };
            if (p && p.pos > 0) {
                const seek = () => { video.currentTime = p.pos; start(); };
                if (video.readyState >= 1) seek(); else video.addEventListener('loadedmetadata', seek, { once: true });
                TV.toast('Continuando de ' + TV.viewer.clock(p.pos) + '. “Do início” recomeça.', 4500);
            } else if (video.readyState >= 1) start(); else video.addEventListener('loadedmetadata', start, { once: true });
        }).catch(() => video.play().catch(() => {}));
        video.src = sh.serveUrl(item);
        paint();

        const onLeave = () => save(true);
        window.addEventListener('pagehide', onLeave);

        // Central de mídia do sistema (teclas de mídia do teclado e de alguns controles remotos)
        if ('mediaSession' in navigator) {
            const ms = navigator.mediaSession;
            const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch (e) { /* ação não suportada */ } };
            try { ms.metadata = new MediaMetadata({ title: item.name.replace(/\.[^.]+$/, ''), album: TV.fmt.folderLabel(TV.fmt.parentOf(item.path)), artist: 'KodeWeb Explorer' }); } catch (e) { /* sem MediaMetadata */ }
            set('play', () => { if (TV.media.first()) video.play().catch(() => {}); });
            set('pause', () => { if (TV.media.first()) video.pause(); });
            set('seekbackward', () => skip(-SKIP));
            set('seekforward', () => skip(SKIP));
            set('previoustrack', null);
            set('nexttrack', () => sh.go(1, 'video'));
            set('stop', null);
        }

        return {
            stage, controls, timeline: tl.el,
            hints: [{ k: 'Enter', p: 'A', label: 'Pausar' }, { k: '← →', label: '10 s' }, { k: '↓', label: 'Controles' }],
            canHide: () => !video.paused,
            first: () => playBtn,
            status: () => '',
            ok: toggle,
            media: true,
            // Outra tela por cima (busca, pasta): o vídeo pausa
            onHide() { video.pause(); },
            onKey(cmd) {
                if (cmd === 'left' || cmd === 'right') { skip(cmd === 'right' ? SKIP : -SKIP); return true; }
                if (cmd === 'mark') { toggle(); return true; }
                if (cmd === 'up') { sh.showChrome(); return true; }
                return false;
            },
            destroy() {
                done = true;
                clearTimeout(nextTimer);
                window.removeEventListener('pagehide', onLeave);
                // A central de mídia volta para a música (se houver)
                if (TV.player && TV.player.item) TV.player.claimSession();
                else if ('mediaSession' in navigator) {
                    navigator.mediaSession.metadata = null;
                    ['play', 'pause', 'seekbackward', 'seekforward', 'nexttrack'].forEach((a) => { try { navigator.mediaSession.setActionHandler(a, null); } catch (e) { /* nada */ } });
                }
                save(true);
                video.pause();
                video.removeAttribute('src');
                video.load();
            },
        };
    };
})();
