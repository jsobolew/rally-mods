// Makes a stage pack from a line on the map: the same file web/tools/build_stage.py writes for the surveyed stages, with
// the road, ditches, woods and fields worked out instead of measured. No Unreal, Python or survey needed.
// Frames as in world.js: baked x is east, the simulator's x is west, y up, z north, metres.
import { areaOf, dress, houseOf, settled } from './dress.js';
import { openScene } from './scene.js';
const COLS = 25, ROW = 1, ROUTE = 4, FINE = 2, SCHEMA = '5be1193f2707b875812216342f36c2a08eaf9b7c4612d0b8b75660717bee3acb';
export const RANGE = { km: [.5, 30], width: [3, 9] };
const { min, max, abs, hypot, floor, ceil, round, sqrt } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
const hash = (x, z, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s | 0, 2147483629); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, z, s) => { const i = floor(x), j = floor(z), u = smooth(x - i), v = smooth(z - j); return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v); };
const hills = (x, z, s) => noise(x / 900, z / 900, s) * 60 + noise(x / 260, z / 260, s + 1) * 16 + noise(x / 70, z / 70, s + 2) * 2.5;
const inside = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [p, q] = ring[j]; if (b > z !== q > z && x < (p - a) * (z - b) / (q - b) + a) c = !c; } return c; };

// The simulator's own container (tools/stageformat/container.py). BigInt is a whole number, number a decimal one.
export function container(object) {
    const parts = [], enc = new TextEncoder(), head = (tag, n) => { const b = new Uint8Array(5); b[0] = tag; new DataView(b.buffer).setUint32(1, n, true); parts.push(b); };
    const write = v => { if (typeof v === 'string') { const b = enc.encode(v); head(5, b.length); parts.push(b); } else if (v instanceof Float32Array) { head(12, v.length); parts.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); } else { const b = new Uint8Array(9), d = new DataView(b.buffer); if (typeof v === 'bigint') { b[0] = 3; d.setBigInt64(1, v, true); } else { b[0] = 4; d.setFloat64(1, v, true); } parts.push(b); } };
    const keys = Object.keys(object).sort(); head(7, keys.length); for (const k of keys) { write(k); write(object[k]); }
    const body = concat(parts), out = new Uint8Array(56 + body.length), d = new DataView(out.buffer); out.set(enc.encode('RSTAGE3\0')); d.setUint32(8, 3, true); d.setBigUint64(12, BigInt(body.length), true); d.setUint32(20, crc32(body), true); for (let i = 0; i < 32; i++) out[24 + i] = parseInt(SCHEMA.slice(i * 2, i * 2 + 2), 16); out.set(body, 56); return out;
}
const concat = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
export function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ c >>> 8; return (c ^ -1) >>> 0; }

// The world's solid things, by the simulator's own compiler (Bridge.cpp).
export function compileWorld(m, buildings, walls = new Float32Array(0)) {
    const held = [], put = a => { const p = m._malloc(max(4, a.byteLength)); m.HEAPU8.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), p); held.push(p); return p; }, all = buildings.flatMap(b => b.ring);
    const args = [put(Float32Array.from(all, p => p[0])), put(Float32Array.from(all, p => p[1])), put(Int32Array.from(buildings, b => b.ring.length)), put(Float32Array.from(buildings.flatMap(b => [b.base, b.top]))), buildings.length, put(walls), walls.length / 6];
    try { const n = m._web_compile_world(...args, 0, 0); if (n < 0) throw new Error(m.UTF8ToString(m._web_error())); const p = m._malloc(n); held.push(p); if (m._web_compile_world(...args, p, n) !== n) throw new Error(m.UTF8ToString(m._web_error())); return m.HEAPU8.slice(p, p + n); } finally { held.forEach(p => m._free(p)); }
}

