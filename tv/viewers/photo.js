// tv/viewers/photo.js - Foto em tela cheia: ← → trocam de foto, + − dão zoom (com mapa da posição),
// setas movem a foto ampliada, Girar e Apresentação nos controles. A próxima foto já vem carregada.
(function () {
    const TV = window.TV;
    const { h, f } = TV;
    const ZOOMS = [1, 1.5, 2, 3, 4];
    const PAN_STEP = 0.18;

    TV.VIEWERS.image = function (item, sh) {
        const st = { z: 0, rot: 0, tx: 0, ty: 0, nw: 0, nh: 0, failed: false };
        const img = h('img', { class: 'tv-photo-img', alt: '', draggable: 'false' });
        const miniImg = h('img', { alt: '' });
        const miniView = h('div', { class: 'tv-mini-view' });
        const mini = h('div', { class: 'tv-minimap', hidden: true }, miniImg, miniView);
        const zoomTag = h('div', { class: 'tv-zoomtag', hidden: true });
        const stage = h('div', { class: 'tv-photo' }, img, mini, zoomTag);

        const full = sh.serveUrl(item);
        const thumb = item.thumb ? TV.thumbUrl(item, 720) : null;
        // Primeiro a miniatura (já está no cache, aparece na hora); a foto inteira entra por cima quando chega
        img.onload = () => { st.nw = img.naturalWidth; st.nh = img.naturalHeight; layout(); stage.classList.add('is-ready'); };
        img.onerror = () => { if (img.src.indexOf('serve.php') < 0 && !st.failed) { img.src = full; return; } fail(); };
        img.src = thumb || full;
        miniImg.src = thumb || full;
        if (thumb) {
            const big = new Image();
            big.decoding = 'async';
            big.onload = () => { if (!st.done) img.src = full; };
            big.onerror = () => { if (!st.nw) fail(); };
            big.src = full;
        }
        // A próxima foto (e a anterior) já ficam no cache
        const preload = () => [1, -1].forEach((d) => { const n = sh.neighbor(d, 'image', sh.sliding); if (n) { const p = new Image(); p.src = sh.serveUrl(n); } });
        setTimeout(preload, 400);

        function fail() {
            st.failed = true;
            stage.replaceChildren(TV.viewer.message('O navegador não mostra esta foto', 'Formato .' + (item.ext || '?') + '. É possível abrir no Explorer ou baixar.', item));
        }

        function dims() {
            const W = stage.clientWidth, H = stage.clientHeight;
            const turned = st.rot % 180 !== 0;
            const rw = turned ? st.nh : st.nw, rh = turned ? st.nw : st.nh;
            const fit = rw && rh ? Math.min(W / rw, H / rh) : 1;
            const z = ZOOMS[st.z];
            return { W, H, rw, rh, fit, z, vw: rw * fit * z, vh: rh * fit * z };
        }
        function clamp(d) {
            const mx = Math.max(0, (d.vw - d.W) / 2), my = Math.max(0, (d.vh - d.H) / 2);
            st.tx = Math.max(-mx, Math.min(mx, st.tx));
            st.ty = Math.max(-my, Math.min(my, st.ty));
        }
        function layout() {
            if (!st.nw) return;
            const d = dims();
            clamp(d);
            img.style.width = st.nw * d.fit + 'px';
            img.style.height = st.nh * d.fit + 'px';
            img.style.transform = 'translate(-50%,-50%) translate(' + st.tx + 'px,' + st.ty + 'px) rotate(' + st.rot + 'deg) scale(' + d.z + ')';
            // Mapa: a foto inteira pequena e o retângulo da parte que aparece
            mini.hidden = st.z === 0;
            zoomTag.hidden = st.z === 0;
            zoomTag.textContent = Math.round(d.z * 100) + '%';
            if (st.z > 0) {
                const bw = Math.min(TV.remPx(13), TV.remPx(13) * d.rw / d.rh), bh = bw * d.rh / d.rw;
                mini.style.width = bw + 'px';
                mini.style.height = bh + 'px';
                const s = bw / d.rw;
                miniImg.style.width = st.nw * s + 'px';
                miniImg.style.height = st.nh * s + 'px';
                miniImg.style.transform = 'translate(-50%,-50%) rotate(' + st.rot + 'deg)';
                const fw = Math.min(1, d.W / d.vw), fh = Math.min(1, d.H / d.vh);
                miniView.style.left = (0.5 - st.tx / d.vw - fw / 2) * 100 + '%';
                miniView.style.top = (0.5 - st.ty / d.vh - fh / 2) * 100 + '%';
                miniView.style.width = fw * 100 + '%';
                miniView.style.height = fh * 100 + '%';
            }
            sh.setStatus(st.rot ? 'Girada ' + st.rot + '°' : '');
        }
        function zoom(d) {
            const z = Math.max(0, Math.min(ZOOMS.length - 1, st.z + d));
            if (z === st.z) return;
            // Mantém o mesmo ponto no centro
            const k = ZOOMS[z] / ZOOMS[st.z];
            st.tx *= k; st.ty *= k;
            st.z = z;
            if (z === 0) { st.tx = 0; st.ty = 0; }
            layout();
        }
        function pan(dx, dy) {
            const d = dims();
            st.tx -= dx * d.W * PAN_STEP;
            st.ty -= dy * d.H * PAN_STEP;
            layout();
        }
        function rotate() { st.rot = (st.rot + 90) % 360; st.tx = 0; st.ty = 0; layout(); }

        const onResize = () => layout();
        window.addEventListener('resize', onResize);

        const btn = (label, act, key, side) => f(h('button', { class: 'tv-btn', text: label }), { act, key, side });
        const slideBtn = btn('', () => toggleSlides(), 'c:slides');
        const paintSlide = () => { slideBtn.textContent = sh.sliding ? 'Parar a apresentação' : 'Apresentação'; };
        function toggleSlides() { if (sh.sliding) { sh.stopSlides(); TV.toast('Apresentação parada.'); } else { sh.startSlides(); sh.toStage(); } paintSlide(); }
        paintSlide();
        const controls = [
            btn('Zoom −', () => zoom(-1), 'c:zout'),
            btn('Zoom +', () => zoom(1), 'c:zin'),
            btn('Girar', rotate, 'c:rot'),
            slideBtn,
        ];

        return {
            stage, controls,
            hints: [{ k: '← →', label: 'Fotos' }, { k: '+ −', p: 'LT RT', label: 'Zoom' }, { k: '↓', label: 'Controles' }],
            canHide: () => true,
            onSlides: paintSlide,
            onList: preload,
            onKey(cmd) {
                const zoomed = st.z > 0;
                if (cmd === 'zoomin') { zoom(1); return true; }
                if (cmd === 'zoomout') { zoom(-1); return true; }
                if (zoomed && (cmd === 'left' || cmd === 'right' || cmd === 'up' || cmd === 'down')) {
                    pan(cmd === 'left' ? -1 : cmd === 'right' ? 1 : 0, cmd === 'up' ? -1 : cmd === 'down' ? 1 : 0);
                    return true;
                }
                if (cmd === 'left' || cmd === 'right') {
                    const n = sh.neighbor(cmd === 'right' ? 1 : -1, 'image', sh.sliding);
                    if (n) sh.setItem(n); else TV.toast(cmd === 'right' ? 'Esta é a última foto da pasta.' : 'Esta é a primeira foto da pasta.');
                    return true;
                }
                if (cmd === 'up') { sh.showChrome(); return true; }
                return false;
            },
            onBack() { if (st.z > 0) { st.z = 0; st.tx = 0; st.ty = 0; layout(); return true; } return false; },
            destroy() { st.done = true; window.removeEventListener('resize', onResize); img.onload = img.onerror = null; },
        };
    };
})();
