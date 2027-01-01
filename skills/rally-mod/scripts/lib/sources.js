// Where a stage's real country comes from: national lidar heights, aerial photographs, land cover and the height of every
// tree, all open data that needs no account. Only the box round the road is sent. What does not answer, or answers with
// nothing in it, is passed over for the next one, and at the end of each list stands a source that covers the world.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeJpeg } from './jpeg.js';
import { ofBytes, openTiff } from './tiff.js';
const { min, max, floor, ceil, round, sin, cos, tan, sinh, cosh, atan, atanh, asinh, PI, hypot, abs } = Math, RAD = PI / 180;
const AGENT = { 'User-Agent': 'stage-maker/1.0' };
// What was fetched is kept for a week in the computer's own temporary folder, so that making a stage again asks nobody twice.
const KEPT = join(tmpdir(), 'rally-mod-maps'), WEEK = 7 * 864e5;
export async function kept(key, work) { const file = join(KEPT, createHash('sha256').update(key).digest('hex').slice(0, 32)), s = await stat(file).catch(() => null); if (s && Date.now() - s.mtimeMs < WEEK) return new Uint8Array(await readFile(file)); const b = await work(); await mkdir(KEPT, { recursive: true }).then(() => writeFile(`${file}.${process.pid}`, b)).then(() => rename(`${file}.${process.pid}`, file)).catch(() => {}); return b; }
export const ask = (url, o = {}) => kept(`${url} ${o.headers?.Range ?? ''}`, () => fetched(url, o));
async function fetched(url, { wait = 40000, tries = 2, ...more } = {}) {
    for (let t = 1; ; t++) try { const r = await fetch(url, { ...more, headers: { ...AGENT, ...more.headers }, signal: AbortSignal.timeout(wait) }); if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${r.status}`), { final: r.status < 500 && r.status !== 429 }); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (t >= tries || e.final) throw e; await new Promise(r => setTimeout(r, 1500 * t)); }
}
const part = url => (from, length) => ask(url, { headers: { Range: `bytes=${from}-${from + length - 1}` }, tries: 3 });
async function all(list, n, work) { const out = [], queue = list.map((v, i) => [v, i]); await Promise.all(Array.from({ length: min(n, list.length) }, async () => { for (let q; q = queue.shift();) out[q[1]] = await work(...q); })); return out; }

// ---- Maps' own metres ----
// Transverse Mercator on GRS80 (Krueger, to a millimetre): UTM zones and the national grids made from them.
function mercator(lon0, k, fe, fn) { const f = 1 / 298.257222101, n = f / (2 - f), A = 6378137 / (1 + n) * (1 + n * n / 4 + n ** 4 / 64), a = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3], e = 2 * Math.sqrt(n) / (1 + n);
    return (lat, lon) => { const p = lat * RAD, l = (lon - lon0) * RAD, t = sinh(atanh(sin(p)) - e * atanh(e * sin(p))), x = Math.atan2(t, cos(l)), y = atanh(sin(l) / Math.sqrt(1 + t * t)); let E = y, N = x; a.forEach((v, i) => { const j = 2 * (i + 1); E += v * cos(j * x) * sinh(j * y); N += v * sin(j * x) * cosh(j * y); }); return [fe + k * A * E, fn + k * A * N]; }; }
const degrees = (lat, lon) => [lon, lat], utm = zone => mercator(zone * 6 - 183, .9996, 500000, 0), poland = mercator(19, .9993, 500000, -5300000);
const swiss = (lat, lon) => { const p = (lat * 3600 - 169028.66) / 1e4, l = (lon * 3600 - 26782.5) / 1e4; return [2600072.37 + 211455.93 * l - 10938.51 * l * p - .36 * l * p * p - 44.54 * l ** 3, 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3]; };

// ---- Heights ----
// box: [south, west, north, east], a rough outline; what it holds decides. at: the source's own coordinates. get(a, b, c, d, w, h): a TIFF, or raw numbers, of that box.
const wcs2 = (url, id, x = 'x', y = 'y', scale = '') => (a, b, c, d) => ask(`${url}${url.includes('?') ? '&' : '?'}SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${id}&FORMAT=image/tiff&SUBSET=${x}(${a},${c})&SUBSET=${y}(${b},${d})${scale}`);
const wcs1 = (url, id, format = 'GeoTIFF') => (a, b, c, d, w, h) => ask(`${url}?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=${id}&CRS=EPSG:4326&BBOX=${a},${b},${c},${d}&WIDTH=${w}&HEIGHT=${h}&FORMAT=${format}`);
const esri = url => (a, b, c, d, w, h) => ask(`${url}/exportImage?bbox=${a},${b},${c},${d}&bboxSR=4326&imageSR=4326&size=${w},${h}&format=tiff&pixelType=F32&f=image`);
export const HEIGHTS = [
    { name: 'Poland, GUGiK NMT, lidar 1 m', box: [49, 14.1, 54.9, 24.2], at: poland, get: wcs2('https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WCS/DigitalTerrainModelFormatTIFF', 'DTM_PL-KRON86-NH_TIFF', 'x', 'y', '&SCALEFACTOR=0.5'), credit: 'Heights: GUGiK, Numeryczny Model Terenu, https://www.geoportal.gov.pl' },
    { name: 'France, IGN RGE ALTI and LiDAR HD', box: [41.3, -5.2, 51.1, 9.6], at: degrees, raw: true, get: (a, b, c, d, w, h) => ask(`https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&CRS=EPSG:4326&BBOX=${b},${a},${d},${c}&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/x-bil;bits=32`), credit: 'Heights: IGN, RGE ALTI, Licence Ouverte 2.0, https://geoservices.ign.fr' },
    { name: 'North Rhine-Westphalia, DGM1', box: [50.3, 5.8, 52.6, 9.5], at: utm(32), get: wcs2('https://www.wcs.nrw.de/geobasis/wcs_nw_dgm', 'nw_dgm', 'x', 'y', '&SCALEFACTOR=0.5'), credit: 'Heights: Geobasis NRW, DGM1, dl-de/zero-2-0, https://www.bezreg-koeln.nrw.de/geobasis-nrw' },
    { name: 'Switzerland, swissALTI3D', box: [45.8, 5.9, 47.9, 10.5], at: swiss, tile: 1000, get: async (a, b) => { const lon = 7.4386 + (a + 500 - 2600000) / 76000, lat = 46.9511 + (b + 500 - 1200000) / 111200, { features } = JSON.parse(Buffer.from(await ask(`https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?bbox=${lon - .02},${lat - .012},${lon + .02},${lat + .012}&limit=100`)).toString()), key = `_${a / 1000}-${b / 1000}_2_2056`, found = features.flatMap(f => Object.entries(f.assets)).filter(([n]) => n.includes(key) && n.endsWith('.tif')).sort().at(-1); if (!found) throw new Error('No such tile.'); return ask(found[1].href); }, credit: 'Heights: Federal Office of Topography swisstopo, swissALTI3D, https://www.swisstopo.admin.ch' },
    { name: 'Czechia, CUZK DMR 5G', box: [48.5, 12, 51.1, 18.9], at: degrees, get: esri('https://ags.cuzk.cz/arcgis2/rest/services/dmr5g/ImageServer'), credit: 'Heights: ČÚZK, DMR 5G, CC BY 4.0, https://geoportal.cuzk.cz' },
    { name: 'Spain, IGN MDT05', box: [27.5, -18.3, 43.9, 4.4], at: degrees, get: wcs2('https://servicios.idee.es/wcs-inspire/mdt', 'Elevacion4258_5', 'Long', 'Lat'), credit: 'Heights: MDT05 CC BY 4.0 scne.es, https://www.scne.es' },
    { name: 'Norway, Kartverket DTM', box: [57.8, 4.4, 71.3, 31.2], at: degrees, get: wcs1('https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833', 'nhm_dtm_topo_25833'), credit: 'Heights: © Kartverket, CC BY 4.0, https://www.kartverket.no' },
    { name: 'Netherlands, AHN', box: [50.7, 3.3, 53.6, 7.3], at: degrees, get: wcs1('https://service.pdok.nl/rws/ahn/wcs/v1_0', 'dtm_05m', 'image/tiff'), credit: 'Heights: Actueel Hoogtebestand Nederland, https://www.ahn.nl' },
    { name: 'Flanders, DHMV II', box: [50.6, 2.5, 51.6, 6], at: degrees, get: wcs1('https://geo.api.vlaanderen.be/el-dtm/wcs', 'EL.GridCoverage.DTM', 'image/tiff'), credit: 'Heights: Digitaal Vlaanderen, DHMV II, https://www.vlaanderen.be/digitaal-vlaanderen' },
    { name: 'Italy, TINITALY 10 m', box: [35.4, 6.6, 47.1, 18.6], at: degrees, get: wcs1('https://tinitaly.pi.ingv.it/TINItaly_1_1/wcs', 'TINItaly_1_1:tinitaly_dem'), credit: 'Heights: TINITALY/1.1, Tarquini et al., INGV, CC BY 4.0, https://doi.org/10.13127/tinitaly/1.1' },
    { name: 'United States, USGS 3DEP', box: [18.8, -179, 71.5, -64], at: degrees, get: esri('https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'), credit: 'Heights: U.S. Geological Survey, 3D Elevation Program, https://www.usgs.gov/3dep' },
];
const holds = (s, p) => p.lat > s.box[0] && p.lat < s.box[2] && p.lon > s.box[1] && p.lon < s.box[3];

// Fine heights for a strip along the road, laid into `coarse` (lat, lon) => metres, which goes on where they end.
// Returns { heights, name, credit }, or null when no country's own heights are there.
const REACH = 190, FADE = 90, STEP = 2;
export async function fineHeights(points, coarse, progress) {
    for (const s of HEIGHTS.filter(s => points.every(p => holds(s, p)))) try {
        const flat = s.at === degrees, mid = points[points.length >> 1], ux = flat ? 111320 * cos(mid.lat * RAD) : 1, uy = flat ? 110574 : 1, size = s.tile ?? 480, tx = size / ux, ty = size / uy, road = []; // every 40 m of the road, in the source's coordinates
        for (let i = 0; i < points.length; i++) { const a = s.at(points[i].lat, points[i].lon), b = points[i + 1] ? s.at(points[i + 1].lat, points[i + 1].lon) : a, n = max(1, ceil(hypot((b[0] - a[0]) * ux, (b[1] - a[1]) * uy) / 40)); for (let k = 0; k < n; k++) road.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
        const wanted = new Set(); for (const [x, y] of road) for (const a of [-REACH, 0, REACH]) for (const b of [-REACH, 0, REACH]) wanted.add(`${floor((x + a / ux) / tx)},${floor((y + b / uy) / ty)}`); const tiles = new Map(); let done = 0, gone = 0;
        const load = async k => { const [i, j] = k.split(',').map(Number), w = ceil(size / STEP), box = [i * tx, j * ty, (i + 1) * tx, (j + 1) * ty].map(v => +v.toFixed(flat ? 8 : 2));
            try { const b = await s.get(...box, w, w); let t; if (s.raw) { if (b.length !== w * w * 4) throw new Error('is not the size asked for'); t = { w, h: w, x: box[0], y: box[3], dx: (box[2] - box[0]) / w, dy: (box[3] - box[1]) / w, v: new Float32Array(b.slice().buffer) }; } else { const f = await openTiff(ofBytes(b)); if (f.width * f.height > 4e6) throw new Error('is too big'); t = { w: f.width, h: f.height, x: f.origin?.[0] ?? box[0], y: f.origin?.[1] ?? box[3], dx: f.scale?.[0] ?? (box[2] - box[0]) / f.width, dy: f.scale?.[1] ?? (box[3] - box[1]) / f.height, v: await f.window(0, 0, f.width, f.height) }; }
                for (let q = 0; q < t.v.length; q++) if (!(t.v[q] > -450 && t.v[q] < 9000)) t.v[q] = NaN; tiles.set(k, t); } catch (e) { gone++; if (gone > 2 && gone > tiles.size) throw e; } progress?.(++done / wanted.size); };
        const list = [...wanted]; await load(list.shift()); if (gone) throw new Error('did not answer'); await all(list, 5, load);
        const fine = (lat, lon) => { const [x, y] = s.at(lat, lon), t = tiles.get(`${floor(x / tx)},${floor(y / ty)}`); if (!t) return NaN; const u = max(0, min(t.w - 1.001, (x - t.x) / t.dx - .5)), v = max(0, min(t.h - 1.001, (t.y - y) / t.dy - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * t.w + i; return (t.v[k] * (1 - a) + t.v[k + 1] * a) * (1 - b) + (t.v[k + t.w] * (1 - a) + t.v[k + t.w + 1] * a) * b; };
        const seen = points.map(p => fine(p.lat, p.lon) - coarse(p.lat, p.lon)), good = seen.filter(Number.isFinite).sort((a, b) => a - b); if (good.length < seen.length * .97) throw new Error(`has no heights for ${round(100 - good.length / seen.length * 100)}% of the road`); const shift = good[good.length >> 1]; if (abs(shift) > 60) throw new Error('is far from every other map');
        // How far off the road: buckets of its 40 m steps.
        const B = REACH + FADE, near = new Map(); for (const [x, y] of road) { const k = `${floor(x * ux / B)},${floor(y * uy / B)}`; (near.get(k) ?? near.set(k, []).get(k)).push([x * ux, y * uy]); }
        return { name: s.name, credit: s.credit, heights: (lat, lon) => { const [x, y] = s.at(lat, lon), X = x * ux, Y = y * uy, a = floor(X / B), b = floor(Y / B); let d = 1e9; for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const p of near.get(`${i},${j}`) ?? []) d = min(d, hypot(p[0] - X, p[1] - Y)); const far = coarse(lat, lon) + shift; if (d > REACH - 10) return far; const h = fine(lat, lon); if (!Number.isFinite(h)) return far; const t = max(0, min(1, (REACH - 10 - d) / FADE)), w = t * t * (3 - 2 * t); return h * w + far * (1 - w); } };
    } catch (e) { console.warn(`  ${s.name}: ${e.message}`); } return null;
}

// ---- Photographs from above ----
const wms = (url, layer, most = 4096) => ({ most, get: (s, w, n, e, x, y) => ask(`${url}${url.includes('?') ? '&' : '?'}SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:4326&BBOX=${s},${w},${n},${e}&WIDTH=${x}&HEIGHT=${y}&FORMAT=image/jpeg`, { wait: 90000 }) });
const land = (name, box, url, layer, credit, most) => ({ name, box, credit: `Aerial photograph: ${credit}`, ...wms(url, layer, most) });
export const PHOTOS = [
    land('Poland', [49, 14.1, 54.9, 24.2], 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution', 'Raster', 'GUGiK, ortofotomapa, https://www.geoportal.gov.pl'),
    land('France', [41.3, -5.2, 51.1, 9.6], 'https://data.geopf.fr/wms-r/wms', 'ORTHOIMAGERY.ORTHOPHOTOS', 'IGN, BD ORTHO, Licence Ouverte 2.0, https://geoservices.ign.fr'),
    land('Spain', [27.5, -18.3, 43.9, 4.4], 'https://www.ign.es/wms-inspire/pnoa-ma', 'OI.OrthoimageCoverage', 'PNOA CC BY 4.0 scne.es, https://www.scne.es'),
    land('Switzerland', [45.8, 5.9, 47.9, 10.5], 'https://wms.geo.admin.ch/', 'ch.swisstopo.swissimage', 'Federal Office of Topography swisstopo, SWISSIMAGE, https://www.swisstopo.admin.ch'),
    land('Netherlands', [50.7, 3.3, 53.6, 7.3], 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0', 'Actueel_orthoHR', 'Beeldmateriaal.nl, CC BY 4.0, https://www.pdok.nl'),
    land('Flanders', [50.6, 2.5, 51.6, 6], 'https://geo.api.vlaanderen.be/OMWRGBMRVL/wms', 'Ortho', 'Digitaal Vlaanderen, https://www.vlaanderen.be/digitaal-vlaanderen'),
    land('Wallonia', [49.4, 2.8, 50.9, 6.5], 'https://geoservices.wallonie.be/arcgis/services/IMAGERIE/ORTHO_LAST/MapServer/WMSServer', '0', 'Service public de Wallonie, CC BY 4.0, https://geoportail.wallonie.be'),
    land('Czechia', [48.5, 12, 51.1, 18.9], 'https://ags.cuzk.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer', '0', 'ČÚZK, Ortofoto ČR, CC BY 4.0, https://geoportal.cuzk.cz'),
    land('Slovakia', [47.7, 16.8, 49.7, 22.6], 'https://zbgisws.skgeodesy.sk/zbgis_ortofoto_wms/service.svc/get', '1', 'GKÚ Bratislava and NLC, Ortofotomozaika SR, CC BY 4.0, https://www.geoportal.sk'),
    land('Brandenburg and Berlin', [51.3, 11.2, 53.6, 14.8], 'https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms', 'bebb_dop20c', 'GeoBasis-DE/LGB, dl-de/by-2-0, https://geobasis-bb.de'),
    land('Bavaria', [47.2, 8.9, 50.6, 13.9], 'https://geoservices.bayern.de/od/wms/dop/v1/dop40', 'by_dop40c', 'Bayerische Vermessungsverwaltung, CC BY 4.0, https://www.geodaten.bayern.de'),
    land('North Rhine-Westphalia', [50.3, 5.8, 52.6, 9.5], 'https://www.wms.nrw.de/geobasis/wms_nw_dop', 'nw_dop_rgb', 'Geobasis NRW, dl-de/zero-2-0, https://www.bezreg-koeln.nrw.de/geobasis-nrw'),
    land('Saxony', [50.1, 11.8, 51.7, 15.1], 'https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest', 'sn_dop_020', 'GeoSN, dl-de/by-2-0, https://www.landesvermessung.sachsen.de'),
    land('Thuringia', [50.2, 9.8, 51.7, 12.7], 'https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP', 'th_dop', 'GDI-Th, dl-de/by-2-0, https://www.geoportal-th.de'),
    land('Rhineland-Palatinate', [48.9, 6.1, 50.95, 8.6], 'https://geo4.service24.rlp.de/wms/rp_dop20.fcgi', 'rp_dop20', 'GeoBasis-DE/LVermGeoRP, dl-de/by-2-0, https://www.lvermgeo.rlp.de'),
    land('Lower Saxony', [51.2, 6.5, 53.95, 11.7], 'https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms', 'ni_dop20', 'LGLN, CC BY 4.0, https://www.lgln.niedersachsen.de'),
    land('Schleswig-Holstein', [53.3, 7.8, 55.1, 11.4], 'https://dienste.gdi-sh.de/WMS_SH_DOP20col_OpenGBD', 'sh_dop20_rgb', 'GeoBasis-DE/LVermGeo SH, CC BY 4.0, https://www.schleswig-holstein.de/geodaten'),
    land('Mecklenburg-Vorpommern', [53.1, 10.5, 54.75, 14.5], 'https://www.geodaten-mv.de/dienste/adv_dop', 'mv_dop', 'GeoBasis-DE/M-V, https://www.laiv-mv.de'),
    land('Baden-Württemberg', [47.5, 7.5, 49.8, 10.5], 'https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C', 'IMAGES_DOP_20_RGB', 'LGL, dl-de/by-2-0, https://www.lgl-bw.de'),
    land('Helsinki', [60.05, 24.75, 60.35, 25.3], 'https://kartta.hel.fi/ws/geoserver/avoindata/wms', 'avoindata:Ortoilmakuva_2023_5cm', 'City of Helsinki, CC BY 4.0, https://hri.fi'),
    land('Tuscany', [42.2, 9.6, 44.5, 12.4], 'https://www502.regione.toscana.it/ows_ofc/com.rt.wms.RTmap/wms?map=owsofc', 'rt_ofc.5k22.32bit', 'Regione Toscana, CC BY 4.0, https://www.regione.toscana.it/geoscopio', 2048),
    { name: 'United States', box: [18.8, -179, 71.5, -64], most: 4000, credit: 'Aerial photograph: USDA NAIP, by the U.S. Geological Survey, https://www.usgs.gov', get: (s, w, n, e, x, y) => ask(`https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=${w},${s},${e},${n}&bboxSR=4326&imageSR=4326&size=${x},${y}&format=jpg&bandIds=0,1,2&f=image`, { wait: 90000 }) },
];
// Most of its haze is gone already, and its woods are so dark that they need more light than an aeroplane's.
export const WORLD_PHOTO = { name: 'the satellites (10 m)', ...wms('https://tiles.maps.eox.at/wms', 's2cloudless'), credit: 'Satellite picture: Sentinel-2 cloudless, https://s2maps.eu, by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 and 2017), CC BY 4.0' };
// The air between the aeroplane and the ground lies over a photograph as a blue veil, and every survey is lit differently. Returns
// [red, green, blue, times, bare]: what to take off each colour, how much brighter it is to be then, and from 0 to 1 whether it was
// taken before the leaves were out: northern stages are driven in summer, so the game turns its bare ground green (src/mods/game.js).
function haze(d, air = 1, most = 1.7) {
    const rows = [0, 1, 2].map(() => new Uint32Array(256)); let n = 0; for (let i = 0; i < d.length - 2; i += 3 * 53) { for (let k = 0; k < 3; k++) rows[k][d[i + k]]++; n++; } const at = (r, share) => { let s = 0; for (let v = 0; v < 256; v++) if ((s += r[v]) >= n * share) return v; return 255; }, dark = rows.map(r => at(r, .02)), off = dark.map((v, k) => round(min(80, v * air * (k === 2 ? .92 : .75)))); off[1] = min(off[1], round(off[0] * 1.25 + 2)); const // dark woods are green themselves: taking all of that off would turn bare fields pink
        mean = rows.reduce((s, r, k) => s + r.reduce((a, c, v) => a + c * max(0, v - off[k]), 0) / n, 0) / 3; const times = max(.95, min(most, 80 / max(1, mean))); let bare = 0, green = 0; for (let i = 0; i < d.length - 2; i += 3 * 53) { const [r, g, b] = [0, 1, 2].map(k => max(0, d[i + k] - off[k]) * times); if (r > g + 3 && r - b > 14) bare++; else if (g >= r && g > b + 6) green++; }
    return [...off, +times.toFixed(3), +max(0, min(1, (bare / max(1, bare + green) - .5) * 2.5)).toFixed(2)];
}
// The picture under the stage: exactly its box, [west, south, east, north]. colour(lat, lon): what the picture shows there.
export async function photoOf([w, s, e, n], middle, { side = 4096, most = 24 << 20 } = {}) {
    const wide = (e - w) * cos(middle.lat * RAD), high = n - s, dims = m => [round(m * min(1, wide / high)), round(m * min(1, high / wide))];
    for (const p of [...PHOTOS.filter(p => [[s, w], [s, e], [n, w], [n, e]].every(([lat, lon]) => holds(p, { lat, lon }))), WORLD_PHOTO]) try {
        let why = null; for (const m of [side, 3000, 2048]) { if (m > min(side, p.most) && m !== 2048 && side >= 2048) continue; let jpeg, d; try { jpeg = await p.get(s, w, n, e, ...dims(m)); d = decodeJpeg(jpeg); } catch (x) { why = x; continue; } if (jpeg.length > most) continue;
            let sum = 0, square = 0, blank = 0, k = 0; for (let i = 0; i < d.data.length; i += 3 * 97) { const v = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3; sum += v; square += v * v; blank += v > 252 || v < 2; k++; } if (blank / k > .06 || square / k - (sum / k) ** 2 < 25) throw new Error(`has no picture for ${round(blank / k * 100)}% of this place`);
            const tone = haze(d.data, ...p === WORLD_PHOTO ? [.68, 2.3] : []); return { name: p.name, credit: p.credit, jpeg, tone, size: [d.width, d.height], colour: (lat, lon) => { const i = floor((lon - w) / (e - w) * d.width), j = floor((n - lat) / (n - s) * d.height), o = (j * d.width + i) * 3; return i < 0 || j < 0 || i >= d.width || j >= d.height ? null : [0, 1, 2].map(k => max(0, (d.data[o + k] - tone[k]) * tone[3])); } }; } throw why ?? new Error('sent no picture');
    } catch (e) { console.warn(`  Photograph, ${p.name}: ${e.message}`); } return null;
}

// ---- What covers the ground, 10 m, the whole world ----
export const COVER_CREDIT = 'Land cover: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0, https://esa-worldcover.org';
export async function landCover({ south, west, north, east }) {
    const deg = 1 / 12000, list = []; for (let la = floor(south / 3) * 3; la < north; la += 3) for (let lo = floor(west / 3) * 3; lo < east; lo += 3) list.push([la, lo]);
    const parts = await Promise.all(list.map(async ([la, lo]) => { const name = `${la < 0 ? 'S' : 'N'}${String(abs(la)).padStart(2, '0')}${lo < 0 ? 'W' : 'E'}${String(abs(lo)).padStart(3, '0')}`, t = await openTiff(part(`https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${name}_Map.tif`)); const x = max(0, floor((west - lo) / deg)), y = max(0, floor((la + 3 - north) / deg)), w = min(36000, ceil((east - lo) / deg)) - x, h = min(36000, ceil((la + 3 - south) / deg)) - y; return { la, lo, x, y, w, h, v: await t.window(x, y, w, h) }; }));
    return (lat, lon) => { for (const p of parts) { const i = floor((lon - p.lo) / deg) - p.x, j = floor((p.la + 3 - lat) / deg) - p.y; if (i >= 0 && j >= 0 && i < p.w && j < p.h) return p.v[j * p.w + i] || 0; } return 0; };
}

// ---- How high every tree is, 1 m, the whole world ----
export const CANOPY_CREDIT = 'Tree heights: Meta and World Resources Institute, High Resolution Canopy Height Maps, CC BY 4.0, https://registry.opendata.aws/dataforgood-fb-forests/';
const quad = (x, y, z) => Array.from({ length: z }, (_, i) => (x >> z - 1 - i & 1) + 2 * (y >> z - 1 - i & 1)).join(''), WORLD = 20037508.342789244;
export async function treeHeights(points, reach = 200, progress) {
    const flat = p => [p.lon / 180 * WORLD, asinh(tan(p.lat * RAD)) * 6378137], k = 1 / cos(points[0].lat * RAD), S = 512, files = new Map(), wanted = new Map(), size = 2 * WORLD / 1024, res = size / 32768; let last = null;
    for (const p of points.map(flat)) { const n = last ? max(1, ceil(hypot(p[0] - last[0], p[1] - last[1]) / 80)) : 1; for (let q = 1; q <= n; q++) { const x = last ? last[0] + (p[0] - last[0]) * q / n : p[0], y = last ? last[1] + (p[1] - last[1]) * q / n : p[1], r = reach * k; for (const a of [-r, 0, r]) for (const b of [-r, 0, r]) { const i = floor((x + a + WORLD) / res / S), j = floor((WORLD - y - b) / res / S); wanted.set(i * 1e6 + j, [i, j]); } } last = p; }
    let done = 0; const tiles = new Map(), per = 32768 / S; await all([...wanted], 8, async ([key, [i, j]]) => { const a = floor(i / per), b = floor(j / per), name = quad(a, b, 10), t = await (files.get(name) ?? files.set(name, openTiff(part(`https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/${name}.tif`))).get(name)); if (t.width !== 32768) throw new Error('The tree map has another size than before.'); tiles.set(key, Uint8Array.from(await t.window((i - a * per) * S, (j - b * per) * S, S, S), v => v > 0 && v < 90 ? v : 0)); progress?.(++done / wanted.size); });
    const at = (i, j) => tiles.get(floor(i / S) * 1e6 + floor(j / S))?.[(j % S) * S + i % S] ?? 0;
    // Every crown's top: the highest place within its own reach. Returns [[lat, lon, height], …]
    const tops = () => { const out = [], m = res / k; for (const [key, v] of tiles) { const ti = floor(key / 1e6) * S, tj = (key % 1e6) * S; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const h = v[y * S + x]; if (h < 3) continue; const r = ceil(min(4.2, .9 + h * .13) / m), i = ti + x, j = tj + y; let top = true; for (let b = -r; b <= r && top; b++) for (let a = -r; a <= r; a++) { if (a * a + b * b > r * r || !a && !b) continue; const q = at(i + a, j + b); if (q > h || q === h && (b < 0 || !b && a < 0)) { top = false; break; } } if (top) out.push([atan(sinh((WORLD - (j + .5) * res) / 6378137)) / RAD, ((i + .5) * res - WORLD) / WORLD * 180, h]); } } return out; };
    return { tops, at: (lat, lon) => { const [x, y] = flat({ lat, lon }); return at(floor((x + WORLD) / res), floor((WORLD - y) / res)); } };
}
