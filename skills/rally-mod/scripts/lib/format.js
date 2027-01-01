// What a mod is, and the one checker behind the Mods tab, `rally-mod` and the register's own test.
// Plain JavaScript with no imports, so it runs in a browser and in Node alike. A mod is data: nothing in it is ever run.
export const FORMAT = 1;
export const TYPES = { car: 'Car', livery: 'Livery', sponsors: 'Sponsors', stage: 'Stage', pacenotes: 'Pacenotes' };
export const CLASSES = { rally2: 0, rally1: 1, wrc: 2 }, BASES = { ...CLASSES, fabia: 0, yaris: 1, focus: 2 }; // the last three: how mods called them at first
export const LIVERY_FOR = { skarvane: 0, rally2: 0, rally1: 1, wrc: 2 }; // the game's own cars, which have one livery sheet each
export const SKIES = { baranowo: 'Fields, summer afternoon', ouninpohja: 'Forest, clear', col_de_turini_full: 'Mountains, morning' };
// What grows beside the road, and what its ground is like; without one, the green fields and woods of the north.
export const LOOKS = { mediterranean: 'Umbrella pines, olives, scrub, rocks and dry grass', desert: 'Bare earth in its own colour, boulders, brush and low junipers', savanna: 'High golden grass, flat-topped thorn trees and bushes', steppe: 'Open hills of dry tussock, stones and few trees: Iceland, Otago, Patagonia, the high plains' };
export const RIGHTS = { own: 'I made everything in it', permission: 'The makers gave me permission', licensed: 'Its parts are under free licences' };
export const LICENCES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'CC-BY-NC-SA-4.0', 'ODbL-1.0', 'MIT'];
const MB = 1 << 20;
export const LIMITS = { file: 95 * MB, mod: 400 * MB, shared: 60 * MB, model: 60 * MB, image: 25 * MB, preview: 2 * MB, json: 256 << 10, voice: 40 * MB, scenery: 12, piece: [60e3, 200e3],  texture: 4096, triangles: [250e3, 800e3], stage: 900 * MB };
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,'’()+/–-]{1,39}$/u, ID = /^[a-z0-9][a-z0-9-]{2,39}$/, PATH = /^(?!.*(?:^|\/)\.)[\w][\w ./-]{0,119}$/;
const text = (v, most) => typeof v === 'string' && v.trim().length > 0 && v.length <= most && !/[<>\u0000-\u001f]/.test(v);
const array = v => v === undefined ? [] : Array.isArray(v) ? v : [v];

// "private": true marks a mod with somebody else's work in it: it plays in the browser it is opened in, and neither the game nor the
// server puts it on the list.
export const refusal = m => m?.private ? '"private" is set in mod.json: this mod holds work that is not its author\'s to share, so it stays on this computer.' : null;
// Every call the co-driver can be asked to read, and how it is said in English. Two more, of any name that starts with crash_, are for after a crash.
const BENDS = { hp: 'hairpin', open_hp: 'open hairpin', square: 'square', one: 'one', two: 'two', three: 'three', four: 'four', five: 'five', six: 'six', flat: 'flat' }, each = (list, f) => Object.fromEntries(list.map(f));
export const CALLS = { ...each(Object.entries(BENDS).flatMap(([k, t]) => ['left', 'right'].map(s => [`${k}_${s}`, `${t} ${s}`])), e => e), ...each(['tightens', 'opens'].flatMap(w => Object.entries(BENDS).map(([k, t]) => [`${w}_${k}`, `${w} ${t}`])), e => e), long: 'long', verylong: 'very long', into: 'into', and: 'and', caution: 'caution', double_caution: 'double caution', crest: 'crest', jump: 'jump', over_crest: 'over crest', over_jump: 'over jump', tofinish: 'to finish', finish: 'finish',
    ...each([50, 60, 70, 80, 90, 100, 120, 140, 150, 160, 180, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000], n => [n, `${n}`]) };
