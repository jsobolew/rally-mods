// What grows at a place and what its ground is like, anywhere on Earth: from its climate, what covers the ground there and the
// colour of that ground in the photograph. climate.br holds the climates, one byte for every 0.1° (tools/build_climate.mjs).
import { readFile } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';
export const CLIMATE_CREDIT = 'Climate: Beck et al. (2023), High-resolution (1 km) Köppen-Geiger maps, Scientific Data 10, 724, CC BY 4.0, https://www.gloh2o.org/koppen';
const NAMES = [, 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Csc', 'Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb', 'Cfc', 'Dsa', 'Dsb', 'Dsc', 'Dsd', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF'];
let table = null;
// 'Cfb' and so on; on a coast or an island too small for the map, its nearest land. undefined far out at sea.
export async function climateAt(lat, lon) {
    table ??= readFile(new URL('climate.br', import.meta.url)).then(b => brotliDecompressSync(b)); const t = await table, j = Math.floor((90 - lat) * 10), i = Math.floor((lon + 180) * 10); let best = 0, far = 1e9;
    for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const v = j + b >= 0 && j + b < 1800 ? t[(j + b) * 3600 + (i + a + 3600) % 3600] : 0, d = a * a + b * b; if (v && d < far) { far = d; best = v; } } return NAMES[best];
}

// What lies along the road, as shares of 1: trees, crops, open (grass, scrub, bare ground, moss), and how much of the open
// ground is not green in the photograph.
export function countryside(points, landcover, photo) {
    const n = { trees: 0, crops: 0, open: 0, bare: 0 }; let all = 0, dry = 0, seen = 0; if (!landcover) return null;
    points.forEach((p, k) => { if (k % 5) return; for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 2.5], [0, -2.5], [2.5, 0], [-2.5, 0]]) { const lat = p.lat + a * .0005, lon = p.lon + b * .0005 / Math.cos(p.lat * Math.PI / 180), v = landcover(lat, lon); if (!v || v === 80) continue; all++; if (v === 10 || v === 95) n.trees++; else if (v === 40) n.crops++; else if ([20, 30, 60, 100].includes(v)) { n.open++; if (v === 60) n.bare++; const c = photo?.colour(lat, lon); if (c) { seen++; if (c[0] > c[1]) dry++; } } } });
    if (!all) return null; for (const k in n) n[k] /= all; return { ...n, dry: seen ? dry / seen : 0 };
}

// The look a stage gets by itself (LOOKS in src/mods/format.js), or undefined for the green fields and woods of the north.
export function lookFor(climate, { lat, lon }, land) {
    const c = climate ?? '', warm = Math.abs(lat) < 24, { trees = .3, crops = 0, open = .5, bare = 0, dry = 0 } = land ?? {}, grass = warm || c === 'BSh' ? 'savanna' : 'steppe';
    if (/^BW/.test(c) || bare > .15 && dry > .7 && crops < .15 && Math.abs(lat) < 50 && /^[BD]/.test(c)) return 'desert'; // what is seen there counts for more than the table
    if (warm) return trees < .35 && (/^(BS|Aw)/.test(c) || open > .4 && dry > .35) ? grass : undefined;
    if (c === 'Csa' || c === 'Csb' && (trees < .5 || lat > 35 && lat < 44.5 && lon > -1 && lon < 37)) return 'mediterranean'; // Corsica is, for all its woods; Galicia is green
    if (c === 'Cfa' && lat > 36 && lat < 44.3 && lon > -10 && lon < 30) return 'mediterranean'; // Tuscany and the Adriatic
    if (/^(BS|Ds)/.test(c)) return trees < .5 ? grass : undefined; if (/^(ET|EF|Cfc|Csc|Cwc|D.[cd])$/.test(c) && trees < .12 && crops < .1) return 'steppe'; // fells, Iceland, Patagonia
    return open > .6 && trees < .15 && crops < .15 && dry > .5 ? grass : undefined; // highlands that are bare of trees, such as Otago or the Sierras of Córdoba
}

// The colour of the earth there, [red, green, blue] of 255: the least green of what lies open beside the road.
export function soilOf(points, landcover, photo) {
    if (!landcover || !photo) return undefined; const got = []; points.forEach((p, k) => { if (k % 3) return; for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1.6, 1.6], [-1.6, -1.6]]) { const lat = p.lat + a * .00022, lon = p.lon + b * .00022 / Math.cos(p.lat * Math.PI / 180); if ([20, 30, 60, 100].includes(landcover(lat, lon))) { const c = photo.colour(lat, lon); if (c && c[0] + c[1] + c[2] > 90) got.push(c); } } });
    if (got.length < 20) return undefined; const least = got.sort((p, q) => q[0] / (q[1] + 1) - p[0] / (p[1] + 1)).slice(0, Math.ceil(got.length * .4)); return [0, 1, 2].map(k => Math.round(Math.min(255, least.map(c => c[k]).sort((p, q) => p - q)[least.length >> 1])));
}

// Which trees stand in a wood that nobody has mapped: 'tropical' has no conifers, 'warm' no birches, 'boreal' no oaks or limes.
export const floraOf = (climate, lat, look) => { const c = climate ?? ''; return /^A/.test(c) || Math.abs(lat) < 24 ? 'tropical' : /^(Cfa|Cwa|Cwb|Csa|Csb|BSh|BWh)$/.test(c) ? 'warm' : /^(D.[cd]|ET|EF|Cfc)$/.test(c) ? 'boreal' : /^(BSk|BWk|Ds)/.test(c) || look === 'desert' || look === 'steppe' ? 'pines' : ''; };