// ---- The road's line ----
const resample = (line, step) => { const out = [line[0]]; let left = step; for (let i = 1; i < line.length; i++) { let [ax, az] = line[i - 1]; const [bx, bz] = line[i]; let l = hypot(bx - ax, bz - az); while (l >= left) { ax += (bx - ax) * left / l; az += (bz - az) * left / l; out.push([ax, az]); l -= left; left = step; } left -= l; } return out; };
const blur = (a, sigma) => { const r = ceil(sigma * 2.5), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), n = a.length; return Float64Array.from(a, (_, i) => { let s = 0, t = 0; const q = min(r, i, n - 1 - i); for (let k = -q; k <= q; k++) { s += a[i + k] * w[k + r]; t += w[k + r]; } return s / t; }); };
const radiusAt = (line, i, n) => { const [ax, az] = line[i - n], [bx, bz] = line[i], [cx, cz] = line[i + n], area = abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2; return hypot(bx - ax, bz - az) * hypot(cx - bx, cz - bz) * hypot(cx - ax, cz - az) / (4 * area || 1e-9); };
// Opens out corners a car cannot take, as a map draws a hairpin as a point. Two places on a road that never turns tighter than a
// circle are at least as far apart as on that circle, so the ones that are closer push each other away, and a hairpin opens into
// a loop like a real one. Its two legs also keep room between them. Each corner is worked on by itself and the rest stays put.
const CIRCLE = 9.5, LEGS = 10, GRAIN = 2, HALF_TURN = floor(Math.PI * CIRCLE / 2 / GRAIN);
function openCorners(line) {
    const pushes = (l, from, to, push) => { // calls push for every pair that is too close; says how far off the worst is
        let worst = 0; const pair = (a, b, want) => { const dx = l[b][0] - l[a][0], dz = l[b][1] - l[a][1], d = hypot(dx, dz), short = want - d; if (short < .02 * want) return; worst = max(worst, short / want); push(a, b, short / 2, dx / (d || 1), dz / (d || 1)); };
        for (let i = from + 1; i < to - 1; i++) for (let n = 1; n <= HALF_TURN && i - n >= from && i + n < to; n++) pair(i - n, i + n, 2 * CIRCLE * Math.sin(n * GRAIN / CIRCLE));
        for (let i = from; i < to - 1; i++) for (let j = i + 2 * HALF_TURN; j < min(to - 1, i + 90); j++) { const gap = hypot(l[j][0] - l[i][0], l[j][1] - l[i][1]); if (gap > LEGS) { j += floor((gap - LEGS) / GRAIN / 2); continue; } if ((l[i + 1][0] - l[i][0]) * (l[j + 1][0] - l[j][0]) + (l[i + 1][1] - l[i][1]) * (l[j + 1][1] - l[j][1]) < 0) pair(i, j, LEGS); }
        return worst; };
    for (let pass = 0; pass < 4; pass++) {
        line = resample(line, GRAIN); const busy = []; pushes(line, 0, line.length, (a, b) => { const q = [max(0, a - 25), min(line.length, b + 26)]; busy.push(q); }); if (!busy.length) break;
        busy.sort((a, b) => a[0] - b[0]); const parts = []; for (const q of busy) if (parts.length && q[0] <= parts.at(-1)[1]) parts.at(-1)[1] = max(parts.at(-1)[1], q[1]); else parts.push(q);
        const out = []; let done = 0; for (const [a, b] of parts) { out.push(...line.slice(done, a)); done = b; let l = line.slice(a, b);
            for (let t = 0; t < 500; t++) { if (t && !(t % 10)) { const end = l.at(-1); l = resample(l, GRAIN); if (hypot(end[0] - l.at(-1)[0], end[1] - l.at(-1)[1]) > GRAIN / 2) l.push(end); else l[l.length - 1] = end; } const n = l.length, mx = new Float64Array(n), mz = new Float64Array(n), c = new Float64Array(n); if (pushes(l, 0, n, (p, q, by, x, z) => { mx[p] -= x * by; mz[p] -= z * by; c[p]++; mx[q] += x * by; mz[q] += z * by; c[q]++; }) < .03) break; l = l.map((p, i) => i < 2 && a || i > n - 3 && b < line.length || !c[i] ? p : [p[0] + mx[i] / c[i], p[1] + mz[i] / c[i]]); }
            out.push(...l); }
        line = [...out, ...line.slice(done)];
    }
    line = resample(line, 1); const x = blur(line.map(p => p[0]), 1.6), z = blur(line.map(p => p[1]), 1.6); return Array.from(x, (v, i) => [v, z[i]]);
}
export function centreLine(points) {
    const lat0 = points[0].lat, lon0 = points[0].lon, east = 111320 * Math.cos(lat0 * Math.PI / 180), north = 110540, project = (lat, lon) => [(lon - lon0) * east, (lat - lat0) * north];
    let line = points.map(p => project(p.lat, p.lon)); line = line.filter((p, i) => !i || hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > .5); if (line.length < 2) throw new Error('The road has no length.');
    for (const sigma of [3, 2]) { const l = resample(line, 2); if (l.length < 20) throw new Error('The road is too short. A stage needs at least 500 m.'); const x = blur(l.map(p => p[0]), sigma), z = blur(l.map(p => p[1]), sigma); line = Array.from(x, (v, i) => [v, z[i]]); }
    const drawn = resample(points.map(p => project(p.lat, p.lon)), 2); line = openCorners(line); // drawn: as the map has it
    return { line: resample(line, ROW), drawn, project, unproject: (x, z) => [lat0 + z / north, lon0 + x / east], lat0, lon0 };
}