export const CORNERS = Object.keys(CALLS).filter(w => /_(left|right)$/.test(w));
// Recordings are named <call><take>, such as hp_left1.wav, and <call>_<take> after a number, such as 100_1.wav: the way Richard Burns Rally does it.
export function takesIn(names, kinds = 'ogg|wav') {
    const found = new Map(), at = new Map(names.map(n => [n.split('/').pop().toLowerCase(), n])), crashes = new Set([...at.keys()].map(n => n.match(/^(crash_[a-z]{1,20})_?\d*\./)?.[1]).filter(Boolean));
    for (const w of [...Object.keys(CALLS), ...crashes]) { const shape = new RegExp(`^${w}(?:${/\d$/.test(w) ? '_' : '_?'}(\\d+))?\\.(${kinds})$`), list = [...at].map(([n, path]) => [n.match(shape), path]).filter(([m]) => m).sort((a, b) => (a[0][1] ?? 0) - (b[0][1] ?? 0)).map(([, path]) => path); if (list.length) found.set(w, list); }
    return found;
}

// The files a mod's mod.json names. Only these are ever downloaded.
export function filesOf(m) {
    const s = m?.[m?.type] ?? {}; return [...new Set([m?.preview, s.model, s.setup, s.image, ...array(s.boards), ...array(s.pack), s.aerial, ...array(m?.type === 'stage' ? s.models : undefined), s.voice, s.words].filter(f => typeof f === 'string'))];
}

