// tv/viewers/audio.js - Música: uma fila com as músicas da pasta, que continua tocando pelas outras telas
// (mini-player no canto, "Tocando agora" em Locais) e responde às teclas de mídia (Media Session).
(function () {
    const TV = window.TV;
    const { h, f, fmt } = TV;
    const SKIP = 10;

    // ---------------------------------------------------------------- o player global
    const audio = new Audio();
    audio.preload = 'auto';
    const subs = new Set();
    const st = { list: [], index: -1 };
    const emit = (what) => subs.forEach((fn) => { try { fn(what); } catch (e) { /* tela já fechada */ } });

    const player = {
        audio,
        get item() { return st.index >= 0 ? st.list[st.index] : null; },
        get list() { return st.list; },
        get index() { return st.index; },
        get playing() { return !audio.paused; },
        on(fn) { subs.add(fn); return () => subs.delete(fn); },
        /** Toca a lista a partir do item (só as músicas entram na fila). */
        play(list, item) {
            const songs = list.filter((x) => x.kind === 'audio');
            let i = songs.findIndex((x) => x.path === item.path);
            if (i < 0) { songs.unshift(item); i = 0; }
            st.list = songs;
            load(i);
        },
        /** Troca a fila sem interromper a música atual (a lista da pasta chegou depois). */
        requeue(list) {
            const cur = player.item;
            if (!cur) return;
            const songs = list.filter((x) => x.kind === 'audio');
            const i = songs.findIndex((x) => x.path === cur.path);
            if (i < 0) return;
            st.list = songs;
            st.index = i;
            emit('state');
            paintMini();
        },
        toggle() { if (!player.item) return; if (audio.paused) audio.play().catch(() => {}); else audio.pause(); },
        pause() { if (!audio.paused) audio.pause(); },
        next() { if (st.index + 1 < st.list.length) load(st.index + 1); else TV.toast('Esta é a última música da fila.'); },
        prev() {
            // Como nos players de música: depois de 3 s, volta ao começo da mesma
            if (audio.currentTime > 3 || st.index === 0) { audio.currentTime = 0; return; }
            load(st.index - 1);
        },
        seek(s) { if (audio.duration) audio.currentTime = Math.max(0, Math.min(audio.duration - 0.3, audio.currentTime + s)); },
        seekTo(frac) { if (audio.duration) audio.currentTime = frac * audio.duration; },
        stop() {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
            st.list = [];
            st.index = -1;
            if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
            emit('track');
            paintMini();
        },
    };
    TV.player = player;

    function load(i) {
        st.index = i;
        const it = st.list[i];
        audio.src = TV.viewer.serveUrl(it);
        audio.play().catch(() => {});
        TV.recent.add(it);
        session(it);
        emit('track');
        paintMini();
    }

    audio.addEventListener('ended', () => {
        if (st.index + 1 < st.list.length) load(st.index + 1);
        else { emit('state'); paintMini(); }
    });
    ['play', 'pause'].forEach((ev) => audio.addEventListener(ev, () => { emit('state'); paintMini(); }));
    audio.addEventListener('timeupdate', () => emit('time'));
    audio.addEventListener('durationchange', () => emit('time'));
    audio.addEventListener('error', () => {
        if (!player.item) return;
        TV.toast('Não foi possível tocar “' + player.item.name + '” (formato .' + (player.item.ext || '?') + ').', 4000);
        if (st.index + 1 < st.list.length) setTimeout(() => load(st.index + 1), 800);
    });

    // Teclas de mídia do teclado, do controle remoto e da central de mídia do sistema
    function session(it) {
        if (!('mediaSession' in navigator)) return;
        const folder = fmt.folderLabel(fmt.parentOf(it.path));
        navigator.mediaSession.metadata = new MediaMetadata({ title: it.name.replace(/\.[^.]+$/, ''), album: folder, artist: 'KodeWeb Explorer' });
        const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch (e) { /* ação não suportada */ } };
        set('play', () => { if (TV.media.first()) audio.play().catch(() => {}); });
        set('pause', () => { if (TV.media.first()) audio.pause(); });
        set('previoustrack', () => player.prev());
        set('nexttrack', () => player.next());
        set('seekbackward', () => player.seek(-SKIP));
        set('seekforward', () => player.seek(SKIP));
        set('stop', () => player.stop());
    }

    // ---------------------------------------------------------------- mini-player (canto da tela, fora do visualizador)
    const miniName = h('span', { class: 'tv-mp-name' });
    const miniState = h('span', { class: 'tv-mp-state' });
    const miniFill = h('div', { class: 'tv-mp-fill' });
    const mini = h('div', { class: 'tv-mp', hidden: true, title: 'Abrir a música' },
        TV.icon('audio', 'tv-mp-icon'), h('div', { class: 'tv-mp-text' }, miniName, miniState), h('div', { class: 'tv-mp-bar' }, miniFill));
    mini.addEventListener('click', () => openNowPlaying());
    document.body.append(mini);
    function paintMini() {
        const it = player.item;
        const top = TV.router && TV.router.top();
        const inViewer = top && top.name === 'viewer' && top.el.dataset.kind === 'audio';
        mini.hidden = !it || inViewer;
        document.body.classList.toggle('tv-has-mp', !mini.hidden);
        if (!it) return;
        miniName.textContent = it.name;
        miniState.textContent = (audio.paused ? 'Pausada' : 'Tocando') + (st.list.length > 1 ? ' · ' + (st.index + 1) + ' de ' + st.list.length : '');
    }
    audio.addEventListener('timeupdate', () => { if (!mini.hidden) miniFill.style.width = audio.duration ? (audio.currentTime / audio.duration * 100) + '%' : '0'; });
    // A cada troca de tela, o mini-player some ou aparece
    setInterval(paintMini, 1000);

    function openNowPlaying() {
        const it = player.item;
        if (it) TV.viewer.open(it, { list: st.list });
    }
    player.openNowPlaying = openNowPlaying;
    player.claimSession = () => { if (player.item) session(player.item); };
    player.paintMini = paintMini;

    // ---------------------------------------------------------------- o visualizador de música
    TV.VIEWERS.audio = function (item, sh) {
        const cover = h('div', { class: 'tv-thumb tv-audio-cover', dataset: { kind: 'audio' } }, TV.icon('audio'));
        const name = h('h1', { class: 'tv-audio-name' });
        const where = h('div', { class: 'tv-audio-where' });
        const queue = h('div', { class: 'tv-audio-queue' });
        const stage = h('div', { class: 'tv-audio' }, cover, h('div', { class: 'tv-audio-info' }, h('div', { class: 'tv-v-kind', text: 'Tocando agora' }), name, where, queue));
        const tl = TV.viewer.timelineBar((frac) => player.seekTo(frac));

        const btn = (ic, label, act, key) => f(h('button', { class: 'tv-btn' }, ic ? TV.icon(ic) : null, label ? h('span', { text: label }) : null), { act, key });
        const playBtn = btn('pause', 'Pausar', () => player.toggle(), 'c:play');
        const controls = [
            btn('prev', 'Anterior', () => player.prev(), 'c:prev'),
            playBtn,
            btn('next', 'Próxima', () => player.next(), 'c:next'),
            btn('back10', '10 s', () => player.seek(-SKIP), 'c:back'),
            btn('fwd10', '10 s', () => player.seek(SKIP), 'c:fwd'),
            btn(null, 'Parar', () => { player.stop(); TV.router.back(); }, 'c:stop'),
        ];

        // Abriu outra música (não a que já toca): começa a fila por ela
        const start = () => {
            if (player.item && player.item.path === item.path) return;
            player.play(sh.list.length > 1 ? sh.list : [item], item);
        };
        start();

        // Capa: a da pasta (primeira foto), se houver
        TV.api.summary(fmt.parentOf(item.path)).then((s) => {
            if (s && s.cover) TV.lazy.thumb(cover, TV.thumbUrl({ path: s.cover, modified: 0 }, 480), true);
        }).catch(() => {});

        function paint() {
            const it = player.item || item;
            name.textContent = it.name.replace(/\.[^.]+$/, '');
            where.textContent = fmt.folderLabel(fmt.parentOf(it.path)) + (player.list.length > 1 ? ' · faixa ' + (player.index + 1) + ' de ' + player.list.length : '');
            const paused = audio.paused;
            playBtn.firstChild.replaceWith(TV.icon(paused ? 'play' : 'pause'));
            playBtn.lastChild.textContent = paused ? 'Tocar' : 'Pausar';
            // As próximas da fila
            const nexts = player.list.slice(player.index + 1, player.index + 4);
            queue.replaceChildren(...(nexts.length ? [h('div', { class: 'tv-audio-qt', text: 'A seguir' })].concat(nexts.map((x) => h('div', { class: 'tv-audio-qi', text: x.name }))) : []));
        }
        const off = player.on((what) => {
            if (what === 'time') { tl.set(audio.currentTime, audio.duration); return; }
            // A fila andou sozinha: a tela acompanha (sem recomeçar a música)
            if (what === 'track' && player.item && player.item.path !== sh.item.path) { sh.setItem(player.item); return; }
            paint();
        });
        paint();
        tl.set(audio.currentTime, audio.duration);
        paintMini();

        return {
            stage, controls, timeline: tl.el,
            hints: [{ k: 'Enter', p: 'A', label: 'Pausar' }, { k: '← →', label: '10 s' }, { k: '↓', label: 'Controles' }],
            canHide: () => false,
            first: () => playBtn,
            ok: () => player.toggle(),
            media: true,
            onList: (list) => { if (player.item && player.item.path === item.path) player.requeue(list); },
            onKey(cmd) {
                if (cmd === 'left' || cmd === 'right') { player.seek(cmd === 'right' ? SKIP : -SKIP); return true; }
                if (cmd === 'mark') { player.toggle(); return true; }
                if (cmd === 'up') return true;
                return false;
            },
            destroy() { off(); setTimeout(paintMini, 0); },
        };
    };
})();