// The box of land a stage takes up, before anything is known about it: for the aerial photograph, which must cover it exactly.
function boxOf(line) {
    const xs = line.map(p => p[0]), zs = line.map(p => p[1]), edge = a => a.reduce((p, q) => [min(p[0], q), max(p[1], q)], [Infinity, -Infinity]), [x0, x1] = edge(xs), [z0, z1] = edge(zs), margin = 560;
    let cell = 4; while (((x1 - x0 + 2 * margin) / cell) * ((z1 - z0 + 2 * margin) / cell) > 3.2e6) cell += 2; const minX = floor((x0 - margin) / cell) * cell, minZ = floor((z0 - margin) / cell) * cell; return { cell, minX, minZ, nx: ceil((x1 + margin - minX) / cell) + 1, nz: ceil((z1 + margin - minZ) / cell) + 1 };
}
export function boundsOf(points) { const { line, unproject } = centreLine(points), { cell, minX, minZ, nx, nz } = boxOf(line), [south, west] = unproject(minX, minZ), [north, east] = unproject(minX + (nx - 1) * cell, minZ + (nz - 1) * cell); return { ortho: [west, south, east, north], points: line.filter((_, i) => !(i % 4) || i === line.length - 1).map(([x, z]) => unproject(x, z)).map(([lat, lon]) => ({ lat, lon })) }; }

