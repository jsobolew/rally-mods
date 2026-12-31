// Reads the part of a GeoTIFF that a stage needs: one band of numbers, in strips or tiles, plain, LZW or deflate.
// read(from, length) gives bytes, so a map of the whole world can be read over the network a few hundred kilobytes at a time.
import { inflateSync } from 'node:zlib';
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8 };
export const ofBytes = b => async (from, length) => b.subarray(from, from + length);

function lzw(b, most) {
    const out = new Uint8Array(most), from = new Uint16Array(4097), last = new Uint8Array(4097), first = new Uint8Array(4097), long = new Uint16Array(4097); for (let i = 0; i < 256; i++) { last[i] = first[i] = i; long[i] = 1; }
    let bits = 9, next = 258, old = -1, at = 0, hold = 0, have = 0;
    for (const byte of b) {
        hold = (hold << 8 | byte) & 0xffffff; have += 8; if (have < bits) continue; have -= bits; const code = hold >> have & (1 << bits) - 1;
        if (code === 257) break; if (code === 256) { bits = 9; next = 258; old = -1; continue; }
        const known = code < next, n = known ? long[code] : long[old] + 1; if (at + n > most) break; let k = at + n; if (!known) out[--k] = first[old]; for (let c = known ? code : old; k > at; c = from[c]) out[--k] = last[c]; at += n;
        if (old >= 0 && next < 4096) { from[next] = old; last[next] = first[known ? code : old]; first[next] = first[old]; long[next] = long[old] + 1; next++; } old = code; if (next + 1 >= 1 << bits && bits < 12) bits++;
    }
    return out;
}

