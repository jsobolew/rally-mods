// The real country round a road: heights from the open Terrain Tiles on AWS, houses, woods and water from OpenStreetMap.
// Only the road's own coordinates are sent, and only when somebody makes a stage from a real place.
import { decodePng } from './png.js';
export const CREDITS = { heights: 'Heights: Terrain Tiles on AWS (Mapzen; SRTM, GMTED, ETOPO1 and national surveys), https://registry.opendata.aws/terrain-tiles/', map: '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright' };
const SIZE = 256, X = (lon, z) => (lon + 180) / 360 * 2 ** z, Y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z; };

// Returns (lat, lon) => metres for the whole box.
export async function heightsFor({ south, west, north, east }, progress) {
    let z = 14, x0, x1, y0, y1; for (; z > 8; z--) { [x0, x1, y0, y1] = [X(west, z), X(east, z), Y(north, z), Y(south, z)].map(Math.floor); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 90) break; }
    const wide = (x1 - x0 + 1) * SIZE, high = (y1 - y0 + 1) * SIZE, grid = new Float32Array(wide * high), jobs = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]); const total = jobs.length; let done = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { for (let job; job = jobs.pop();) { const [x, y] = job, r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`); if (!r.ok) throw new Error('The height map is not available for this place.');
        const { data: d, channels, width } = decodePng(new Uint8Array(await r.arrayBuffer())); if (width !== SIZE) throw new Error('A height tile has the wrong size.');
        for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { const k = (j * SIZE + i) * channels; grid[((y - y0) * SIZE + j) * wide + (x - x0) * SIZE + i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768; } progress?.(++done / total); } }));
    return (lat, lon) => { const u = Math.max(0, Math.min(wide - 1.001, (X(lon, z) - x0) * SIZE - .5)), v = Math.max(0, Math.min(high - 1.001, (Y(lat, z) - y0) * SIZE - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * wide + i; return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + wide] * (1 - a) + grid[k + wide + 1] * a) * b; };
}

export async function mapAround(points) {
    const step = Math.max(1, Math.ceil(points.length / 70)), line = points.filter((_, i) => i % step === 0 || i === points.length - 1).map(p => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
    const q = `[out:json][timeout:18];(way["building"](around:140,${line});way["natural"="wood"](around:400,${line});way["landuse"="forest"](around:400,${line});way["natural"="water"](around:400,${line}););out geom 6000;`;
    let found = null, why = null; for (const host of ['overpass-api.de', 'overpass.private.coffee']) try { const r = await fetch(`https://${host}/api/interpreter`, { method: 'POST', headers: { 'User-Agent': 'stage-maker/1.0' }, body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${host} answered ${r.status}`); found = await r.json(); break; } catch (e) { console.warn(why = e); }
    if (!found) throw why; const out = { buildings: [], woods: [], water: [] };
    for (const { tags = {}, geometry: g } of found.elements ?? []) { if (!g || g.length < 4) continue; const ring = g.slice(0, -1).map(p => [p.lat, p.lon]); if (tags.building) out.buildings.push({ ring, type: String(tags.building).slice(0, 30), height: Math.min(60, Math.max(2.6, parseFloat(tags.height) || (+tags['building:levels'] || 1) * 3 + 2.4)) }); else (tags.natural === 'water' ? out.water : out.woods).push(ring); }
    return out;
}
