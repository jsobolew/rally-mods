// Finds roads worth driving near a place: joins OpenStreetMap's ways end to end, follows them from junction to junction the way a
// driver would, and keeps the ones with the most bends. Nobody has to stitch a route together by hand.
import { overpass } from './places.js';
const { min, max, abs, hypot, cos, PI, atan2, round } = Math, LOOSE = /^(gravel|fine_gravel|compacted|unpaved|dirt|ground|earth|pebblestone|sand|grass_paver|unhewn_cobblestone)$/, FIRM = /^(asphalt|paved|concrete|chipseal|concrete:.*)$/, WIDE = { secondary: 6.5, tertiary: 5.5, unclassified: 4.5, residential: 5, track: 3.5 };
const SOFT = new Set(['track']); // unpaved unless it says so

export async function findRoads(lat, lon, { km = 5, reach = 6, surface = null, most = 5, ask = overpass } = {}) {
    const around = `(around:${round(reach * 1000)},${lat.toFixed(5)},${lon.toFixed(5)})`, classes = surface === 'gravel' ? 'tertiary|unclassified|track' : 'secondary|tertiary|unclassified|residential';
    const got = await ask(`[out:json][timeout:50];(way["highway"~"^(${classes})$"]["access"!~"^(private|no)$"]${around};node["place"~"^(town|village|hamlet)$"]["name"]${around};);out tags geom 9000;`), places = [], ways = [];
    for (const e of got) { const t = e.tags ?? {}; if (e.type === 'node') { places.push([t.name, e.lat, e.lon]); continue; } if (!e.geometry || t.tunnel === 'yes' || t.area === 'yes') continue; const loose = LOOSE.test(t.surface ?? '') || !FIRM.test(t.surface ?? '') && SOFT.has(t.highway); if (surface === 'gravel' && !loose || surface === 'tarmac' && loose || t.highway === 'track' && /grade[45]/.test(t.tracktype ?? '')) continue; ways.push({ t, loose, line: e.geometry.filter(Boolean).map(p => [p.lat, p.lon]) }); }
    // Metres round the middle, and the pieces of road between one junction and the next.
    const kx = 111320 * cos(lat * PI / 180), at = p => [(p[1] - lon) * kx, (p[0] - lat) * 110574], id = p => `${p[0]},${p[1]}`, met = new Map(); for (const w of ways) w.line.forEach((p, i) => met.set(id(p), (met.get(id(p)) ?? 0) + (i && i < w.line.length - 1 ? 2 : 1)));
    const edges = [], from = new Map(); for (const w of ways) { let run = [w.line[0]]; const cut = () => { if (run.length > 1) { const P = run.map(at); let long = 0, bend = 0; for (let i = 1; i < P.length; i++) { long += hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (i > 1) bend += min(1.6, turnOf(P[i - 2], P[i - 1], P[i])); } const e = { w, line: run, P, long, bend, bridge: w.t.bridge && w.t.bridge !== 'no' ? long : 0, n: edges.length }; edges.push(e); for (const [p, back] of [[run[0], false], [run.at(-1), true]]) (from.get(id(p)) ?? from.set(id(p), []).get(id(p))).push([e, back]); } }; for (let i = 1; i < w.line.length; i++) { run.push(w.line[i]); if (met.get(id(w.line[i])) !== 2 || i === w.line.length - 1) { cut(); run = [w.line[i]]; } } }
    const want = km * 1000, worth = s => { const k = s.long / 1000, bends = s.bend / k; return min(bends, 9) + .8 * min(s.towns.size, 2) - .5 * s.corners / k - 6 * s.bridge / s.long - .9 * s.changes / k - 3 * max(0, .7 - s.wide); };
    const step = (s, [e, back]) => { const line = back ? [...e.P].reverse() : e.P; let corner = 0; if (s.tip) { const a = turnOf(s.tip[0], s.tip[1], line[1] ?? line[0]); if (a > 1.95) return null; corner = a > .9 ? 1 : 0; } const last = s.edges.at(-1)?.[0], same = !last || last.w.t.ref && last.w.t.ref === e.w.t.ref || last.w.t.name && last.w.t.name === e.w.t.name || last.w.t.highway === e.w.t.highway; const used = new Set(s.used).add(e.n), nodes = new Set(s.nodes), end = id(back ? e.line[0] : e.line.at(-1)); if (nodes.has(end)) return null; nodes.add(end); const towns = new Set(s.towns); for (const [n, a, b] of places) { const q = at([a, b]); if (hypot(q[0] - line.at(-1)[0], q[1] - line.at(-1)[1]) < 350) towns.add(n); }
        return { edges: [...s.edges, [e, back]], used, nodes, end, tip: [line.at(-2), line.at(-1)], long: s.long + e.long, bend: s.bend + e.bend + corner * .5, corners: s.corners + corner, changes: s.changes + (same ? 0 : 1), bridge: s.bridge + e.bridge, towns, wide: min(s.wide, e.w.t.highway === 'track' ? .7 : 1) }; };
    // The best few hundred beginnings are carried on until they are long enough.
    let open = edges.flatMap(e => [false, true].map(back => { const a = id(back ? e.line.at(-1) : e.line[0]); return step({ edges: [], used: [], nodes: [a], long: 0, bend: 0, corners: 0, changes: 0, bridge: 0, towns: [], wide: 1 }, [e, back]); })).filter(Boolean); const done = [];
    for (let round_ = 0; round_ < 60 && open.length; round_++) { const next = []; for (const s of open) { if (s.long >= want * .8) done.push(s); if (s.long >= want) continue; for (const q of from.get(s.end) ?? []) { if (s.used.has(q[0].n) || s.long + q[0].long > want * 1.5) continue; const n = step(s, q); if (n) next.push(n); } } const each = new Map(); open = next.sort((a, b) => worth(b) - worth(a)).filter(s => { const k = s.edges[0][0].n, c = each.get(k) ?? 0; each.set(k, c + 1); return c < 3; }).slice(0, 700); }
    const taken = [], out = []; for (const s of done.sort((a, b) => worth(b) - worth(a))) { if (out.length >= most) break; const mine = s.edges.reduce((n, [e]) => n + (taken.includes(e.n) ? e.long : 0), 0); if (mine > s.long * .35) continue; taken.push(...s.used);
        const line = s.edges.flatMap(([e, back], i) => { const l = back ? [...e.line].reverse() : e.line; return i ? l.slice(1) : l; }), long = k => s.edges.reduce((m, [e]) => { const v = k(e.w); if (v) m.set(v, (m.get(v) ?? 0) + e.long); return m; }, new Map()), top = m => [...m].sort((a, b) => b[1] - a[1]).map(v => v[0]), loose = s.edges.reduce((n, [e]) => n + (e.w.loose ? e.long : 0), 0) > s.long / 2, tagged = s.edges.map(([e]) => parseFloat(e.w.t.width)).filter(v => v > 2 && v < 12), widths = long(w => WIDE[w.t.highway]);
        out.push({ line, km: +(s.long / 1000).toFixed(1), bends: +(s.bend / s.long * 1000 * 180 / PI).toFixed(0), surface: loose ? 'gravel' : 'tarmac', sure: s.edges.reduce((n, [e]) => n + (e.w.t.surface ? e.long : 0), 0) > s.long / 2, width: tagged.length ? +(tagged.reduce((a, b) => a + b) / tagged.length).toFixed(1) : top(widths)[0] ?? 5, names: top(long(w => w.t.ref ?? w.t.name)).slice(0, 3), places: [...s.towns], score: +worth(s).toFixed(2) }); } return out;
}
const turnOf = (a, b, c) => { const v = atan2(c[1] - b[1], c[0] - b[0]) - atan2(b[1] - a[1], b[0] - a[0]); return abs(atan2(Math.sin(v), cos(v))); };
export const asGpx = (line, name) => `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="rally-mod" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name.replace(/[<>&]/g, '')}</name><trkseg>\n${line.map(([a, b]) => `<trkpt lat="${a}" lon="${b}"/>`).join('\n')}\n</trkseg></trk></gpx>\n`;