export async function openTiff(read) {
    const cache = new Map(), PIECE = 65536, some = async (from, n) => { // the directory lies in many small places near each other
        const a = Math.floor(from / PIECE), b = Math.floor((from + n - 1) / PIECE); if (b - a > 3) return read(from, n); const parts = []; for (let p = a; p <= b; p++) parts.push(await (cache.get(p) ?? cache.set(p, read(p * PIECE, PIECE)).get(p)));
        const all = parts.length > 1 ? Buffer.concat(parts) : parts[0], o = from - a * PIECE; if (o + n > all.length) throw new Error('The map file ends too early.'); return all.subarray(o, o + n); };
    const head = await some(0, 16), little = head[0] === 0x49, view = b => new DataView(b.buffer, b.byteOffset, b.byteLength), magic = view(head).getUint16(2, little), big = magic === 43; if (head[0] !== head[1] || ![0x49, 0x4d].includes(head[0]) || magic !== 42 && !big) throw new Error('That is not a TIFF file.');
    const long = (v, at) => big ? Number(v.getBigUint64(at, little)) : v.getUint32(at, little), start = long(view(head), big ? 8 : 4), wide = big ? 20 : 12, count = big ? Number(view(await some(start, 8)).getBigUint64(0, little)) : view(await some(start, 2)).getUint16(0, little), dir = view(await some(start + (big ? 8 : 2), count * wide)), tags = new Map();
    for (let i = 0; i < count; i++) { const at = i * wide, type = dir.getUint16(at + 2, little), n = long(dir, at + 4), room = big ? 8 : 4, value = at + (big ? 12 : 8), inside = n * (SIZE[type] ?? 1) <= room; tags.set(dir.getUint16(at, little), { type, n, at: inside ? start + (big ? 8 : 2) + value : long(dir, value) }); }
    const values = async (tag, from = 0, n) => { const t = tags.get(tag); if (!t) return null; n ??= t.n - from; const s = SIZE[t.type], v = view(await some(t.at + from * s, n * s)); return Array.from({ length: n }, (_, i) => ({ 1: () => v.getUint8(i), 3: () => v.getUint16(i * 2, little), 4: () => v.getUint32(i * 4, little), 11: () => v.getFloat32(i * 4, little), 12: () => v.getFloat64(i * 8, little), 16: () => Number(v.getBigUint64(i * 8, little)) })[t.type]?.() ?? 0); }, one = async (tag, other) => (await values(tag, 0, 1))?.[0] ?? other;
    const width = await one(256), height = await one(257), bits = await one(258, 1), kind = await one(259, 1), predictor = await one(317, 1), format = await one(339, 1), tiled = tags.has(322), tw = tiled ? await one(322) : width, th = tiled ? await one(323) : Math.min(height, await one(278, height)), across = Math.ceil(width / tw), bands = await one(277, 1), planar = await one(284, 1); if (bands > 1 && planar !== 1) throw new Error('The map file keeps its bands apart.');
    if (![1, 5, 8, 32946].includes(kind)) throw new Error(`The map file is packed in a way this cannot read (${kind}).`);
    const none = tags.has(42113) ? parseFloat(Buffer.from(await some(tags.get(42113).at, tags.get(42113).n)).toString('latin1')) : NaN, scale = await values(33550), tie = await values(33922), size = bits / 8, get = { '8,1': (v, o) => v.getUint8(o), '16,1': (v, o, l) => v.getUint16(o, l), '16,2': (v, o, l) => v.getInt16(o, l), '32,1': (v, o, l) => v.getUint32(o, l), '32,2': (v, o, l) => v.getInt32(o, l), '32,3': (v, o, l) => v.getFloat32(o, l), '64,3': (v, o, l) => v.getFloat64(o, l) }[`${bits},${format}`]; if (!get) throw new Error('The map file holds an unknown kind of number.');
    function unpack(b, rows) {
        const row = tw * bands * size, want = row * rows; let d = kind === 1 ? Uint8Array.from(b.subarray(0, want)) : kind === 5 ? lzw(b, want) : new Uint8Array(inflateSync(b)), l = little; if (d.length < want) { const e = new Uint8Array(want); e.set(d); d = e; } const v = view(d);
        if (predictor === 2) for (let y = 0; y < rows; y++) for (let i = bands; i < tw * bands; i++) { const o = y * row + i * size; if (size === 1) d[o] += d[o - bands]; else if (size === 2) v.setUint16(o, v.getUint16(o, l) + v.getUint16(o - bands * 2, l), l); else v.setUint32(o, v.getUint32(o, l) + v.getUint32(o - bands * 4, l), l); }
        if (predictor === 3) { const out = new Uint8Array(want), n = tw * bands; for (let y = 0; y < rows; y++) { const o = y * row; for (let i = bands; i < row; i++) d[o + i] += d[o + i - bands]; for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[o + i * size + k] = d[o + k * n + i]; } return [view(out), false]; } return [v, l];
    }
    // The numbers of a window as one list, row by row from the north; what the file has no value for is NaN.
    async function window(x0, y0, w, h, progress) {
        const out = new Float32Array(w * h).fill(NaN), blocks = [], [a, b, c, d] = [Math.max(0, x0), Math.max(0, y0), Math.min(width, x0 + w), Math.min(height, y0 + h)]; if (c <= a || d <= b) return out;
        for (let j = Math.floor(b / th); j * th < d; j++) { const i0 = Math.floor(a / tw), n = Math.floor((c - 1) / tw) - i0 + 1, at = await values(tiled ? 324 : 273, j * across + i0, n), long = await values(tiled ? 325 : 279, j * across + i0, n); for (let k = 0; k < n; k++) if (long[k]) blocks.push({ i: i0 + k, j, at: at[k], long: long[k] }); }
        // Neighbours in the file come in one go.
        blocks.sort((p, q) => p.at - q.at); const runs = []; for (const k of blocks) { const r = runs.at(-1); if (r && k.at - r.end < 65536 && k.at + k.long - r.from < 6 << 20) { r.list.push(k); r.end = Math.max(r.end, k.at + k.long); } else runs.push({ from: k.at, end: k.at + k.long, list: [k] }); } let done = 0; const queue = [...runs];
        await Promise.all(Array.from({ length: 6 }, async () => { for (let r; r = queue.shift();) { const data = await read(r.from, r.end - r.from); for (const k of r.list) { const rows = tiled ? th : Math.min(th, height - k.j * th), [v, l] = unpack(data.subarray(k.at - r.from, k.at - r.from + k.long), rows); for (let y = Math.max(b, k.j * th); y < Math.min(d, k.j * th + rows); y++) for (let x = Math.max(a, k.i * tw); x < Math.min(c, k.i * tw + tw); x++) { const q = get(v, ((y - k.j * th) * tw + x - k.i * tw) * bands * size, l); if (q !== none && Math.abs(q) < 1e30) out[(y - y0) * w + x - x0] = q; } } progress?.(++done / runs.length); } }));
        return out;
    }
    return { width, height, scale: scale && [scale[0], scale[1]], origin: tie && [tie[3] - tie[0] * (scale?.[0] ?? 0), tie[4] + tie[1] * (scale?.[1] ?? 0)], tiled, window, none };
}
