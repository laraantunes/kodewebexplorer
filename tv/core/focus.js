// tv/core/focus.js - O cursor único: foco, moldura que desliza e navegação espacial pelas setas
(function () {
    const TV = window.TV;
    const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) document.documentElement.classList.add('tv-rm');

    let cur = null;
    let ring = null;

    const target = (el) => (el.dataset.ring === 'thumb' && el.querySelector('.tv-thumb')) || el;
    const rectOf = (el) => target(el).getBoundingClientRect();
    const usable = (el) => !el.disabled && el.getClientRects().length > 0;

    function place(anim) {
        if (!ring) return;
        if (!cur || !cur.isConnected || !usable(cur)) { ring.classList.remove('on'); return; }
        const t = target(cur);
        const r = t.getBoundingClientRect();
        // Se o item saiu da área visível durante uma rolagem (ex.: toque no celular), esconde a moldura
        const v = t.closest('.tv-scroll');
        if (v) {
            const c = v.getBoundingClientRect();
            if (r.bottom <= c.top + 2 || r.top >= c.bottom - 2) { ring.classList.remove('on'); return; }
        }
        const hz = t.closest('.tv-shelf');
        if (hz) {
            const c = hz.getBoundingClientRect();
            if (r.right <= c.left + 2 || r.left >= c.right - 2) { ring.classList.remove('on'); return; }
        }
        const pad = t === cur && cur.classList.contains('tv-tile') ? 4 : (cur.dataset.ringPad ? Number(cur.dataset.ringPad) : 4);
        const radius = parseFloat(getComputedStyle(t).borderTopLeftRadius) || 0;
        ring.classList.toggle('anim', !!anim && ring.classList.contains('on'));
        ring.classList.toggle('is-flat', cur.dataset.ring === 'flat');
        ring.style.transform = 'translate(' + (r.left - pad) + 'px,' + (r.top - pad) + 'px)';
        ring.style.width = (r.width + pad * 2) + 'px';
        ring.style.height = (r.height + pad * 2) + 'px';
        ring.style.borderRadius = (radius + pad) + 'px';
        ring.classList.add('on');
    }

    /** Rola o contêiner (vertical e horizontal) só o necessário para o item ficar à vista, com folga. */
    function reveal(el, instant) {
        const t = target(el);
        const behavior = instant || reduced ? 'auto' : 'smooth';
        const v = t.closest('.tv-scroll');
        if (v) {
            const c = v.getBoundingClientRect(), r = t.getBoundingClientRect();
            const m = Math.min(c.height * 0.18, 120);
            let top = null;
            if (r.top < c.top + m) top = v.scrollTop - (c.top + m - r.top);
            else if (r.bottom > c.bottom - m) top = v.scrollTop + (r.bottom - (c.bottom - m));
            // Na primeira linha de itens a rolagem volta ao topo (o título reaparece)
            const f0 = v.querySelector('.tv-f');
            if (f0 && Math.abs(target(f0).getBoundingClientRect().top - r.top) < 2) top = 0;
            if (top !== null) v.scrollTo({ top: Math.max(0, top), behavior });
        }
        const hz = t.closest('.tv-shelf');
        if (hz) {
            const c = hz.getBoundingClientRect(), r = t.getBoundingClientRect();
            const m = Math.min(c.width * 0.08, 96);
            let left = null;
            if (r.left < c.left + m) left = hz.scrollLeft - (c.left + m - r.left);
            else if (r.right > c.right - m) left = hz.scrollLeft + (r.right - (c.right - m));
            if (left !== null) hz.scrollTo({ left: Math.max(0, left), behavior });
        }
    }

    function set(el, o) {
        o = o || {};
        if (!el) return;
        if (cur && cur !== el) cur.classList.remove('is-focus');
        cur = el;
        el.classList.add('is-focus');
        const layer = TV.router && TV.router.top();
        if (layer) {
            layer.lastFocus = el;
            if (layer.onFocus) layer.onFocus(el);
        }
        if (o.scroll !== false) reveal(el, o.instant);
        place(!o.instant);
    }

    function candidates(scope) {
        return Array.from(scope.querySelectorAll('.tv-f')).filter(usable);
    }

    /** Escolhe o vizinho mais próximo na direção, pela posição real na tela. */
    function nearest(from, dir, list) {
        const a = rectOf(from);
        const acx = a.left + a.width / 2, acy = a.top + a.height / 2;
        let best = null, bestScore = Infinity;
        for (const el of list) {
            if (el === from) continue;
            const b = rectOf(el);
            const bcx = b.left + b.width / 2, bcy = b.top + b.height / 2;
            let main, orth;
            if (dir === 'right' || dir === 'left') {
                if (dir === 'right' ? bcx <= acx + 1 : bcx >= acx - 1) continue;
                main = dir === 'right' ? b.left - a.right : a.left - b.right;
                orth = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
                if (orth > 0) orth += Math.abs(bcy - acy) * 0.5;
            } else {
                if (dir === 'down' ? bcy <= acy + 1 : bcy >= acy - 1) continue;
                main = dir === 'down' ? b.top - a.bottom : a.top - b.bottom;
                orth = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
                // Entre vários alinhados, o que começa mais perto da coluna atual
                orth += Math.abs(b.left - a.left) * 0.05;
            }
            const score = Math.max(0, main) + orth * 3;
            if (score < bestScore) { bestScore = score; best = el; }
        }
        return best;
    }

    function move(dir) {
        const layer = TV.router.top();
        if (!layer) return false;
        const list = candidates(layer.el);
        if (!list.length) return false;
        if (!cur || !layer.el.contains(cur) || !usable(cur)) { set(list[0]); return true; }
        const next = nearest(cur, dir, list);
        if (next) { set(next); return true; }
        return false;
    }

    /** Foco inicial de uma camada: o lembrado, o pedido pela tela, ou o primeiro. */
    function enter(layer, prefer) {
        const list = candidates(layer.el);
        let el = prefer && prefer.isConnected && layer.el.contains(prefer) ? prefer : null;
        if (!el && layer.lastKey) el = layer.el.querySelector('.tv-f[data-fkey="' + CSS.escape(layer.lastKey) + '"]');
        if (!el && layer.first) el = layer.first();
        if (!el) el = list[0];
        if (el) set(el, { instant: true });
        else { if (cur) cur.classList.remove('is-focus'); cur = null; place(false); }
    }

    function init() {
        ring = document.getElementById('tv-ring');
        // A moldura acompanha a rolagem e mudanças de tamanho
        let raf = 0;
        const follow = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(false); }); };
        document.addEventListener('scroll', follow, true);
        window.addEventListener('resize', follow);
        if ('ResizeObserver' in window) new ResizeObserver(follow).observe(document.body);
    }

    TV.focus = {
        init, set, move, enter, place, reveal, nearest, candidates,
        get current() { return cur; },
        rememberKey(layer) { if (cur && cur.dataset.fkey) layer.lastKey = cur.dataset.fkey; },
    };
})();
