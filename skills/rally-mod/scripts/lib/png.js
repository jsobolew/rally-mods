// Just enough PNG for Node: reads the 8-bit height tiles, writes the preview.
import { deflateSync, inflateSync } from 'node:zlib';
import { crc32 } from './stage_maker.js';
export function decodePng(file) {
    const b = Buffer.from(file.buffer, file.byteOffset, file.byteLength); if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('A height tile is not a PNG.');
    const width = b.readUInt32BE(16), height = b.readUInt32BE(20), n = { 2: 3, 6: 4 }[b[25]]; if (b[24] !== 8 || !n || b[28] || width > 4096 || height > 4096) throw new Error('A height tile is in an unknown format.');
    const parts = []; for (let at = 8; at + 12 <= b.length;) { const size = b.readUInt32BE(at); if (b.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + size)); at += 12 + size; }
    const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (width * n + 1) * height }), stride = width * n, data = new Uint8Array(stride * height); if (raw.length !== (stride + 1) * height) throw new Error('A height tile is damaged.');
    for (let y = 0; y < height; y++) { const kind = raw[y * (stride + 1)], row = y * stride; for (let i = 0; i < stride; i++) {
        const left = i >= n ? data[row + i - n] : 0, up = y ? data[row + i - stride] : 0, corner = y && i >= n ? data[row + i - stride - n] : 0, p = left + up - corner, a = Math.abs(p - left), c = Math.abs(p - up), d = Math.abs(p - corner);
        data[row + i] = raw[y * (stride + 1) + 1 + i] + (kind === 1 ? left : kind === 2 ? up : kind === 3 ? left + up >> 1 : kind === 4 ? a <= c && a <= d ? left : c <= d ? up : corner : 0); } }
    return { width, height, channels: n, data };
}
export function encodePng(width, height, rgb) {
    const chunk = (type, data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length); return out; }, head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
    const raw = Buffer.alloc((width * 3 + 1) * height); for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// The road seen from above, for a stage that has not been photographed yet. line: [[east, north], …].
const GROUND = [43, 53, 36];
export function routePicture(line, width = 1280, height = 720) {
    const xs = line.map(p => p[0]), ys = line.map(p => p[1]), [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], k = Math.min((width - 160) / (b - a || 1), (height - 140) / (d - c || 1)), px = line.map(([x, y]) => [width / 2 + (x - (a + b) / 2) * k, height / 2 - (y - (c + d) / 2) * k]), rgb = new Uint8Array(width * height * 3);
    for (let i = 0; i < rgb.length; i += 3) rgb.set(GROUND, i);
    const dot = (x, y, r, tint) => { for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(height - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(width - 1, x + r); i++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r) rgb.set(tint, (j * width + i) * 3); };
    for (const [r, tint] of [[10, [18, 22, 15]], [5, [255, 194, 26]]]) for (let i = 1; i < px.length; i++) { const [p, q] = [px[i - 1], px[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2) || 1; for (let t = 0; t <= n; t++) dot(p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n, r, tint); }
    for (const [p, tint] of [[px[0], [127, 220, 140]], [px.at(-1), [255, 111, 94]]]) { dot(...p, 16, [18, 22, 15]); dot(...p, 12, tint); } return encodePng(width, height, rgb);
}
// Whether a picture is only such a drawing: its size, and the plain ground in all four corners.
export function isDrawing(file) {
    let p; try { p = decodePng(file); } catch { return false; } const { width: w, height: h, channels: n, data } = p; return w === 1280 && h === 720 && [0, w - 1, (h - 1) * w, h * w - 1].every(i => GROUND.every((v, k) => data[i * n + k] === v));
}
