// A road from whatever a map or a watch exports: GPX, KML, GeoJSON or plain "lat, lon" lines. Returns [{ lat, lon, ele? }].
export function readRoute(text, name = '') {
    const points = [], add = (lat, lon, ele) => { lat = +lat; lon = +lon; ele = ele === undefined || ele === '' ? NaN : +ele; if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180) points.push(Number.isFinite(ele) ? { lat, lon, ele } : { lat, lon }); };
    if (/<gpx/i.test(text)) {
        const kind = /<trkpt/i.test(text) ? 'trkpt' : /<rtept/i.test(text) ? 'rtept' : 'wpt';
        for (const m of text.matchAll(new RegExp(`<${kind}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${kind}>)`, 'gi'))) add(m[1].match(/\blat\s*=\s*["']([^"']+)/i)?.[1], m[1].match(/\blon\s*=\s*["']([^"']+)/i)?.[1], m[2]?.match(/<ele>\s*([^<\s]+)/i)?.[1]);
    } else if (/<kml/i.test(text)) { // the longest line in the file
        const lines = [...text.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/gi)].map(m => m[1].trim().split(/\s+/)); for (const c of lines.reduce((a, b) => b.length > a.length ? b : a, [])) { const [lon, lat, ele] = c.split(','); add(lat, lon, +ele ? ele : undefined); }
    } else if (/^\s*[{[]/.test(text)) {
        let j; try { j = JSON.parse(text); } catch { throw new Error('The GeoJSON file is damaged.'); } const lines = [], look = o => { if (!o || typeof o !== 'object') return; if (o.type === 'LineString') lines.push(o.coordinates); else if (o.type === 'MultiLineString') lines.push(...o.coordinates); else [o.geometry, ...o.features ?? [], ...o.geometries ?? []].forEach(look); }; look(j);
        for (const c of lines.reduce((a, b) => b.length > a.length ? b : a, [])) add(c[1], c[0], c[2]);
    } else for (const line of text.split(/\r?\n/)) { const m = line.trim().match(/^(-?\d+(?:\.\d+)?)[\s,;]+(-?\d+(?:\.\d+)?)(?:[\s,;]+(-?\d+(?:\.\d+)?))?$/); if (m) add(m[1], m[2], m[3]); }
    if (points.length < 2) throw new Error(`No road found in ${name || 'that file'}. Export a track or route as GPX, KML or GeoJSON.`); return points;
}