// o: { name, id, points, surface, width, forest 0-1, seed, module, progress, look?, scene? }, and of the real place, each only if known:
// heights(lat, lon), fine (the heights are lidar), map { ways, areas, nodes }, canopy [[lat, lon, height]] within reach metres, landcover(lat, lon), photo { colour(lat, lon) }
// An invented place has byroads instead of a map: [{ tags, line }], from byroads() in roads.js.
export async function makeStage(o) {
    const say = async t => { o.progress?.(t); await new Promise(r => setTimeout(r)); }, seed = (o.seed ?? 1) * 7919 | 0, sealed = o.surface === 'tarmac', half = clamp(o.width ?? 5.5, ...RANGE.width) / 2, warnings = [];
    await say('Laying out the road'); const { line, drawn, project, unproject, lat0, lon0 } = centreLine(o.points), rows = line.length, km = rows * ROW / 1000;
    if (km < RANGE.km[0]) throw new Error(`The road is ${round(km * 1000)} m long. A stage needs at least ${RANGE.km[0] * 1000} m.`); if (km > RANGE.km[1]) throw new Error(`The road is ${km.toFixed(1)} km long. The most is ${RANGE.km[1]} km: cut it into two stages.`);
    const land = o.heights ? (x, z) => o.heights(...unproject(x, z)) : (x, z) => hills(x, z, seed), raw = Float64Array.from(line, ([x, z]) => land(x, z)); if (!raw.every(Number.isFinite)) throw new Error('There are no heights for part of this road.');
    const level = blur(raw, o.fine ? 7 : 16), climb = .17 * ROW; for (let i = 1; i < rows; i++) level[i] = clamp(level[i], level[i - 1] - climb, level[i - 1] + climb); for (let i = rows - 2; i >= 0; i--) level[i] = clamp(level[i], level[i + 1] - climb, level[i + 1] + climb); const deck = blur(level, o.fine ? 4 : 7);
    // Nearest place on the road, from buckets of its rows.
    const B = 16, buckets = new Map(), key = (a, b) => a * 65536 + b; line.forEach(([x, z], i) => { const k = key(floor(x / B), floor(z / B)); (buckets.get(k) ?? buckets.set(k, []).get(k)).push(i); });
    const near = (x, z, reach = B) => { let best = reach * reach, at = -1; const a = floor(x / B), b = floor(z / B), r = ceil(reach / B); for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++) for (const k of buckets.get(key(i, j)) ?? []) { const d = (line[k][0] - x) ** 2 + (line[k][1] - z) ** 2; if (d < best) { best = d; at = k; } } return at < 0 ? null : [sqrt(best), at]; };
    let crossed = 0; for (let i = 0; i < rows; i += 6) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of buckets.get(key(floor(line[i][0] / B) + a, floor(line[i][1] / B) + b)) ?? []) if (k - i > 60 && abs(deck[k] - deck[i]) > 1.2 && hypot(line[k][0] - line[i][0], line[k][1] - line[i][1]) < half * 2 + 3) crossed++;
    if (crossed) warnings.push('The road passes very close to itself at another height. Bridges are not made, so one level will cut through the other there.');
    const homes = (o.map?.areas ?? []).filter(a => a.tags.building).flatMap(a => a.rings.map(r => project(...r[0]))), town = o.map ? settled(line, homes) : new Float64Array(rows);
    const camber = sealed ? .02 : .03, crown = (i, l) => deck[i] - camber * abs(l), bank = 15;
    // The ground: level with the road beside it, a shallow ditch, then the land as it is.
    const ground = (x, z) => { const n = near(x, z, half + 3.6 + bank); const y = land(x, z); if (!n) return y; const [d, i] = n, edge = crown(i, min(d, half + .7)) - .07, flat = half + 1.2 + 1.9 * town[i], reach = o.fine ? 9 : bank; if (d < flat) return edge; const t = (d - flat) / reach; return mix(edge - .32 * (1 - town[i]) * smooth(t * 5) * smooth((1 - t) * 2), y, smooth(t)); };

    await say('Shaping the ground'); const { cell, minX, minZ, nx, nz } = boxOf(line);
    const field = new Float32Array(nx * nz); let low = Infinity, high = -Infinity; for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const y = field[j * nx + i] = ground(minX + i * cell, minZ + j * cell); if (!Number.isFinite(y)) throw new Error('There are no heights for part of this place.'); low = min(low, y); high = max(high, y); } if (!(j % 200)) await say(`Shaping the ground, ${round(j / nz * 100)}%`); }
    const offset = floor(low), step = max(1e-5, (high - low) / 65535), heights = Uint16Array.from(field, y => round((y - low) / step));

    await say('Building the road'); const meshes = [], H = half + .7, extra = [], mesh = (v, i, layer, material, family) => { let far = 0; for (let k = 0; k < v.length; k += 6) far = max(far, abs(v[k]), abs(v[k + 1]), abs(v[k + 2])); const b = new Uint8Array(22), d = new DataView(b.buffer); d.setInt32(0, layer, true); d.setInt32(4, material, true); b[8] = +family; d.setInt32(9, v.length / 6, true); d.setInt32(13, i.length, true); b[17] = 1; d.setFloat32(18, far / 4194304, true); meshes.push(b, new Uint8Array(v.buffer), new Uint8Array(i.buffer)); };
    const along = i => { const a = line[max(0, i - 1)], b = line[min(rows - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, rough = sealed ? .003 : .011, top = (i, l) => crown(i, l) + rough * (noise(i / 6, l / 1.6 + 50, seed) + .5 * noise(i / 2.3, l / .8 + 90, seed) - .75), lateral = Array.from({ length: COLS }, (_, k) => (k / (COLS - 1) * 2 - 1) * H);
    for (let first = 0; first < rows - 1; first += 1920) {
        const n = min(1920, rows - 1 - first) + 1, v = new Float32Array(n * COLS * 6), index = new Int32Array((n - 1) * (COLS - 1) * 6), road = new DataView(new ArrayBuffer(n * COLS * 16)); let at = 0;
        for (let j = 0; j < n; j++) { const i = first + j, [tx, tz] = along(i), slope = (deck[min(rows - 1, i + 1)] - deck[max(0, i - 1)]) / (2 * ROW);
            for (let k = 0; k < COLS; k++) { const l = lateral[k], q = j * COLS + k, lean = abs(l) < .3 ? 0 : camber * Math.sign(l), y = 1, nxw = -slope * tx + lean * tz, nzw = -slope * tz - lean * tx, s = hypot(nxw, y, nzw); v.set([line[i][0] + tz * l, top(i, l) - offset, line[i][1] - tx * l, nxw / s, y / s, nzw / s], q * 6); road.setFloat32(q * 16, i * ROW, true); road.setInt16(q * 16 + 10, round(l * 1000), true); } }
        for (let j = 0; j + 1 < n; j++) for (let k = 0; k + 1 < COLS; k++) { const a = j * COLS + k, b = a + 1, c = a + COLS; index.set([a, c, b, b, c, c + 1], at); at += 6; }
        mesh(v, index, 0, sealed ? 0 : 1, false); extra.push(new Uint8Array(road.buffer));
    }
    // The finer ground beside the road replaces the grid's own cells there.
    const stride = (nx - 1 + 7) >> 3, corridor = new Uint8Array(stride * (nz - 1)), blocks = new Map(), parts = ceil(cell / FINE), reach = half + 12 + cell * .75;
    for (let r = 0; r < rows; r += 2) { const [x, z] = line[r]; for (let j = floor((z - reach - minZ) / cell); j <= (z + reach - minZ) / cell; j++) for (let i = floor((x - reach - minX) / cell); i <= (x + reach - minX) / cell; i++) { if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1 || corridor[j * stride + (i >> 3)] >> (i & 7) & 1 || hypot(minX + (i + .5) * cell - x, minZ + (j + .5) * cell - z) > reach) continue; corridor[j * stride + (i >> 3)] |= 1 << (i & 7); const k = `${i >> 5},${j >> 5}`; (blocks.get(k) ?? blocks.set(k, []).get(k)).push([i, j]); } }
    let tick = 0; for (const cells of blocks.values()) {
        const ids = new Map(), v = [], index = [], point = (a, b) => { const k = b * 1e6 + a; let id = ids.get(k); if (id !== undefined) return id; const x = minX + a * cell / parts, z = minZ + b * cell / parts, e = 1, gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e), s = hypot(gx, 1, gz); id = v.length / 6; v.push(x, ground(x, z) - offset, z, -gx / s, 1 / s, -gz / s); ids.set(k, id); return id; };
        for (const [i, j] of cells) for (let b = 0; b < parts; b++) for (let a = 0; a < parts; a++) { const p = i * parts + a, q = j * parts + b, A = point(p, q), R = point(p + 1, q), N = point(p, q + 1), D = point(p + 1, q + 1); index.push(A, N, R, R, N, D); }
        mesh(new Float32Array(v), new Int32Array(index), 2, 1, true); if (!(++tick % 12)) await say(`Shaping the roadside, ${round(tick / blocks.size * 100)}%`);
    }
    const colliderHead = new Uint8Array(13); colliderHead.set(new TextEncoder().encode('RSCOLL02')); new DataView(colliderHead.buffer).setInt32(9, meshes.length / 3, true);

    await say('Placing houses, woods and fields'); const flat = ring => ring.map(([lat, lon]) => project(lat, lon)), w = (nx - 1) * cell, d = (nz - 1) * cell, farms = (o.map?.areas ?? []).filter(a => a.tags.landuse === 'farmyard').map(a => flat(a.rings[0])), roof = b => hash(round(b.ring[0][0]), round(b.ring[0][1]), 3) * 4 | 0;
    // Its roof as the photograph shows it: 0 red tile, 1 brown, 2 pale grey, 3 dark.
    const seen = (ring, cx, cz) => { const got = [[cx, cz], ...ring.map(([x, z]) => [mix(x, cx, .5), mix(z, cz, .5)])].map(p => o.photo?.colour(...unproject(...p))).filter(Boolean); if (got.length < 3) return -1; const [r, g, b] = [0, 1, 2].map(k => got.map(v => v[k]).sort((a, b) => a - b)[got.length >> 1]), level = (r + g + b) / 3; return r > 1.16 * b && r > 1.06 * g ? level > 88 ? 0 : 1 : level > 112 ? 2 : 3; };
    const scene = o.scene ? openScene(o.scene, { near, line, half, project }) : null; let dropped = 0; const buildings = (o.map?.areas ?? []).filter(a => a.tags.building && !/^(no|roof|ruins|construction|collapsed)$/.test(a.tags.building) && !(parseFloat(a.tags.layer) < 0)).flatMap(a => a.rings.map(r => ({ tags: a.tags, ring: r }))).slice(0, 6000).flatMap(b => {
        const ring = flat(b.ring).filter((p, i, r) => hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]) > .15); if (ring.length < 3 || ring.length > 200 || ring.some(([x, z]) => x < minX + 2 || z < minZ + 2 || x > minX + (nx - 2) * cell || z > minZ + (nz - 2) * cell)) return []; const area = areaOf(ring); if (area < 5) return [];
        const clear = min(...ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length], n = ceil(hypot(q[0] - p[0], q[1] - p[1]) / 2); return Array.from({ length: n }, (_, k) => near(mix(p[0], q[0], k / n), mix(p[1], q[1], k / n), 14)?.[0] ?? 99); })), [cx, cz] = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]); if (clear < half + 1.3) { dropped++; return []; } if (scene?.cut('buildings', cx, cz)) return [];
        const house = houseOf(b.tags, area, hash(round(cx), round(cz), seed + 6), farms.some(f => inside(f, cx, cz))), floors = ring.map(([x, z]) => ground(x, z) - offset), base = min(...floors) - .3, tint = /red|orange|tile/.test(b.tags['roof:colour'] ?? '') ? 0 : /brown/.test(b.tags['roof:colour'] ?? '') ? 1 : /black|dark|anthra/.test(b.tags['roof:colour'] ?? '') ? 3 : seen(ring, cx, cz); return [{ ring: ring.map(([x, z]) => [-x, z]), base, top: max(...floors) + house.height, type: house.type, levels: house.levels, flat: house.flat, roof: tint, near: round(near(cx, cz, 200)?.[0] ?? 200) }];
    }); if (dropped) warnings.push(`${dropped} ${dropped === 1 ? 'building stands' : 'buildings stand'} on the road as drawn and ${dropped === 1 ? 'was' : 'were'} left out.`);
    const forest = clamp(o.forest ?? .5, 0, 1), wood = (x, z) => noise(x / 210, z / 210, seed + 5) * .7 + noise(x / 60, z / 60, seed + 6) * .3 < forest * .92 - .04;
    let C = 2; while (w / C * (d / C) > 6e6) C += .5; const cx = floor(w / C), cz = floor(d / C), maxZ = minZ + d, clearance = new Float32Array(cx * cz).fill(63.75);
    for (let r = 0; r < rows; r += 2) { const [x, z] = line[r], R = 62 + half; for (let j = max(0, floor((maxZ - z - R) / C)); j <= min(cz - 1, (maxZ - z + R) / C); j++) for (let i = max(0, floor((x - R - minX) / C)); i <= min(cx - 1, (x + R - minX) / C); i++) { const q = hypot(minX + (i + .5) * C - x, maxZ - (j + .5) * C - z) - half; if (q < clearance[j * cx + i]) clearance[j * cx + i] = q; } }
    await say('Dressing the roadside'); const dressed = dress({ line, drawn, half, sealed, near, ground, land, offset, project, unproject, grid: { cx, cz, C, minX, maxZ }, clearance, seed, hash, noise, buildings, map: o.map, byroads: o.byroads, canopy: o.canopy, reach: o.reach, landcover: o.landcover, photo: o.photo, town, km, look: o.look, flora: o.flora, wood, scene }), { trees, species, bushes, cover, facts } = dressed; warnings.push(...dressed.warnings);

    await say('Packing the stage'); const stations = []; for (let i = 0; i < rows; i += ROUTE / ROW) stations.push(i); const n = stations.length, startIndex = 8, finishIndex = n - 16, route = new Float32Array(n * 3); stations.forEach((i, k) => route.set([-line[i][0], deck[i] - offset, line[i][1]], k * 3));
    const look = (() => { let f = [0, 1, 2].map(k => route[(startIndex + 4) * 3 + k] - route[startIndex * 3 + k]); const l = hypot(...f); f = f.map(v => v / l); const yaw = Math.atan2(f[0], f[2]) / 2, pitch = -Math.asin(f[1]) / 2, a = Math.sin(yaw), b = Math.cos(yaw), c = Math.sin(pitch), e = Math.cos(pitch); return [b * c, a * e, -a * c, b * e]; })(), start = [route[startIndex * 3], route[startIndex * 3 + 1] + .85, route[startIndex * 3 + 2], ...look];
    const json = v => new TextEncoder().encode(JSON.stringify(v)), bytes = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const walls = new Float32Array(dressed.barriers), sections = {
        stage: container({ Name: o.name, RoadHalfWidth: half, RoadX: Float32Array.from({ length: n }, (_, i) => route[i * 3]), RoadY: Float32Array.from({ length: n }, (_, i) => route[i * 3 + 1]), RoadZ: Float32Array.from({ length: n }, (_, i) => route[i * 3 + 2]), GridNx: 2n, GridNz: 2n, GridCell: 1, GridMinX: 0, GridMinZ: 0, GridH: new Float32Array(4) }),
        world: compileWorld(o.module, buildings, walls), collider: concat([colliderHead, ...meshes]), heights: bytes(heights), corridor, road: concat(extra), trees: bytes(new Float32Array(trees)), route: bytes(route),
        buildings: bytes(Float32Array.from(buildings.flatMap(b => [b.ring.length, b.base, b.top]))), outlines: bytes(Float32Array.from(buildings.flatMap(b => b.ring.flat()))), barriers: bytes(walls),
        species: Uint8Array.from(species), bushes: bytes(new Float32Array(bushes)), cover, cropTop: bytes(dressed.cropTop), cropSide: bytes(dressed.cropSide), crops: json(dressed.crops), houses: json(buildings.map(b => [b.type, b.roof < 0 ? roof(b) : b.roof, b.near, b.levels, b.flat ? 1 : 0])), dressing: json(dressed.dressing), beside: json(dressed.beside),
    };
    const corner = (x, z) => unproject(x, z), [south, west] = corner(minX, minZ), [north, east] = corner(minX + w, maxZ), index = {}, body = []; let at = 0;
    for (const [name, data] of Object.entries(sections)) { index[name] = [at, data.length]; const pad = -data.length & 15; body.push(data, new Uint8Array(pad)); at += data.length + pad; }
    let header = JSON.stringify({ name: o.name, slug: o.id, made: 2, ...(o.photo?.tone && { tone: o.look ? o.photo.tone.slice(0, 4) : o.photo.tone }), ...(o.look && o.soil && { soil: o.soil }), sealed, marked: sealed && half >= 2.6, car: 2, equipment: sealed ? 1 : 0, start, startIndex, timing: { start, startIndex, finishIndex }, heightOffset: offset, lat0, lon0, grid: { nx, nz, minX, minZ, cell, base: low - offset, step }, cover: { nx: cx, nz: cz, minX, maxZ, cell: C }, orthoBounds: [west, south, east, north], sections: index }); header += ' '.repeat(-(12 + new TextEncoder().encode(header).length) & 15);
    const h = new TextEncoder().encode(header), front = new Uint8Array(12); front.set(new TextEncoder().encode('RWEBPK01')); new DataView(front.buffer).setUint32(8, h.length, true);
    return { bytes: concat([front, h, ...body]), warnings, facts: { km: +km.toFixed(1), climb: round(max(...stations.map(i => deck[i])) - min(...stations.map(i => deck[i]))), buildings: buildings.length, ...facts }, tally: dressed.tally, bare: dressed.bare, models: [...new Set(dressed.dressing.models.map(m => m[0]))], line: stations.map(i => line[i]) };
}

