// tv/core/input.js - Teclado, controle remoto, mouse e controle de videogame viram os mesmos comandos:
// up, down, left, right, ok, hold (Enter segurado / Y), back, home (Backspace segurado), menu, search, help,
// mark, prev, next, zoomin, zoomout, info
(function () {
    const TV = window.TV;
    const HOLD_MS = 550;
    const BACK_HOLD_MS = 700;
    const CURSOR_IDLE_MS = 3000;

    const KEYS = {
        ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
        Enter: 'ok', NumpadEnter: 'ok', Select: 'ok',
        Backspace: 'back', Escape: 'back', BrowserBack: 'back', GoBack: 'back',
        m: 'menu', M: 'menu', ContextMenu: 'menu',
        '/': 'search', '?': 'help', ' ': 'mark',
        '[': 'prev', ']': 'next', MediaTrackPrevious: 'prev', MediaTrackNext: 'next',
        '+': 'zoomin', '=': 'zoomin', '-': 'zoomout',
        i: 'info', I: 'info',
        MediaPlayPause: 'play', MediaPlay: 'play', MediaPause: 'play', MediaFastForward: 'ff', MediaRewind: 'rw',
    };
    // Controles remotos: LG webOS (461) e Samsung Tizen (10009) mandam o Voltar como código;
    // Play/Pause 415/19 (e 10252 no Tizen), avançar 417, voltar 412
    const CODES = { 461: 'back', 10009: 'back', 13: 'ok', 415: 'play', 19: 'play', 10252: 'play', 417: 'ff', 412: 'rw' };

    // Uma tecla de mídia pode chegar duas vezes: como tecla e como ação da central de mídia do sistema.
    // Vale a primeira; a outra, em menos de 400 ms, é ignorada.
    TV.media = {
        at: 0,
        first() { const n = Date.now(); if (n - this.at < 400) return false; this.at = n; return true; },
    };

    let okTimer = 0, okHeld = false, okDown = false;
    let backTimer = 0, backHeld = false, backDown = false;

    function dispatch(cmd, e) {
        const layer = TV.router.top();
        if (!layer) return false;
        if (layer.onKey && layer.onKey(cmd, e)) return true;
        const cur = TV.focus.current;
        const inLayer = cur && layer.el.contains(cur);
        switch (cmd) {
            case 'up': case 'down': case 'left': case 'right':
                if ((cmd === 'left' || cmd === 'right') && inLayer && cur.tvSide) { cur.tvSide(cmd === 'right' ? 1 : -1); return true; }
                TV.focus.move(cmd);
                return true;
            case 'ok': if (inLayer && cur.tvAct) cur.tvAct(); return true;
            case 'hold':
                if (inLayer && cur.tvHold) cur.tvHold();
                else if (inLayer && cur.tvAct) cur.tvAct();
                return true;
            case 'mark': if (inLayer && cur.tvAct) cur.tvAct(); return true;
            case 'back': TV.router.back(); return true;
            case 'home': TV.router.home(); return true;
            case 'menu': TV.places.toggle(); return true;
            case 'search': TV.openSearch(); return true;
            case 'help': TV.help.open(); return true;
            // Fora do vídeo e da música, Play/Pause controla a música que estiver tocando
            case 'play': if (TV.player && TV.player.item && TV.media.first()) TV.player.toggle(); return true;
            case 'ff': case 'rw': if (TV.player && TV.player.item) TV.player.seek(cmd === 'ff' ? 10 : -10); return true;
        }
        return false;
    }

    function typing(e) {
        const t = e.target;
        return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    }

    function onKeyDown(e) {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (TV.gate && TV.gate.waiting) { if (['Enter', ' ', 'NumpadEnter'].includes(e.key) || CODES[e.keyCode] === 'ok') { e.preventDefault(); TV.gate.open(); } return; }
        let cmd = KEYS[e.key] || CODES[e.keyCode];
        // Letras e números: nas pastas, pulam para o primeiro nome com aquela inicial
        if (!cmd && /^[\p{L}\p{N}]$/u.test(e.key)) cmd = 'letter';
        const top = TV.router.top();
        const wantsText = !!(top && top.wantsText);
        // Na busca, qualquer caractere digita (ponto, vírgula, traço...)
        if (!cmd && wantsText && e.key.length === 1) cmd = 'char';
        if (!cmd) return;
        if (typing(e) && cmd !== 'up' && cmd !== 'down' && e.key !== 'Escape' && e.key !== 'Enter') return;
        e.preventDefault();
        hideCursor();
        // Na busca, Backspace apaga na hora e repete segurado (não volta ao Início)
        if (wantsText && e.key === 'Backspace') { dispatch('back', e); return; }
        // Tecla segurada repete só as setas
        if (e.repeat && !REPEAT[cmd] && cmd !== 'ok' && cmd !== 'back' && cmd !== 'letter') return;

        if (cmd === 'ok') {
            if (e.repeat) return;
            okDown = true;
            const cur = TV.focus.current;
            // Sem ações para segurar, o Enter age na hora
            if (!cur || !cur.tvHold) { dispatch('ok', e); return; }
            okHeld = false;
            clearTimeout(okTimer);
            okTimer = setTimeout(() => { okHeld = true; dispatch('hold', e); }, HOLD_MS);
            return;
        }
        if (cmd === 'back') {
            if (e.repeat) return;
            backDown = true;
            backHeld = false;
            clearTimeout(backTimer);
            backTimer = setTimeout(() => { backHeld = true; dispatch('home', e); }, BACK_HOLD_MS);
            return;
        }
        dispatch(cmd, e);
    }

    function onKeyUp(e) {
        const cmd = KEYS[e.key] || CODES[e.keyCode];
        if (cmd === 'ok' && okDown) {
            okDown = false;
            if (okTimer) { clearTimeout(okTimer); okTimer = 0; if (!okHeld && TV.focus.current && TV.focus.current.tvHold) dispatch('ok', e); }
        } else if (cmd === 'back' && backDown) {
            backDown = false;
            clearTimeout(backTimer);
            if (!backHeld) dispatch('back', e);
        }
    }

    // ---------------------------------------------------------------- mouse: mover leva o cursor, clicar abre
    let idle = 0, lastX = -1, lastY = -1;
    function hideCursor() { document.body.classList.add('tv-nocursor'); }
    function onMouseMove(e) {
        // Só movimento de verdade: uma lista que rola embaixo do mouse parado não muda o foco
        if (e.screenX === lastX && e.screenY === lastY) return;
        lastX = e.screenX; lastY = e.screenY;
        document.body.classList.remove('tv-nocursor');
        clearTimeout(idle);
        idle = setTimeout(hideCursor, CURSOR_IDLE_MS);
        const layer = TV.router.top();
        const el = e.target.closest && e.target.closest('.tv-f');
        if (layer && el && layer.el.contains(el) && el !== TV.focus.current) { layer.touched = true; TV.focus.set(el, { scroll: false }); }
    }
    function onClick(e) {
        if (TV.gate && TV.gate.waiting) { TV.gate.open(); return; }
        const layer = TV.router.top();
        const el = e.target.closest && e.target.closest('.tv-f');
        if (!layer || !el || !layer.el.contains(el)) return;
        e.preventDefault();
        TV.focus.set(el, { scroll: false });
        if (el.tvAct) el.tvAct();
    }
    function onContextMenu(e) {
        // Botão direito = "mais" (o mesmo que Enter segurado)
        const layer = TV.router.top();
        const el = e.target.closest && e.target.closest('.tv-f');
        if (!layer || !el || !layer.el.contains(el)) return;
        e.preventDefault();
        TV.focus.set(el, { scroll: false });
        if (el.tvHold) el.tvHold();
    }

    // ---------------------------------------------------------------- controle de videogame (Gamepad API)
    // Botões do mapeamento padrão: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Select, 9 Start, 12-15 direcional
    const PAD = { 0: 'ok', 1: 'back', 2: 'mark', 3: 'hold', 4: 'prev', 5: 'next', 6: 'zoomout', 7: 'zoomin', 8: 'search', 9: 'menu', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
    const REPEAT = { up: 1, down: 1, left: 1, right: 1 };
    let padTimer = 0;
    const was = {}, nextAt = {}, downAt = {};
    function pollPad() {
        const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((g) => g && g.connected) : [];
        if (!pads.length) { clearInterval(padTimer); padTimer = 0; TV.setPad(false); return; }
        const gp = pads[0];
        const ax = gp.axes || [];
        const now = Date.now();
        Object.keys(PAD).forEach((b) => {
            const cmd = PAD[b];
            let pressed = !!(gp.buttons[b] && gp.buttons[b].pressed);
            if (b === '12' && ax[1] < -0.6) pressed = true;
            if (b === '13' && ax[1] > 0.6) pressed = true;
            if (b === '14' && ax[0] < -0.6) pressed = true;
            if (b === '15' && ax[0] > 0.6) pressed = true;
            if (TV.gate && TV.gate.waiting) { if (pressed && !was[b] && cmd === 'ok') TV.gate.open(); was[b] = pressed; return; }
            if (pressed && !was[b]) {
                downAt[b] = now;
                nextAt[b] = now + 380;
                hideCursor();
                if (cmd !== 'back') dispatch(cmd);
            } else if (pressed && was[b]) {
                if (REPEAT[cmd] && now >= nextAt[b]) { nextAt[b] = now + 110; dispatch(cmd); }
                // B segurado: volta ao Início
                if (cmd === 'back' && downAt[b] && now - downAt[b] >= BACK_HOLD_MS) { downAt[b] = 0; dispatch('home'); }
            } else if (!pressed && was[b] && cmd === 'back' && downAt[b]) {
                dispatch('back');
            }
            was[b] = pressed;
        });
    }
    function startPad() {
        TV.setPad(true);
        if (!padTimer) padTimer = setInterval(pollPad, 50);
    }

    function init() {
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        document.addEventListener('mousemove', onMouseMove, { passive: true });
        document.addEventListener('click', onClick);
        document.addEventListener('contextmenu', onContextMenu);
        // Um clique nunca deixa o foco nativo num botão (o Enter seguinte acionaria duas vezes)
        document.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('.tv-f')) e.preventDefault(); });
        window.addEventListener('gamepadconnected', () => { startPad(); TV.toast('Controle conectado'); });
        idle = setTimeout(hideCursor, CURSOR_IDLE_MS);
    }

    TV.input = { init, dispatch };
})();
