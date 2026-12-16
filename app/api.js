// app/api.js - Adaptador de Requisições REST/JSON do KodeWeb Explorer

// Token CSRF da sessão: todo POST para o próprio app leva o cabeçalho X-CSRF-Token.
function getCsrfToken() {
    const m = document.querySelector('meta[name="csrf-token"]');
    return m ? m.content : '';
}
function isSameOrigin(url) {
    try { return new URL(url, window.location.href).origin === window.location.origin; } catch (e) { return false; }
}
(function () {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init = {}) {
        const method = ((init && init.method) || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        const url = input instanceof Request ? input.url : String(input);
        if (method !== 'GET' && method !== 'HEAD' && isSameOrigin(url)) {
            const headers = new Headers((init && init.headers) || (input instanceof Request ? input.headers : undefined));
            if (!headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', getCsrfToken());
            init = Object.assign({}, init, { headers });
        }
        return nativeFetch(input, init).then(res => {
            if (res.status === 403 && method !== 'GET' && isSameOrigin(url) && typeof showToast === 'function') {
                showToast('Sessão expirada ou requisição recusada. Recarregue a página.', 'error');
            }
            return res;
        });
    };
    const nativeOpen = XMLHttpRequest.prototype.open;
    const nativeSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
        this._kwxCsrf = String(method).toUpperCase() !== 'GET' && isSameOrigin(url);
        return nativeOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
        if (this._kwxCsrf) this.setRequestHeader('X-CSRF-Token', getCsrfToken());
        return nativeSend.apply(this, arguments);
    };
})();


function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str || '');
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function setApiLoading(loading) {
    const spinner = document.getElementById('sync-spinner');
    if (spinner) spinner.style.display = loading ? 'inline-flex' : 'none';
}

async function apiGet(endpoint, params = {}) {
    setApiLoading(true);
    try {
        const url = new URL(`api/${endpoint}.php`, window.location.href);
        Object.keys(params).forEach(key => {
            if (params[key] !== undefined && params[key] !== null) {
                url.searchParams.append(key, params[key]);
            }
        });
        
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP Erro: ${res.status}`);
        
        const json = await res.json();
        setApiLoading(false);
        return json;
    } catch (err) {
        setApiLoading(false);
        console.error(`Falha no GET ${endpoint}:`, err);
        showToast("Erro na requisição: " + err.message, 'error');
        return { success: false, error: err.message };
    }
}

async function apiPost(endpoint, payload = {}) {
    setApiLoading(true);
    try {
        let body;
        if (payload instanceof FormData) {
            body = payload;
        } else {
            body = new FormData();
            Object.keys(payload).forEach(key => {
                let val = payload[key];
                if (typeof val === 'object' && !(val instanceof File) && !(val instanceof Blob)) {
                    val = JSON.stringify(val);
                }
                body.append(key, val);
            });
        }
        
        const res = await fetch(`api/${endpoint}.php`, {
            method: 'POST',
            body: body
        });
        
        if (!res.ok) throw new Error(`HTTP Erro: ${res.status}`);
        
        const json = await res.json();
        setApiLoading(false);
        return json;
    } catch (err) {
        setApiLoading(false);
        console.error(`Falha no POST ${endpoint}:`, err);
        showToast("Erro na comunicação: " + err.message, 'error');
        return { success: false, error: err.message };
    }
}