export function checkManifest(m) {
    const errors = [], warnings = [], need = (ok, message) => { if (!ok) errors.push(message); };
    if (!m || typeof m !== 'object' || Array.isArray(m)) return { errors: ['mod.json must hold one object: { "format": 1, … }.'], warnings };
    need(m.format === FORMAT, `"format" must be ${FORMAT}.`);
    need(ID.test(m.id ?? ''), '"id" must be 3 to 40 small letters, digits and dashes, such as "forest-loop".');
    need(typeof m.name === 'string' && NAME.test(m.name), '"name" must be 2 to 40 letters, digits, spaces and simple punctuation.');
    need(typeof m.author === 'string' && NAME.test(m.author), '"author" must be 2 to 40 letters, digits, spaces and simple punctuation.');
    need(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(m.version ?? ''), '"version" must look like 1.0.0.');
    need(m.type in TYPES && Object.hasOwn(TYPES, m.type), `"type" must be one of ${Object.keys(TYPES).join(', ')}.`);
    need(text(m.licence, 60), '"licence" is missing. Say how others may use the mod, for example "CC-BY-4.0".');
    need(m.private === undefined || m.private === true, '"private" is true or left out.');
    need(m.private === true || Object.hasOwn(RIGHTS, m.rights ?? ''), `"rights" must be one of ${Object.keys(RIGHTS).join(', ')}: why you may share what is in the mod.`);
    need(Array.isArray(m.sources) && m.sources.length > 0 && m.sources.length <= 40 && m.sources.every(s => text(s, 300)), '"sources" must list where every model, picture and map in it came from, one line each. "Made by me in Blender" is fine.');
    need(m.description === undefined || text(m.description, 400), '"description" must be plain text of at most 400 characters.');
    if (text(m.licence, 60) && !LICENCES.includes(m.licence)) warnings.push(`"${m.licence}" is not one of the usual licences (${LICENCES.join(', ')}). Check that people will understand it.`);
    if (!m.preview) warnings.push('There is no "preview" picture, so the list shows a plain tile.');
    if (errors.length && !Object.hasOwn(TYPES, m.type ?? '')) return { errors, warnings };
    const s = m[m.type], other = Object.keys(TYPES).filter(t => t !== m.type && m[t] !== undefined);
    need(!other.length, `A mod does one thing. Remove "${other.join('", "')}" or make it a second mod.`);
    if (!s || typeof s !== 'object') { errors.push(`"${m.type}" is missing. See the example in the guide.`); return { errors, warnings }; }
    const path = (v, what, kinds) => { need(typeof v === 'string' && PATH.test(v) && !v.includes('//') && kinds.test(v), `${what} must name a ${String(kinds).replace(/[^a-z|]/g, '').replace(/i$/, '').replaceAll('|', ', ')} file inside the mod.`); }, picture = /\.(png|jpe?g|webp)$/i;
    if (m.preview !== undefined) path(m.preview, '"preview"', picture);
    if (m.type === 'car') { path(s.model, '"car.model"', /\.glb$/i); need(Object.hasOwn(BASES, s.base ?? ''), `"car.base" must be ${Object.keys(CLASSES).join(', ')}: whose engine, gears and sound it uses.`); if (s.setup !== undefined) path(s.setup, '"car.setup"', /\.json$/i); }
    if (m.type === 'livery') { path(s.image, '"livery.image"', picture); need(Object.hasOwn(LIVERY_FOR, s.for ?? '') || ID.test(s.for ?? ''), `"livery.for" must be ${Object.keys(LIVERY_FOR).join(', ')} or the id of a car mod.`); }
    if (m.type === 'sponsors') { need(Array.isArray(s.boards) && s.boards.length >= 1 && s.boards.length <= 2, '"sponsors.boards" must list one or two pictures.'); array(s.boards).forEach((b, i) => path(b, `Board ${i + 1}`, picture)); need(s.event === undefined || typeof s.event === 'string' && NAME.test(s.event) && s.event.length <= 24, '"sponsors.event" must be at most 24 letters, digits and spaces.'); }
    if (m.type === 'stage') { need(array(s.pack).length > 0 && array(s.pack).length <= 40, '"stage.pack" must name the stage file, or its parts in order.'); array(s.pack).forEach((b, i) => path(b, `Stage part ${i + 1}`, /\.(gz|pack|part\d+)$/i)); if (s.aerial !== undefined) path(s.aerial, '"stage.aerial"', picture); if (s.models !== undefined) { need(Array.isArray(s.models) && s.models.length <= LIMITS.scenery, `"stage.models" must list at most ${LIMITS.scenery} models.`); array(s.models).slice(0, 40).forEach((b, i) => path(b, `Model ${i + 1}`, /\.glb$/i)); } need(s.sky === undefined || Object.hasOwn(SKIES, s.sky), `"stage.sky" must be ${Object.keys(SKIES).join(', ')}.`); need(s.look === undefined || Object.hasOwn(LOOKS, s.look), `"stage.look" must be ${Object.keys(LOOKS).join(', ')}, or left out.`); }
    if (m.type === 'pacenotes') { path(s.voice, '"pacenotes.voice"', /\.wav$/i); path(s.words, '"pacenotes.words"', /\.json$/i); }
    return { errors, warnings };
}