// Back roads for an invented stage, which has no map to take them from: tracks and lanes that leave the rally road every half a
// kilometre or so, wander off to the edge of the land, and here and there are joined behind the fields. The same numbers give the same roads.
export function byroads(points, seed = 1) {
    const { lat: lat0, lon: lon0 } = points[0], K = 111320 * cos(lat0 * PI / 180), P = points.map(p => [(p.lon - lon0) * K, (p.lat - lat0) * 111320]), rnd = n => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
    const nearest = (x, z) => { let best = Infinity, at = null; for (const p of P) { const d = hypot(p[0] - x, p[1] - z); if (d < best) { best = d; at = p; } } return [best, at]; }, STEP = 20, ways = [], out = line => line.map(([x, z]) => [lat0 + z / 111320, lon0 + x / K]);
    const turn = (from, to) => atan2(Math.sin(to - from), cos(to - from)), put = (line, lane) => ways.push({ tags: lane ? { highway: 'unclassified', surface: 'gravel' } : { highway: 'track' }, line: out(line) }), last = new Map();
    let gone = 0, next = 160 + 200 * rnd(1), n = 0;
    for (let i = 1; i < P.length - 1; i++) {
        gone += hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (gone < next) continue; next = gone + 380 + 420 * rnd(++n + .5);
        const side = rnd(n) < .5 ? -1 : 1, lane = rnd(n + .2) < .35, line = [P[i]]; let [x, z] = P[i], a = atan2(P[i + 1][0] - P[i - 1][0], P[i + 1][1] - P[i - 1][1]) + side * (1.15 + .7 * rnd(n + .3));
        for (let k = 1; k < 70; k++) {
            x += Math.sin(a) * STEP; z += cos(a) * STEP; const [d, at] = nearest(x, z); if (k > 3 && d < 45) break; line.push([x, z]); if (d > 900) break;
            a += .16 * Math.sin(k * .31 + n * 2.1) + .1 * Math.sin(k * .83 + n); if (d < 160) a += .25 * turn(a, atan2(x - at[0], z - at[1])); // away from the rally road
        }
        if (line.length < 6) continue; put(line, lane);
        // Behind the fields from this one to the one before it on the same side.
        const b = last.get(side), q = b && min(line.length, b.length) > 16 ? 9 + Math.floor(5 * rnd(n + .7)) : 0; last.set(side, line); if (!q) continue;
        const [c, e] = [b[q], line[q]], long = hypot(e[0] - c[0], e[1] - c[1]), m = Math.ceil(long / STEP), link = Array.from({ length: m + 1 }, (_, k) => { const s = 22 * Math.sin(k / m * PI) * Math.sin(k * .5 + n); return [c[0] + (e[0] - c[0]) * k / m + (e[1] - c[1]) / long * s, c[1] + (e[1] - c[1]) * k / m - (e[0] - c[0]) / long * s]; });
        if (long > 120 && long < 1100 && link.every(([x, z]) => nearest(x, z)[0] > 60)) put(link, false);
    }
    return ways;
}
