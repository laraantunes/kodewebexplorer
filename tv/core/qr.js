// tv/core/qr.js - QR code (modo byte, correção M, versões 1 a 10) sem biblioteca externa:
// o Explorer roda muitas vezes numa rede local sem internet, e a TV precisa mostrar o link para o celular.
(function () {
    const TV = window.TV = window.TV || {};

    // Por versão (correção M): [codewords de correção por bloco, blocos curtos, dados por bloco curto, blocos longos]
    const TABLE = {
        1: [10, 1, 16, 0], 2: [16, 1, 28, 0], 3: [26, 1, 44, 0], 4: [18, 2, 32, 0], 5: [24, 2, 43, 0],
        6: [16, 4, 27, 0], 7: [18, 4, 31, 0], 8: [22, 2, 38, 2], 9: [22, 3, 36, 2], 10: [26, 4, 43, 1],
    };
    const ALIGN = {
        1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
        7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
    };
    const dataCapacity = (v) => { const t = TABLE[v]; return t[1] * t[2] + t[3] * (t[2] + 1); };

    // ---------------------------------------------------------------- Reed-Solomon em GF(256)
    function mul(x, y) {
        let z = 0;
        for (let i = 7; i >= 0; i--) {
            z = (z << 1) ^ ((z >>> 7) * 0x11D);
            z ^= ((y >>> i) & 1) * x;
        }
        return z;
    }
    function divisor(degree) {
        const r = new Array(degree).fill(0);
        r[degree - 1] = 1;
        let root = 1;
        for (let i = 0; i < degree; i++) {
            for (let j = 0; j < r.length; j++) {
                r[j] = mul(r[j], root);
                if (j + 1 < r.length) r[j] ^= r[j + 1];
            }
            root = mul(root, 0x02);
        }
        return r;
    }
    function remainder(data, div) {
        const r = new Array(div.length).fill(0);
        for (const b of data) {
            const factor = b ^ r.shift();
            r.push(0);
            div.forEach((coef, i) => { r[i] ^= mul(coef, factor); });
        }
        return r;
    }

    // ---------------------------------------------------------------- dados
    function encodeData(bytes, v) {
        const bits = [];
        const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
        put(0b0100, 4);
        put(bytes.length, v < 10 ? 8 : 16);
        bytes.forEach((b) => put(b, 8));
        const capBits = dataCapacity(v) * 8;
        put(0, Math.min(4, capBits - bits.length));
        while (bits.length % 8) bits.push(0);
        const out = [];
        for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
        for (let pad = 0xEC; out.length < dataCapacity(v); pad ^= 0xEC ^ 0x11) out.push(pad);
        return out;
    }
    function withEcc(data, v) {
        const [ecLen, shortN, shortLen, longN] = TABLE[v];
        const div = divisor(ecLen);
        const blocks = [];
        let k = 0;
        for (let b = 0; b < shortN + longN; b++) {
            const len = shortLen + (b < shortN ? 0 : 1);
            const dat = data.slice(k, k + len);
            k += len;
            blocks.push({ dat, ecc: remainder(dat, div) });
        }
        const out = [];
        for (let i = 0; i <= shortLen; i++) blocks.forEach((bl) => { if (i < bl.dat.length) out.push(bl.dat[i]); });
        for (let i = 0; i < ecLen; i++) blocks.forEach((bl) => out.push(bl.ecc[i]));
        return out;
    }

    // ---------------------------------------------------------------- matriz
    function build(codewords, v, mask) {
        const size = v * 4 + 17;
        const m = Array.from({ length: size }, () => new Array(size).fill(false));
        const fn = Array.from({ length: size }, () => new Array(size).fill(false));
        const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true; };

        for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
        const finder = (cx, cy) => {
            for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
                const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
                if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
            }
        };
        finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
        const al = ALIGN[v], n = al.length;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
        // Informação de formato (correção M = 00) e de versão (7 em diante)
        const fmt = (() => {
            const data = (0 << 3) | mask;
            let rem = data;
            for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
            return ((data << 10) | rem) ^ 0x5412;
        })();
        const bit = (x, i) => ((x >>> i) & 1) !== 0;
        for (let i = 0; i <= 5; i++) set(8, i, bit(fmt, i));
        set(8, 7, bit(fmt, 6)); set(8, 8, bit(fmt, 7)); set(7, 8, bit(fmt, 8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(fmt, i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(fmt, i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(fmt, i));
        set(8, size - 8, true);
        if (v >= 7) {
            let rem = v;
            for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
            const vb = (v << 12) | rem;
            for (let i = 0; i < 18; i++) {
                const a = size - 11 + (i % 3), b = Math.floor(i / 3);
                set(a, b, bit(vb, i)); set(b, a, bit(vb, i));
            }
        }
        // Dados em zigue-zague, de baixo para cima, duas colunas por vez
        let i = 0;
        const total = codewords.length * 8;
        for (let right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (let vert = 0; vert < size; vert++) {
                for (let j = 0; j < 2; j++) {
                    const x = right - j;
                    const up = ((right + 1) & 2) === 0;
                    const y = up ? size - 1 - vert : vert;
                    if (!fn[y][x]) {
                        if (i < total) m[y][x] = bit(codewords[i >>> 3], 7 - (i & 7));
                        i++;
                    }
                }
            }
        }
        const MASKS = [
            (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
            (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
            (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
        ];
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x];
        return m;
    }

    /** Penalidade simplificada (sequências, blocos 2x2 e equilíbrio): só para escolher a máscara mais legível. */
    function penalty(m) {
        const n = m.length;
        let p = 0, dark = 0;
        for (let y = 0; y < n; y++) {
            for (const horiz of [true, false]) {
                let run = 1;
                for (let x = 1; x < n; x++) {
                    const a = horiz ? m[y][x] : m[x][y], b = horiz ? m[y][x - 1] : m[x - 1][y];
                    if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
                }
            }
            for (let x = 0; x < n; x++) {
                if (m[y][x]) dark++;
                if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
            }
        }
        p += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
        return p;
    }

    /** Matriz de módulos (true = escuro) para o texto, ou null se não couber. */
    function matrix(text) {
        const bytes = Array.from(new TextEncoder().encode(String(text)));
        let v = 1;
        while (v <= 10 && dataCapacity(v) < bytes.length + (v < 10 ? 2 : 3)) v++;
        if (v > 10) return null;
        const cw = withEcc(encodeData(bytes, v), v);
        let best = null, bestP = Infinity;
        for (let mask = 0; mask < 8; mask++) {
            const mx = build(cw, v, mask);
            const p = penalty(mx);
            if (p < bestP) { bestP = p; best = mx; }
        }
        return best;
    }

    /** Elemento SVG do QR code, com a margem branca de 4 módulos. */
    function svg(text) {
        const m = matrix(text);
        if (!m) return null;
        const n = m.length, q = 4, size = n + q * 2;
        let d = '';
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z';
        const ns = 'http://www.w3.org/2000/svg';
        const el = document.createElementNS(ns, 'svg');
        el.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
        el.setAttribute('shape-rendering', 'crispEdges');
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', 'QR code do link');
        const bg = document.createElementNS(ns, 'rect');
        bg.setAttribute('width', size); bg.setAttribute('height', size); bg.setAttribute('fill', '#fff');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', d); path.setAttribute('fill', '#000');
        el.append(bg, path);
        return el;
    }

    TV.qr = { matrix, svg, _test: { mul, divisor, remainder, encodeData, withEcc } };
})();