// ---- Files ----
export function imageSize(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (at, n) => String.fromCharCode(...b.subarray(at, at + n));
    if (b.length > 24 && v.getUint32(0) === 0x89504e47) return { kind: 'png', width: v.getUint32(16), height: v.getUint32(20) };
    if (b.length > 30 && tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP') { const k = tag(12, 4); return { kind: 'webp', ...(k === 'VP8X' ? { width: 1 + (v.getUint32(24, true) & 0xffffff), height: 1 + (v.getUint32(26, true) >> 8 & 0xffffff) } : k === 'VP8L' ? { width: 1 + (v.getUint32(21, true) & 0x3fff), height: 1 + (v.getUint32(21, true) >> 14 & 0x3fff) } : { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff }) }; }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) for (let at = 2; at + 9 < b.length;) { if (b[at] !== 0xff) { at++; continue; } const m = b[at + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { kind: 'jpg', width: v.getUint16(at + 7), height: v.getUint16(at + 5) }; at += m === 0xff ? 1 : m === 1 || m >= 0xd0 && m <= 0xd9 ? 2 : 2 + v.getUint16(at + 2); }
    return null;
}
const isPointer = b => b.length < 400 && new TextDecoder().decode(b.subarray(0, 40)).startsWith('version https://git-lfs');
export async function gunzip(bytes, most = LIMITS.stage) {
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), parts = []; let size = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > most) { await reader.cancel(); throw new Error('The stage unpacks to more than the game can load.'); } parts.push(value); }
    const out = new Uint8Array(size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
export const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

// ---- Car models ----
export const WHEEL = /wheel|tyre|tire|\brim/i, CORNER = [/(^|[^a-z])(fl|lf)([^a-z]|$)|front.?left|left.?front/i, /(^|[^a-z])(fr|rf)([^a-z]|$)|front.?right|right.?front/i, /(^|[^a-z])(rl|lr|bl)([^a-z]|$)|(rear|back).?left|left.?(rear|back)/i, /(^|[^a-z])(rr|br)([^a-z]|$)|(rear|back).?right|right.?(rear|back)/i];
export const cornerOf = name => WHEEL.test(name) && !/steer/i.test(name) ? CORNER.findIndex(r => r.test(name)) : -1;
const KNOWN = new Set(['KHR_materials_clearcoat', 'KHR_materials_emissive_strength', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_transmission', 'KHR_materials_unlit', 'KHR_materials_volume', 'KHR_materials_sheen', 'KHR_materials_iridescence', 'KHR_materials_anisotropy', 'KHR_materials_dispersion', 'KHR_texture_transform', 'KHR_mesh_quantization', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'EXT_texture_webp', 'KHR_lights_punctual', 'KHR_node_visibility']);
const multiply = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const local = n => { if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [a, b, c] = n.scale ?? [1, 1, 1], [i, j, k] = n.translation ?? [0, 0, 0]; return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, i, j, k, 1]; };
const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], grow = (box, p) => { for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], p[i]); box[i + 3] = Math.max(box[i + 3], p[i]); } };

