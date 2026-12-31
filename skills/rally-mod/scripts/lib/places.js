// The real country round a road: heights from the open Terrain Tiles on AWS, houses, woods and water from OpenStreetMap.
// Only the road's own coordinates are sent, and only when somebody makes a stage from a real place.
import { decodePng } from './png.js';
import { ask, kept } from './sources.js';
export const CREDITS = { heights: 'Heights: Terrain Tiles on AWS (Mapzen; SRTM, GMTED, ETOPO1 and national surveys), https://registry.opendata.aws/terrain-tiles/', map: '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright' };
const SIZE = 256, X = (lon, z) => (lon + 180) / 360 * 2 ** z, Y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z; };

// Returns (lat, lon) => metres for the whole box.
export async function heightsFor({ south, west, north, east }, progress) {
    let z = 14, x0, x1, y0, y1; for (; z > 8; z--) { [x0, x1, y0, y1] = [X(west, z), X(east, z), Y(north, z), Y(south, z)].map(Math.floor); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 90) break; }
    const wide = (x1 - x0 + 1) * SIZE, high = (y1 - y0 + 1) * SIZE, grid = new Float32Array(wide * high), jobs = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]); const total = jobs.length; let done = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { for (let job; job = jobs.pop();) { const [x, y] = job, r = await ask(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`).catch(() => { throw new Error('The height map is not available for this place.'); });
        const { data: d, channels, width } = decodePng(r); if (width !== SIZE) throw new Error('A height tile has the wrong size.');
        for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { const k = (j * SIZE + i) * channels; grid[((y - y0) * SIZE + j) * wide + (x - x0) * SIZE + i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768; } progress?.(++done / total); } }));
    return (lat, lon) => { const u = Math.max(0, Math.min(wide - 1.001, (X(lon, z) - x0) * SIZE - .5)), v = Math.max(0, Math.min(high - 1.001, (Y(lat, z) - y0) * SIZE - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * wide + i; return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + wide] * (1 - a) + grid[k + wide + 1] * a) * b; };
}

// Everything OpenStreetMap knows round the road: { ways, areas, nodes }, each with its tags. Places are [lat, lon].
const thin = (points, most = 12) => { // the road with only the points that matter, in metres
    const k = Math.cos(points[0].lat * Math.PI / 180), P = points.map(p => [p.lon * 111320 * k, p.lat * 110574]), keep = new Set([0, P.length - 1]), stack = [[0, P.length - 1]];
    while (stack.length) { const [a, b] = stack.pop(), dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], l = Math.hypot(dx, dy); let far = most, at = -1; for (let i = a + 1; i < b; i++) { const d = l < 1 ? Math.hypot(P[i][0] - P[a][0], P[i][1] - P[a][1]) : Math.abs((P[i][0] - P[a][0]) * dy - (P[i][1] - P[a][1]) * dx) / l; if (d > far) { far = d; at = i; } } if (at > 0) { keep.add(at); stack.push([a, at], [at, b]); } }
    return [...keep].sort((a, b) => a - b).map(i => points[i]); };
const HOSTS = ['overpass-api.de', 'overpass.private.coffee'];
const overpass = async (q, first) => JSON.parse(Buffer.from(await kept(q, async () => Buffer.from(JSON.stringify(await overpassed(q, first))))).toString());
async function overpassed(q, first = 0) { let why; for (let t = 0; t < 4; t++) { const host = HOSTS[(first + t) % HOSTS.length]; try { const r = await fetch(`https://${host}/api/interpreter`, { method: 'POST', headers: { 'User-Agent': 'stage-maker/1.0' }, body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`${host} answered ${r.status}`); const d = await r.json(); if (/timed out|out of memory/i.test(d.remark ?? '')) throw new Error(`${host} ran out of time`); return d.elements ?? []; } catch (e) { why = e; await new Promise(r => setTimeout(r, 1500 * (t + 1))); } } throw why; }
export async function mapAround(points) {
    let line = thin(points); for (let m = 20; line.length > 220; m *= 1.5) line = thin(points, m); const L = line.map(p => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(','), near = r => `(around:${r},${L})`;
    const found = await Promise.all([
        `[out:json][timeout:50];(way["building"]${near(170)};relation["building"]["type"="multipolygon"]${near(90)};way["barrier"]${near(130)};node["barrier"]${near(25)};node["highway"]${near(90)};node["amenity"]${near(90)};node["emergency"]${near(60)};node["man_made"]${near(120)};node["historic"]${near(90)};node["tourism"]${near(90)};node["street_cabinet"]${near(60)};node["natural"="tree"]${near(110)};way["natural"="tree_row"]${near(200)};way["man_made"~"embankment|cutline"]${near(60)};);out geom 14000;`,
        `[out:json][timeout:50];(way["highway"]${near(260)};way["railway"~"^(rail|light_rail|narrow_gauge|disused)$"]${near(260)};way["waterway"]${near(260)};way["landuse"]${near(600)};relation["landuse"]["type"="multipolygon"]${near(600)};way["natural"]["natural"!="tree_row"]["natural"!="coastline"]${near(600)};relation["natural"]["type"="multipolygon"]${near(600)};way["leisure"]${near(300)};way["amenity"="parking"]${near(150)};way["power"~"line|minor_line"]${near(500)};nwr["man_made"~"^(tower|mast|water_tower|chimney|silo|windmill|storage_tank|lighthouse)$"]${near(1200)};nwr["power"="generator"]["generator:source"="wind"]${near(3000)};node["place"~"^(city|town|village|hamlet|suburb)$"]${near(1500)};);out geom 12000;`,
    ].map(overpass));
    const out = { ways: [], areas: [], nodes: [] }, seen = new Set(), pair = g => g.filter(Boolean).map(p => [p.lat, p.lon]), closed = l => l.length > 3 && l[0][0] === l.at(-1)[0] && l[0][1] === l.at(-1)[1];
    // The pieces of an outline, put end to end.
    const rings = lines => { const out = [], left = lines.filter(l => l.length > 1).map(l => [...l]), same = (a, b) => a[0] === b[0] && a[1] === b[1]; while (left.length) { const r = left.pop(); for (let go = true; go && !closed(r);) { go = false; for (let i = 0; i < left.length; i++) { const l = left[i]; if (same(l[0], r.at(-1))) r.push(...l.slice(1)); else if (same(l.at(-1), r.at(-1))) r.push(...l.reverse().slice(1)); else continue; left.splice(i, 1); go = true; break; } } if (closed(r)) out.push(r.slice(0, -1)); } return out; };
    for (const e of found.flat()) { const key = `${e.type}${e.id}`, tags = e.tags ?? {}; if (seen.has(key)) continue; seen.add(key);
        if (e.type === 'node') out.nodes.push({ tags, at: [e.lat, e.lon] }); else if (e.type === 'relation') { const of = role => rings((e.members ?? []).filter(m => m.type === 'way' && m.geometry && (role === 'inner') === (m.role === 'inner')).map(m => pair(m.geometry))), outer = of('outer'); if (outer.length) out.areas.push({ tags, rings: outer, holes: of('inner') }); }
        else if (e.geometry) { const l = pair(e.geometry), line = tags.highway && tags.area !== 'yes' || tags.barrier || tags.railway || tags.waterway || tags.power === 'line' || tags.power === 'minor_line'; if (!line && closed(l)) out.areas.push({ tags, rings: [l.slice(0, -1)], holes: [] }); else out.ways.push({ tags, line: l }); } }
    return out;
}
