// Fetches everything that is known about the country along a road, all of it at once. Whatever does not answer is left out and
// named in `missing`; the stage is made without it.
import { boundsOf } from './stage_maker.js';
import { CLIMATE_CREDIT, climateAt, countryside, floraOf, lookFor, soilOf } from './climate.js';
import { CREDITS, heightsFor, mapAround } from './places.js';
import { CANOPY_CREDIT, COVER_CREDIT, fineHeights, landCover, photoOf, treeHeights } from './sources.js';
export async function country(given, say = () => {}) {
    const { ortho, points } = boundsOf(given), [west, south, east, north] = ortho, room = .0008, box = { south: south - room, north: north + room, west: west - room, east: east + room }, out = { credits: [], missing: [], found: [] }, longest = points.length * 4 / 1000, reach = longest > 18 ? 120 : 200, sparse = points.filter((_, i) => !(i % 10) || i === points.length - 1);
    const get = async (what, work, credit) => { const from = Date.now(); try { const v = await work(); if (!v) throw new Error('nothing for this place'); const c = credit ?? v.credit; out.credits.push(...[c].flat()); out.found.push(`${what}${v.name ? `: ${v.name}` : ''}`); say(`  ${what}${v.name ? `, ${v.name}` : ''} (${Math.round((Date.now() - from) / 1000)} s)`); return v; } catch (e) { out.missing.push(`${what} (${e.message})`); say(`  ${what}: missing, ${e.message}`); return null; } };
    const [rough, map, landcover, photo, trees] = await Promise.all([heightsFor(box), get('Map', () => mapAround(points, box), CREDITS.map), get('Land cover', () => landCover(box), COVER_CREDIT), get('Photograph from above', () => photoOf(ortho, points[0])), get('Height of every tree', () => treeHeights(sparse, reach), CANOPY_CREDIT)]);
    out.credits.unshift(CREDITS.heights); const fine = await get('Fine heights', () => fineHeights(sparse, rough));
    const middle = points[points.length >> 1], climate = await climateAt(middle.lat, middle.lon), lies = countryside(points, landcover, photo), look = lookFor(climate, middle, lies); if (climate) out.credits.push(CLIMATE_CREDIT);
    const flora = floraOf(climate, middle.lat, look); if (photo && flora && !(lies?.crops > .1)) photo.tone[4] = 0; // brown there is dry, not a field before spring
    return Object.assign(out, { climate, lies, look, flora, soil: soilOf(points, landcover, photo), heights: fine?.heights ?? rough, fine: !!fine, map: map ?? undefined, landcover: landcover ?? undefined, photo: photo ?? undefined, canopy: trees?.tops(), reach: reach - 25 });
}