function openModel(b) {
    const errors = [], warnings = [], facts = {}, stop = message => ({ errors: [message], warnings, facts });
    if (b.length < 20) return stop('The model is empty.'); const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2) return stop('The model is not a glTF 2.0 .glb file. In Blender: File, Export, glTF 2.0, format "glTF Binary (.glb)".');
    let g; try { const n = v.getUint32(12, true); if (n > b.length - 20) throw 0; g = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n))); } catch { return stop('The model file is damaged.'); }
    const outside = [...g.images ?? [], ...g.buffers ?? []].filter(o => o.uri && !o.uri.startsWith('data:')); if (outside.length) errors.push('The model points at files outside itself. Export it as one .glb with the textures inside.');
    if ((g.extensionsUsed ?? []).some(e => /draco/i.test(e))) errors.push('The model uses Draco compression. Turn "Compression" off when exporting.'); const strange = (g.extensionsRequired ?? []).filter(e => !KNOWN.has(e) && !/draco/i.test(e)); if (strange.length) errors.push(`The game cannot read ${strange.join(', ')}.`);
    if (g.animations?.length) warnings.push('Animations are ignored.');
    let triangles = 0; const whole = empty(), corners = [null, null, null, null], used = new Set(), visit = (i, parent, corner) => {
        if (used.has(i) || !g.nodes?.[i]) return; used.add(i); const n = g.nodes[i], m = multiply(parent, local(n)); if (n.name === 'driver_eye') facts.inside = true; let own = corner >= 0 ? corner : cornerOf(n.name ?? '');
        if (own >= 0) corners[own] ??= empty();
        for (const p of g.meshes?.[n.mesh]?.primitives ?? []) { const a = g.accessors?.[p.attributes?.POSITION]; if (!a) continue; triangles += (p.indices === undefined ? a.count : g.accessors[p.indices]?.count ?? 0) / 3; if (!a.min || !a.max) continue; const q = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] ?? 1 : 1;
            for (let k = 0; k < 8; k++) { const [x, y, z] = [0, 1, 2].map(d => (k >> d & 1 ? a.max : a.min)[d] / q), at = [0, 1, 2].map(d => m[d] * x + m[4 + d] * y + m[8 + d] * z + m[12 + d]); grow(whole, at); if (own >= 0) grow(corners[own], at); } }
        for (const c of n.children ?? []) visit(c, m, own);
    }, unit = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; for (const i of g.scenes?.[g.scene ?? 0]?.nodes ?? []) visit(i, unit, -1);
    triangles = Math.round(triangles); if (!triangles) return stop('The model has no meshes in it.');
    const chunk = 20 + v.getUint32(12, true) + 8; for (const i of g.images ?? []) { const w = g.bufferViews?.[i.bufferView]; if (!w) continue; const at = chunk + (w.byteOffset ?? 0), size = at + w.byteLength <= b.length && imageSize(b.subarray(at, at + w.byteLength)); if (size && Math.max(size.width, size.height) > LIMITS.texture) errors.push(`A texture is ${size.width} × ${size.height}; the most is ${LIMITS.texture} pixels a side.`); }
    return { errors, warnings, facts, triangles, whole, corners, g };
}
// Something that stands beside the road of a stage: any size and shape, but light.
export function inspectPiece(b, name) {
    const m = openModel(b); if (!m.g) return { errors: m.errors.map(e => `${name}: ${e}`), warnings: [] }; const [few, most] = LIMITS.piece, [wide, high, long] = [0, 1, 2].map(i => m.whole[i + 3] - m.whole[i]), size = Math.max(wide, high, long), errors = [...m.errors], warnings = [...m.warnings];
    if (m.triangles > most) errors.push(`It has ${m.triangles.toLocaleString('en')} triangles; the most is ${most.toLocaleString('en')}. Use Blender's Decimate modifier.`); else if (m.triangles > few) warnings.push(`${m.triangles.toLocaleString('en')} triangles is a lot for something beside the road.`); if (size > 400 || size < .1) warnings.push(`It is ${size.toFixed(2)} m across. Models are in metres.`); if (m.whole[1] > .5 || -m.whole[1] > 1 + high * .4) warnings.push(`Its lowest point is ${m.whole[1].toFixed(1)} m from its own zero. It stands on the ground where y is 0; what is below that is buried.`); if ((m.g.materials ?? []).length > 12) warnings.push(`${m.g.materials.length} materials is a lot; each one costs drawing time.`);
    return { errors: errors.map(e => `${name}: ${e}`), warnings: warnings.map(e => `${name}: ${e}`) };
}
export function inspectModel(b, own = false) { // own: a private mod may be as heavy as its owner's computer can bear
    const { errors, warnings, facts, triangles, whole, corners, g } = openModel(b); if (!g) return { errors, warnings, facts };
    const [wide, high, long] = [0, 1, 2].map(i => whole[i + 3] - whole[i]); Object.assign(facts, { triangles, length: +long.toFixed(2), width: +wide.toFixed(2), height: +high.toFixed(2) });
    if (triangles > LIMITS.triangles[1]) (own ? warnings : errors).push(`The model has ${triangles.toLocaleString('en')} triangles; the most is ${LIMITS.triangles[1].toLocaleString('en')}. Use Blender's Decimate modifier.`); else if (triangles > LIMITS.triangles[0]) warnings.push(`${triangles.toLocaleString('en')} triangles is a lot. Under ${LIMITS.triangles[0].toLocaleString('en')} runs well everywhere.`);
    if (wide > long) errors.push(`The model is wider than it is long (${wide.toFixed(1)} by ${long.toFixed(1)} m). Its nose must point along +Z, which is −Y in Blender.`); else if (long < 2.5 || long > 7) errors.push(`The model is ${long.toFixed(2)} m long. Cars are 3 to 6 m: in Blender set the size in metres and apply the scale (Ctrl A).`);
    const found = corners.filter(c => c && c[3] >= c[0]); facts.wheels = found.length;
    if (!found.length) warnings.push('No wheels found by name, so the game\'s own wheels are used. Name yours wheel_fl, wheel_fr, wheel_rl and wheel_rr to use them.');
    else if (found.length < 4) errors.push(`Only ${found.length} of 4 wheels found. Name them wheel_fl, wheel_fr, wheel_rl and wheel_rr.`);
    else { const c = corners.map(k => [0, 1, 2].map(i => (k[i] + k[i + 3]) / 2)), base = (c[0][2] + c[1][2] - c[2][2] - c[3][2]) / 2, track = (c[0][0] + c[2][0] - c[1][0] - c[3][0]) / 2; facts.wheelbase = +base.toFixed(3); facts.track = +track.toFixed(3);
        if (base < 0) errors.push('The front wheels are behind the rear ones. The nose must point along +Z, which is −Y in Blender.'); else if (track < 0) errors.push('The left and right wheels are swapped. With the nose along +Z, left is +X.'); }
    const names = (g.materials ?? []).map(m => m.name ?? ''); facts.materials = names.length; if (names.length > 40) warnings.push(`${names.length} materials is a lot; each one costs drawing time.`); if (!names.some(n => /glass|window/i.test(n))) warnings.push('No material is called "glass", so the windscreen camera cannot look through the windows.');
    return { errors, warnings, facts };
}

