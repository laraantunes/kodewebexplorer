// tv/core/api.js - Chamadas à API do Explorer (mesma sessão e token CSRF) e carregamento sob demanda
(function () {
    const TV = window.TV;
    const csrf = () => (document.querySelector('meta[name="csrf-token"]') || {}).content || '';

    async function handle(res) {
        if (res.status === 403) throw new Error('Sessão expirada. Recarregue a página.');
        if (!res.ok) throw new Error('Erro ' + res.status + ' no servidor.');
        const json = await res.json();
        // Sessão encerrada em outra aba: volta para o login
        if (json && json.redirect && (json.error === 'Unauthorized' || json.error === 'Not installed')) {
            location.href = json.redirect;
            throw new Error('Sessão encerrada.');
        }
        return json;
    }

    async function get(endpoint, params) {
        const url = new URL('api/' + endpoint + '.php', location.href);
        Object.keys(params || {}).forEach((k) => { if (params[k] != null) url.searchParams.set(k, params[k]); });
        return handle(await fetch(url, { credentials: 'same-origin' }));
    }

    async function post(endpoint, params) {
        const body = new URLSearchParams();
        Object.keys(params || {}).forEach((k) => { if (params[k] != null) body.set(k, params[k]); });
        return handle(await fetch('api/' + endpoint + '.php', {
            method: 'POST', credentials: 'same-origin', body,
            headers: { 'X-CSRF-Token': csrf() },
        }));
    }

    // Cache curto: voltar para uma pasta não pede a lista de novo
    const cache = new Map();
    function cached(key, ttl, fn) {
        const hit = cache.get(key);
        if (hit && Date.now() - hit.t < ttl) return hit.p;
        const p = fn().catch((e) => { cache.delete(key); throw e; });
        cache.set(key, { t: Date.now(), p });
        return p;
    }

    const api = {
        get, post,
        list: (path) => cached('list:' + path, 30000, () => get('tv', { action: 'list', path })),
        summary: (path) => cached('sum:' + path, 120000, () => get('tv', { action: 'folder_summary', path })),
        favorites: () => cached('fav', 15000, () => post('options', { action: 'favorites', op: 'list' })),
        shares: () => cached('shares', 15000, () => get('shares', { action: 'list' })),
        trash: () => cached('trash', 15000, () => post('trash', { action: 'list' })),
        workspaces: () => cached('ws', 15000, () => post('options', { action: 'workspaces', op: 'list' })),
        forget: (prefix) => { for (const k of cache.keys()) if (!prefix || k.startsWith(prefix)) cache.delete(k); },
    };

    // ---------------------------------------------------------------- fila com limite
    function limiter(max) {
        const q = [];
        let active = 0;
        const pump = () => {
            while (active < max && q.length) {
                // Os pedidos mais novos primeiro: são os que estão na tela agora
                const job = q.pop();
                if (job.el && !job.el.isConnected) continue;
                active++;
                Promise.resolve().then(job.fn).catch(() => {}).finally(() => { active--; pump(); });
            }
        };
        return (fn, el) => { q.push({ fn, el }); pump(); };
    }
    const thumbQueue = limiter(4);
    const summaryQueue = limiter(3);

    // Só carrega o que aparece na tela
    let io = null;
    const pending = new WeakMap();
    function whenVisible(el, fn) {
        if (!('IntersectionObserver' in window)) { fn(); return; }
        if (!io) {
            io = new IntersectionObserver((entries) => {
                entries.forEach((e) => {
                    if (!e.isIntersecting) return;
                    io.unobserve(e.target);
                    const list = pending.get(e.target) || [];
                    pending.delete(e.target);
                    list.forEach((cb) => cb());
                });
            }, { rootMargin: '200px 300px' });
        }
        const list = pending.get(el) || [];
        list.push(fn);
        pending.set(el, list);
        io.observe(el);
    }

    function loadImage(thumbEl, url) {
        return new Promise((resolve) => {
            const img = new Image();
            img.decoding = 'async';
            img.alt = '';
            img.onload = () => {
                thumbEl.querySelectorAll('img').forEach((old) => old.remove());
                thumbEl.append(img);
                thumbEl.classList.add('has-img');
                resolve();
            };
            img.onerror = () => resolve();
            img.src = url;
        });
    }

    TV.api = api;
    TV.lazy = {
        thumb(thumbEl, url, now) {
            const run = () => thumbQueue(() => loadImage(thumbEl, url), thumbEl);
            if (now) run(); else whenVisible(thumbEl, run);
        },
        summary(el, path, cb) {
            whenVisible(el, () => summaryQueue(() => api.summary(path).then(cb), el));
        },
        image: loadImage,
        /** Para de esperar um elemento que saiu da tela (grade virtualizada). */
        drop(el) { if (io) io.unobserve(el); pending.delete(el); },
    };
})();