// Drives the first seconds with a careful driver, who brakes for the bends ahead, to see that the car stands on the road and can
// follow it.
export function tryStage(Physics, module, pack, seconds = 20) {
    const p = new Physics(module, pack), r = pack.section('route', Float32Array), n = r.length / 3; p.service({ car: 0, sheet: '', conditions: 0 }); p.direct(true); p.gearbox(1); const flat = Array.from({ length: n }, (_, i) => [r[i * 3], r[i * 3 + 2]]), pace = Float64Array.from({ length: n }, (_, i) => i && i < n - 1 ? min(17, sqrt(4.5 * radiusAt(flat, i, 1))) : 17); for (let i = n - 2; i >= 0; i--) pace[i] = min(pace[i], sqrt(pace[i + 1] ** 2 + 2 * 3.5 * ROUTE)); let k = pack.meta.startIndex, worst = 0; const from = k;
    for (let t = 0; t < seconds * 20; t++) { const s = p.state, d = i => (r[i * 3] - s[1]) ** 2 + (r[i * 3 + 2] - s[3]) ** 2; while (k + 1 < n && d(k + 1) < d(k)) k++; if (k > n - 8) break; const v = abs(s[8]), a = min(n - 1, k + 2 + round(v * .12)), [x, y, z, w] = s.subarray(4, 8), fx = 2 * (x * z + w * y), fz = 1 - 2 * (x * x + y * y), dx = r[a * 3] - s[1], dz = r[a * 3 + 2] - s[3], turn = Math.atan2(fz * dx - fx * dz, fx * dx + fz * dz); if (t > 20) worst = max(worst, sqrt(d(k)));
        if (!Number.isFinite(s[1]) || s[2] < r[k * 3 + 1] - 6) { p.m._web_destroy(p.sim); return { ok: false, metres: (k - from) * ROUTE, why: 'The car fell through the ground.' }; } p.step(50, clamp(-turn * 2.2, -1, 1), t < 20 ? 0 : v < pace[k] - 3 ? .6 : v < pace[k] ? .1 : 0, v > pace[k] + 2 ? .7 : v > pace[k] ? .3 : 0); }
    p.m._web_destroy(p.sim); const metres = (k - from) * ROUTE; return { ok: metres > 60 && worst < 9, metres, off: +worst.toFixed(1), why: metres <= 60 ? 'The car could not get away from the start.' : worst >= 9 ? 'The car could not stay on the road.' : '' };
}