// ---- Stages ----
const SECTIONS = ['stage', 'world', 'collider', 'heights', 'corridor', 'road', 'trees', 'route', 'buildings', 'outlines', 'barriers'];
export function inspectStage(b) {
    const errors = [], facts = {}, stop = message => ({ errors: [message], warnings: [], facts });
    if (b.length < 16 || new TextDecoder().decode(b.subarray(0, 8)) !== 'RWEBPK01') return stop('That is not a stage file. Make one with `rally-mod stage`.');
    let m; const size = new DataView(b.buffer, b.byteOffset).getUint32(8, true); try { if (12 + size > b.length) throw 0; m = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + size))); } catch { return stop('The stage file is damaged.'); }
    if (m.kind) return stop('Only daylight stages can be mods for now.');
    const room = b.length - 12 - size, s = m.sections ?? {}; for (const n of SECTIONS) if (!Array.isArray(s[n])) errors.push(`The stage file has no ${n} section.`);
    for (const [n, a] of Object.entries(s)) if (!Array.isArray(a) || !a.every(Number.isInteger) || a[0] < 0 || a[1] < 0 || a[0] + a[1] > room || a[0] % 4) errors.push(`The ${n.slice(0, 20)} section is out of bounds.`);
    if (!m.grid || !['nx', 'nz', 'minX', 'minZ', 'cell', 'base', 'step'].every(k => Number.isFinite(m.grid[k])) || !(m.grid.nx > 1 && m.grid.nz > 1 && m.grid.cell > 0) || !errors.length && m.grid.nx * m.grid.nz * 2 !== s.heights[1]) errors.push('The stage\'s ground grid does not fit its data.');
    if (!Array.isArray(m.start) || m.start.length !== 7 || !m.start.every(Number.isFinite)) errors.push('The stage has no start.');
    if (errors.length) return { errors, warnings: [], facts };
    const r = new Float32Array(b.slice(12 + size + s.route[0], 12 + size + s.route[0] + s.route[1]).buffer), n = r.length / 3; let along = 0, low = 1e9, high = -1e9; if (n < 20 || n % 1) return stop('The stage\'s route is too short.');
    for (let i = 0; i < n; i++) { if (![0, 1, 2].every(k => Number.isFinite(r[i * 3 + k]))) return stop('The stage\'s route has holes in it.'); if (i) along += Math.hypot(r[i * 3] - r[i * 3 - 3], r[i * 3 + 2] - r[i * 3 - 1]); low = Math.min(low, r[i * 3 + 1]); high = Math.max(high, r[i * 3 + 1]); }
    if (!Number.isInteger(m.startIndex) || m.startIndex < 0 || m.startIndex >= n - 10) errors.push('The stage starts outside its route.');
    Object.assign(facts, { km: +(along / 1000).toFixed(1), climb: Math.round(high - low), surface: m.sealed ? 'tarmac' : 'gravel', buildings: s.buildings[1] / 12, trees: s.trees[1] / 20 }); return { errors, warnings: along < 500 ? ['The stage is shorter than 500 m.'] : [], facts };
}

