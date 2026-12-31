// Reads a baseline JPEG, the kind every map service sends: { width, height, data } with three bytes a pixel.
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const COS = Float32Array.from({ length: 64 }, (_, i) => Math.cos((2 * (i >> 3) + 1) * (i & 7) * Math.PI / 16) * (i & 7 ? .5 : Math.SQRT1_2 / 2));
export function decodeJpeg(b) {
    const q = [], tables = {}, u16 = i => b[i] << 8 | b[i + 1]; let at = 2, frame = null, every = 0; if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('That is not a JPEG picture.');
    for (;;) {
        while (b[at] !== 0xff) if (++at > b.length) throw new Error('The picture is damaged.'); while (b[at] === 0xff) at++; const mark = b[at++], end = at + u16(at); let p = at + 2;
        if (mark === 0xdb) while (p < end) { const t = b[p++], v = q[t & 15] = new Float32Array(64); for (let i = 0; i < 64; i++) { v[ZIG[i]] = t >> 4 ? u16(p) : b[p]; p += t >> 4 ? 2 : 1; } }
        else if (mark === 0xc4) while (p < end) { const id = b[p++], count = b.subarray(p, p += 16), fast = new Uint16Array(65536); let code = 0; for (let n = 1; n <= 16; n++) { for (let i = 0; i < count[n - 1]; i++) { fast.fill(n << 8 | b[p++], code << 16 - n, code + 1 << 16 - n); code++; } code <<= 1; } tables[id] = fast; }
        else if (mark === 0xdd) every = u16(p); else if (mark === 0xc0 || mark === 0xc1) { frame = { height: u16(p + 1), width: u16(p + 3), parts: [] }; for (let i = 0; i < b[p + 5]; i++) { const o = p + 6 + i * 3; frame.parts.push({ id: b[o], h: b[o + 1] >> 4, v: b[o + 1] & 15, q: b[o + 2] }); } }
        else if (mark > 0xc1 && mark < 0xd0 && mark !== 0xc8 && mark !== 0xcc) throw new Error('The picture is a progressive JPEG.'); else if (mark === 0xda) { for (let i = 0; i < b[p]; i++) { const c = frame.parts.find(c => c.id === b[p + 1 + i * 2]); c.dc = tables[b[p + 2 + i * 2] >> 4]; c.ac = tables[16 | b[p + 2 + i * 2] & 15]; } at = end; break; } at = end;
    }
    const { width, height, parts } = frame, H = Math.max(...parts.map(c => c.h)), V = Math.max(...parts.map(c => c.v)), nx = Math.ceil(width / 8 / H), ny = Math.ceil(height / 8 / V); if (width * height > 7e7) throw new Error('The picture is too big.'); for (const c of parts) { c.w = nx * c.h * 8; c.out = new Uint8ClampedArray(c.w * ny * c.v * 8); c.last = 0; }
    let hold = 0, have = 0; const fill = () => { while (have <= 16) { let v = b[at++] ?? 0; if (v === 0xff) { if (b[at] === 0) at++; else { at--; v = 0; } } hold = (hold << 8 | v) & 0xffffffff; have += 8; } }, code = t => { fill(); const e = t[hold >>> have - 16 & 65535]; have -= e >> 8 || 16; return e & 255; }, bits = n => { if (!n) return 0; fill(); have -= n; const v = hold >>> have & (1 << n) - 1; return v < 1 << n - 1 ? v - (1 << n) + 1 : v; };
    const f = new Float32Array(64), g = new Float32Array(64);
    for (let m = 0; m < nx * ny; m++) {
        if (every && m && m % every === 0) { have = hold = 0; while (!(b[at] === 0xff && b[at + 1] >= 0xd0 && b[at + 1] <= 0xd7) && at < b.length) at++; at += 2; for (const c of parts) c.last = 0; }
        for (const c of parts) for (let v = 0; v < c.v; v++) for (let h = 0; h < c.h; h++) {
            f.fill(0); const t = q[c.q]; c.last += bits(code(c.dc)); f[0] = c.last * t[0]; let rest = false; for (let k = 1; k < 64; k++) { const rs = code(c.ac), s = rs & 15; if (!s) { if (rs !== 0xf0) break; k += 15; continue; } k += rs >> 4; const z = ZIG[k]; f[z] = bits(s) * t[z]; rest = true; }
            const x0 = ((m % nx) * c.h + h) * 8, y0 = ((m / nx | 0) * c.v + v) * 8; if (!rest) { const flat = f[0] / 8 + 128; for (let y = 0; y < 8; y++) c.out.fill(flat, (y0 + y) * c.w + x0, (y0 + y) * c.w + x0 + 8); continue; }
            for (let r = 0; r < 8; r++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += f[r * 8 + u] * COS[x * 8 + u]; g[r * 8 + x] = s; } for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { let s = 128; for (let u = 0; u < 8; u++) s += g[u * 8 + x] * COS[y * 8 + u]; c.out[(y0 + y) * c.w + x0 + x] = s; }
        }
    }
    const data = new Uint8ClampedArray(width * height * 3), [Y, B, R] = parts; for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const o = (y * width + x) * 3, l = Y.out[(y * Y.v / V | 0) * Y.w + (x * Y.h / H | 0)]; if (!B) { data[o] = data[o + 1] = data[o + 2] = l; continue; } const cb = B.out[(y * B.v / V | 0) * B.w + (x * B.h / H | 0)] - 128, cr = R.out[(y * R.v / V | 0) * R.w + (x * R.h / H | 0)] - 128; data[o] = l + 1.402 * cr; data[o + 1] = l - .344 * cb - .714 * cr; data[o + 2] = l + 1.772 * cb; }
    return { width, height, data };
}
