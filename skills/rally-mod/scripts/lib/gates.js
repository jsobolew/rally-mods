// Nothing may be solid beside the road without being drawn.
// Fences mapped across the road or onto it have a gate there: that piece is not drawn, so it must not be solid either.
// The drawing (masuria_farms.js) and the physics (openPack) both ask here, so they always agree.
import { RoadSpace } from './road_space.js';

// How many pieces a fence's line is drawn in. Kind 4 is wire mesh, 5 the rally's tape; home: a garden's fence.
export const pieces = (kind, home, length) => Math.max(1, Math.round(length / (kind === 5 ? 4 : kind === 4 ? 2.5 : home ? 2.2 : 3.4)));
// Whether piece k of n between two points is left out for the road.
export const gate = (space, ax, az, bx, bz, k, n) => [0, .25, .5, .75, 1].some(t => space.out(ax + (bx - ax) * (k + t) / n, az + (bz - az) * (k + t) / n) < .3);

// Cuts every solid fence back to what is drawn of it, in the pack's own list of barriers and in the simulator's copy.
// The road takes an end of a line or all of it; a gate in the middle would need a second record and stays solid.
// Returns how many it changed.
export function openGates(pack) {
    if (!pack.meta.sections.barriers?.[1]) return 0; const solid = barriers(pack); if (!solid) { console.warn('The solid fences of this stage were not found: some may be solid where nothing is drawn'); return 0; }
    return fences(pack, solid) + parapets(pack, solid);
}
const RECORD = 25, GONE = -1e5; // the simulator's bytes for one: ax az base bx bz, one-sided (a byte), top
function fences(pack, { B, count, put }) {
    if (!pack.meta.sections.dressing) return 0; const list = JSON.parse(new TextDecoder().decode(pack.section('dressing'))).fences.filter(([kind]) => kind !== 3 && kind !== 5 && kind !== 6); if (!list.length) return 0;
    // The list of fences is rounded, so a barrier is a fence's when both ends lie within three centimetres.
    const cell = (x, z) => Math.floor(x) * 65536 + Math.floor(z), starts = new Map(); for (let i = 0; i < count; i++) { const k = cell(B[i * 6], B[i * 6 + 1]); (starts.get(k) ?? starts.set(k, []).get(k)).push(i); }
    const solid = (ax, az, bx, bz) => { const e = .03, found = new Set(); for (const k of [cell(ax - e, az - e), cell(ax + e, az - e), cell(ax - e, az + e), cell(ax + e, az + e)]) for (const i of starts.get(k) ?? []) if (Math.hypot(B[i * 6] - ax, B[i * 6 + 1] - az) < e && Math.hypot(B[i * 6 + 2] - bx, B[i * 6 + 3] - bz) < e) found.add(i); return found; };
    const space = new RoadSpace(roads(pack)); let changed = 0;
    for (const [kind, home, line] of list) for (let i = 0; i + 3 < line.length; i += 2) {
        const [ax, az, bx, bz] = line.slice(i, i + 4), n = pieces(kind, home, Math.hypot(bx - ax, bz - az)); let from = 0, to = n; while (from < n && gate(space, ax, az, bx, bz, from, n)) from++; while (to > from && gate(space, ax, az, bx, bz, to - 1, n)) to--;
        if (from > 0 || to < n) for (const id of solid(ax, az, bx, bz)) {
            const b = B.subarray(id * 6, id * 6 + 6), [x, z, dx, dz] = [b[0], b[1], b[2] - b[0], b[3] - b[1]]; changed++;
            if (from === to) b[4] = b[5] = GONE; else b.set([x + dx * from / n, z + dz * from / n, x + dx * to / n, z + dz * to / n]);
            put(id);
        }
    }
    return changed;
}
// A tunnel's solid side walls run one step past its mouths (tools/alps.py), where no lining is drawn. They keep a car out
// of the hollow hillside, so they stay, as low parapets. pack.parapets: ax az bx bz base top of each, for alps.js to draw.
const PARAPET = 1.5; // over the wall's base, which is half a metre under the road
function parapets(pack, { B, count, put }) {
    const tunnels = pack.meta.tunnels ?? [], steps = tunnels.map(([a, b]) => b - a + 2); let id = count - 2 * steps.reduce((sum, n) => sum + n, 0), changed = 0; pack.parapets = []; if (id < 0) return 0;
    for (const n of steps) for (let side = 0; side < 2; side++, id += n) for (const [out, next, turn] of [[id, id + 1, false], [id + n - 1, id + n - 2, true]]) {
        const b = B.subarray(out * 6, out * 6 + 6), q = B.subarray(next * 6, next * 6 + 6); b[5] = b[4] + PARAPET; put(out); changed++;
        // The lining can end a little inside the mouth: the parapet reaches a third of a step back into it.
        const [ax, az, bx, bz] = turn ? [q[2] + (q[0] - q[2]) / 3, q[3] + (q[1] - q[3]) / 3, q[2], q[3]] : [q[0], q[1], q[0] + (q[2] - q[0]) / 3, q[1] + (q[3] - q[1]) / 3];
        pack.parapets.push([...b], [ax, az, bx, bz, b[4], b[5]]);
    }
    return changed;
}
// The pack's barriers and, by put(id), the simulator's own copy of one after a change. Null when that copy is not found.
function barriers(pack) {
    const B = pack.section('barriers', Float32Array), count = B.length / 6, bytes = pack.section('world'), world = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = table(bytes, world, B, count); if (at < 0) return null;
    return { B, count, put(id) { const b = B.subarray(id * 6, id * 6 + 6); [0, 1, 4, 2, 3].forEach((k, j) => world.setFloat32(at + id * RECORD + j * 4, b[k], true)); world.setFloat32(at + id * RECORD + 21, b[5], true); } };
}
// Where the simulator's list of barriers starts: the place from which every record is the pack's own, or -1.
function table(bytes, world, B, count) {
    const same = (at, i) => { const b = i * 6; return world.getFloat32(at, true) === B[b] && world.getFloat32(at + 4, true) === B[b + 1] && world.getFloat32(at + 8, true) === B[b + 4] && world.getFloat32(at + 12, true) === B[b + 2] && world.getFloat32(at + 16, true) === B[b + 3] && world.getFloat32(at + 21, true) === B[b + 5]; };
    const first = new Uint8Array(new Float32Array([B[0]]).buffer), last = bytes.length - count * RECORD;
    for (let at = bytes.indexOf(first[0]); at >= 0 && at <= last; at = bytes.indexOf(first[0], at + 1)) if (bytes[at + 1] === first[1] && bytes[at + 2] === first[2] && bytes[at + 3] === first[3]) { let i = 0; while (i < count && same(at + i * RECORD, i)) i++; if (i === count) return at; }
    return -1;
}
// The road's own surfaces out of the collider, as RoadSpace takes them.
function roads(pack) {
    const bytes = pack.section('collider'), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), found = []; let at = 13;
    for (let m = view.getInt32(9, true); m > 0; m--) { const layer = view.getInt32(at, true), n = view.getInt32(at + 9, true), k = view.getInt32(at + 13, true), v = at + 22; at = v + n * 24 + k * 4; if (layer === 0) found.push({ layer, vertices: new Float32Array(bytes.slice(v, v + n * 24).buffer) }); }
    return found;
}