// ---- Pacenotes ----
// A WAV file of plain samples, or null.
export function readWav(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = at => String.fromCharCode(...b.subarray(at, at + 4)); if (b.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null; let about = null;
    for (let at = 12; at + 8 <= b.length;) { const name = tag(at), size = v.getUint32(at + 4, true), from = at + 8; if (name === 'fmt ' && size >= 16 && from + 16 <= b.length) about = { kind: v.getUint16(from, true), channels: v.getUint16(from + 2, true), rate: v.getUint32(from + 4, true), bits: v.getUint16(from + 14, true) };
        if (name === 'data') return about && (about.kind === 1 || about.kind === 0xfffe) && about.channels ? { ...about, pcm: new Int16Array(b.slice(from, from + (Math.min(size, b.length - from) & ~1)).buffer) } : null; at = from + size + (size & 1); }
    return null;
}
export function wavOf(pcm, rate) {
    const b = new Uint8Array(44 + pcm.length * 2), v = new DataView(b.buffer), tag = (at, t) => { for (let i = 0; i < 4; i++) b[at + i] = t.charCodeAt(i); }; tag(0, 'RIFF'); v.setUint32(4, b.length - 8, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, pcm.length * 2, true);
    b.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 44); return b;
}
// words: { "<call>": [[first sample, samples], …] }, one pair for each take of it.
export function inspectVoice(b, words) {
    const errors = [], warnings = [], facts = {}, w = readWav(b); if (!w || w.bits !== 16 || w.channels !== 1 || w.rate < 8000 || w.rate > 48000) return { errors: ['The voice must be one WAV file, 16 bits, mono, 8,000 to 48,000 samples a second. Make it with `rally-mod pacenotes`.'], warnings, facts };
    if (!words || typeof words !== 'object' || Array.isArray(words)) return { errors: ['The list of words cannot be read. Make it with `rally-mod pacenotes`.'], warnings, facts };
    const known = Object.keys(words).filter(k => Object.hasOwn(CALLS, k) || /^crash_[a-z]{1,20}$/.test(k)), strange = Object.keys(words).length - known.length; if (strange) warnings.push(`${strange} of the words are not calls the game knows, so it never reads them.`);
    for (const k of known) if (!Array.isArray(words[k]) || !words[k].length || !words[k].every(t => Array.isArray(t) && Number.isInteger(t[0]) && Number.isInteger(t[1]) && t[0] >= 0 && t[1] > 0 && t[0] + t[1] <= w.pcm.length)) errors.push(`"${k}" is not where the list says.`);
    const gone = Object.keys(CALLS).filter(k => !Object.hasOwn(words, k)), corners = gone.filter(k => CORNERS.includes(k)); if (corners.length) errors.push(`Every corner needs a recording. Missing: ${corners.join(', ')}.`); else if (gone.length) warnings.push(`Never said, for want of a recording: ${gone.join(', ')}.`);
    facts.calls = Object.keys(CALLS).length - gone.length; return { errors, warnings, facts };
}

// read(path): the file's bytes, or null when it is missing. deep: also unpack and look inside a stage.
export async function checkMod(manifest, read, { deep = true } = {}) {
    const { errors, warnings } = checkManifest(manifest), facts = {}; if (errors.length) return { errors, warnings, facts, bytes: 0 };
    const files = new Map(); let bytes = 0;
    for (const f of filesOf(manifest)) { let b = null; try { b = await read(f); } catch (e) { errors.push(`${f}: ${e.message}`); continue; } if (!b) { errors.push(`${f} is named in mod.json but is not there. Names are case sensitive.`); continue; } if (isPointer(b)) { errors.push(`${f} is stored with Git LFS, which the game cannot read. Store it normally; split files over 95 MB.`); continue; } if (b.length > LIMITS.file) errors.push(`${f} is ${(b.length / MB).toFixed(0)} MB. Git hosts stop at 100 MB: split it into parts.`); bytes += b.length; files.set(f, b); }
    if (bytes > LIMITS.mod) errors.push(`The mod is ${(bytes / MB).toFixed(0)} MB. The most is ${LIMITS.mod / MB} MB.`); if (errors.length) return { errors, warnings, facts, bytes };
    const s = manifest[manifest.type], add = r => { errors.push(...r.errors); warnings.push(...r.warnings); Object.assign(facts, r.facts); };
    const picture = (f, most) => { const b = files.get(f), size = imageSize(b); if (!size) errors.push(`${f} is not a PNG, JPEG or WebP picture.`); else if (Math.max(size.width, size.height) > 8192) errors.push(`${f} is ${size.width} × ${size.height}; the most is 8192 pixels a side.`); if (b.length > most) errors.push(`${f} is ${(b.length / MB).toFixed(1)} MB; the most is ${most / MB} MB.`); return size; };
    if (manifest.preview) picture(manifest.preview, LIMITS.preview);
    if (manifest.type === 'car') { const b = files.get(s.model); if (b.length > LIMITS.model) (manifest.private ? warnings : errors).push(`The model is ${(b.length / MB).toFixed(0)} MB; the most is ${LIMITS.model / MB} MB. Make its textures smaller.`); add(inspectModel(b, manifest.private)); if (s.setup) { let sheet = null; try { sheet = JSON.parse(new TextDecoder().decode(files.get(s.setup))); } catch { /* said below */ } if (files.get(s.setup).length > LIMITS.json || !sheet || typeof sheet !== 'object' || !sheet.front || !sheet.rear) errors.push(`${s.setup} is not a setup sheet. Start from one of the game's own.`); } }
    if (manifest.type === 'livery') { const size = picture(s.image, LIMITS.image); if (size && Math.max(size.width, size.height) > LIMITS.texture) errors.push(`The livery is ${size.width} × ${size.height}; the most is ${LIMITS.texture} pixels a side.`); }
    if (manifest.type === 'sponsors') for (const f of s.boards) { const size = picture(f, LIMITS.image); if (size && Math.abs(size.width / size.height / 3.6 - 1) > .25) warnings.push(`${f} is ${size.width} × ${size.height}. Boards are 3.6 times as wide as high (1296 × 360), so it will be fitted with bars.`); }
    if (manifest.type === 'stage') { if (s.aerial) picture(s.aerial, LIMITS.image); for (const f of array(s.models)) add(inspectPiece(files.get(f), f)); if (deep) try { add(inspectStage(await gunzip(join(array(s.pack).map(f => files.get(f)))))); } catch (e) { errors.push(`The stage file cannot be unpacked: ${e.message}`); } }
    if (manifest.type === 'pacenotes') { const b = files.get(s.voice), list = files.get(s.words); if (b.length > LIMITS.voice) errors.push(`The voice is ${(b.length / MB).toFixed(0)} MB; the most is ${LIMITS.voice / MB} MB.`); let words = null; try { if (list.length <= LIMITS.json) words = JSON.parse(new TextDecoder().decode(list)); } catch { /* said below */ } add(inspectVoice(b, words)); }
    return { errors, warnings, facts, bytes };
}
