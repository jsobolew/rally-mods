#!/usr/bin/env node
// Makes, checks and publishes RallySim mods. Needs Node 20 and nothing else. The lib and physics folders beside this file come from the game.
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve as full } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { CALLS, checkManifest, checkMod, filesOf, gunzip, join as joined, LICENCES, LIMITS, LOOKS, refusal, RIGHTS, SKIES, TYPES } from './lib/format.js';
import { addressOf, parseAddress, readFile as fetchFile, readManifest, resolve } from './lib/source.js';
import { linkOf, refreshRegister } from './lib/register.js';
import { manifestOf, scaffold, slug } from './lib/scaffold.js';
import { share, unshare, visibility } from './lib/share.js';
import { packVoice } from './lib/bank.js';

const HELP = `rally-mod new <car|livery|sponsors> "Name"      starts a mod from a working template
rally-mod roads <latitude,longitude>            finds the roads with the most bends near a place and writes each as a GPX file
rally-mod stage <route file> "Name"             makes a stage from a GPX, KML or GeoJSON route
rally-mod stage <folder>                        makes a finished stage again with today's stage maker, from its own road
rally-mod look <folder>                         photographs a stage in the game, for you to judge and for the menu (needs Chrome and Node 22)
rally-mod things                                lists everything scene.json can put beside the road
rally-mod model <shapes.json> [out.glb]         builds a stage's own model from described shapes, no Blender needed
rally-mod stage --invent <number> "Name"        makes a stage on an invented road; another number from 1 to 9999, another road
rally-mod pacenotes <recordings> "Name"          makes a co-driver from a folder of WAV recordings, one for each call
rally-mod pacenotes --words                     lists the calls: the name of the recording, and what is said in English
rally-mod check [folder or address]             says what is wrong, if anything
rally-mod publish [folder]                      checks it and puts it in the game for everybody; again with a higher version to update it
rally-mod hide <id>                             takes your own mod off the list: only people with its link can play it
rally-mod show <id>                             puts it on the list again, for everybody
rally-mod remove <id>                           takes your own mod off and deletes its files
rally-mod list                                  the mods in the game now, and who can see yours

For publish:
  --not-public              uploads it without putting it on the list: only people with its link can play it

For publish, hide, show and remove:
  --key <key>               the mod's key, when it was published from another computer or from the game

For new, stage and pacenotes:
  --out <folder>            where to put it (default: the name)
  --author, --description, --version
  --licence <licence>       ${LICENCES.join(', ')}
  --rights <why>            ${Object.keys(RIGHTS).join(', ')}
  --source <text>           where something in it came from; repeat it for each

For roads:
  --km <1 to 15>            about how long a road is to be (default 5)   --near <1 to 20>   how far to look, in km (default 6)
  --surface gravel|tarmac   only these (default: both)

For stage:
  --km <0.5 to 15>          how long an invented road is (default 4.5)
  --surface gravel|tarmac   --width <metres, 3 to 9>   --woods <percent, 0 to 100>
  --sky ${Object.keys(SKIES).join('|')}
  --look ${Object.keys(LOOKS).join('|')}      what grows beside the road (default: as the
                            climate and the land there are; northern means green fields and woods)
  --scene <file>            what you place by hand (default: scene.json in the stage's folder)
  --plain                   fetch nothing about the real place: hills, woods and side roads are made up
  --without-map             go on when no map server answers: no houses, side roads or fields

For look:
  --at <km,km,…>            where (default: eight places spread over the stage)
  --views road,left,right,over      which way to look (default: road)
  --game <address>          another copy of the game than the live one`;
const text = { type: 'string' }, { values: o, positionals: [command, ...args] } = (() => { try { return parseArgs({ allowPositionals: true, options: { out: text, author: text, description: text, version: text, licence: text, rights: text, source: { ...text, multiple: true }, surface: text, width: text, woods: text, sky: text, look: text, plain: { type: 'boolean' }, 'without-map': { type: 'boolean' }, near: text, scene: text, at: text, views: text, game: text, 'not-public': { type: 'boolean' }, words: { type: 'boolean' }, invent: text, km: text, key: text, help: { type: 'boolean', short: 'h' } } }); } catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2); } })();
const say = (mark, list) => list.forEach(t => console.log(`  ${mark} ${t}`)), folder = async path => { try { return (await stat(path)).isDirectory(); } catch { return false; } }, here = path => relative(process.cwd(), path) || '.';
const manifestIn = async top => { const b = await readFile(join(top, 'mod.json'), 'utf8').catch(() => null); if (b === null) return null; try { return JSON.parse(b.replace(/^\ufeff/, '')); } catch (e) { throw new Error(`mod.json is not valid JSON: ${e.message}`); } };
const describe = (m, r) => { console.log(`${m.name ?? 'This mod'}, ${TYPES[m.type]?.toLowerCase() ?? 'unknown kind'}, ${filesOf(m).length} files, ${(r.bytes / 1048576).toFixed(1)} MB`); if (Object.keys(r.facts).length) console.log(`  ${Object.entries(r.facts).map(([k, v]) => `${k} ${v}`).join(', ')}`); say('✗', r.errors); say('!', r.warnings); if (r.errors.length) { console.log(`\n${r.errors.length} to fix.`); process.exitCode = 1; } return !r.errors.length; };

async function opened(where) {
    if (await folder(where)) {
        const top = full(where), m = await manifestIn(top); if (!m) throw new Error(`There is no mod.json in ${top}.`);
        return { m, read: async f => { const p = full(top, f); if (relative(top, p).startsWith('..')) return null; const s = await stat(p).catch(() => null); if (!s?.isFile()) return null; if (s.size > 2 * LIMITS.file) throw new Error('is far too big.'); return new Uint8Array(await readFile(p)); } };
    }
    const s = await resolve(parseAddress(where)); console.log(`${addressOf(s)} at ${s.commit.slice(0, 10) || 'its web address'}`); return { m: await readManifest(s), read: f => fetchFile(s, f, LIMITS.file) };
}
async function check(where = '.') { const { m, read } = await opened(where), r = await checkMod(m, read); if (r.bytes > LIMITS.shared) r.errors.push(`The mod is ${Math.ceil(r.bytes / 1048576)} MB. The most is ${LIMITS.shared / 1048576} MB.`); if (describe(m, r)) console.log(refusal(m) ? `\nReady to drive. ${refusal(m)}` : '\nReady to share.'); }
const about = was => ({ author: o.author ?? was?.author ?? 'Your name', description: o.description ?? was?.description, licence: o.licence ?? was?.licence ?? 'CC-BY-4.0', rights: o.rights ?? was?.rights ?? 'own', version: o.version ?? was?.version });
// Writes the texts around a mod. What somebody has changed by hand stays as it is.
async function write(top, m, fresh) { for (const [path, body] of Object.entries(scaffold(m))) { const to = join(top, path); if (!fresh && path !== 'mod.json' && await stat(to).catch(() => null)) continue; await mkdir(dirname(to), { recursive: true }); await writeFile(to, body); } }
async function start(type, name) {
    if (type === 'pacenotes') throw new Error('Pacenotes are made from recordings: rally-mod pacenotes <folder> "Name"'); if (type === 'stage') throw new Error('Stages are made from a route: rally-mod stage route.gpx "Name"'); if (!Object.hasOwn(TYPES, type ?? '') || !name) throw new Error('Say what to start, for example: rally-mod new car "Morav Kestrel"');
    const top = full(o.out ?? slug(name)); if (await manifestIn(top)) throw new Error(`${basename(top)} already has a mod in it.`); const own = { car: { model: 'car.glb', base: 'rally2' }, livery: { for: 'skarvane', image: 'livery.jpg' }, sponsors: { boards: ['board-1.png', 'board-2.png'] } }[type];
    const from = { car: 'The rally-mod starter car', livery: 'Painted over the Morav Skarvane\'s sheet', sponsors: 'The rally-mod example boards' }[type];
    const m = manifestOf({ name, type, ...about(), sources: o.source ?? [from], [type]: own }), wrong = checkManifest(m).errors; if (wrong.length) throw new Error(wrong.join('\n'));
    await mkdir(top, { recursive: true }); await cp(new URL(`../templates/${type}`, import.meta.url), top, { recursive: true, force: false }); await write(top, m, false); console.log(`${top}\nIt works as it is. Now replace ${filesOf({ type, [type]: own }).join(' and ')} and say in mod.json where the new files came from.\n`); await check(top);
}

async function pacenotes(from, name) {
    if (o.words) { for (const [call, said] of Object.entries(CALLS)) console.log(`${call}\t${said}`); return; } if (!from || !name) throw new Error('Say where the recordings are and what the co-driver is called: rally-mod pacenotes recordings "Calm Anna"');
    const top = full(o.out ?? slug(name)), old = await manifestIn(top); if (old && old.type !== 'pacenotes') throw new Error(`${basename(top)} holds a ${old.type}, not pacenotes.`); if (!o.source && !old) throw new Error('Say whose voice it is or what made it, for example: --source "Read by Name" or --source "Spoken by <program and voice>, <licence>"');
    const m = manifestOf({ name, id: old?.id, type: 'pacenotes', ...about(old), sources: o.source ?? old.sources, preview: old?.preview, pacenotes: { voice: 'voice.wav', words: 'words.json' } }), wrong = checkManifest(m).errors; if (wrong.length) throw new Error(wrong.join('\n'));
    const { voice, words } = await packVoice(await readdir(from), async f => new Uint8Array(await readFile(join(from, f)))); await mkdir(top, { recursive: true }); await writeFile(join(top, 'voice.wav'), voice); await writeFile(join(top, 'words.json'), `${JSON.stringify(words)}\n`); await write(top, m, false); console.log(`${top}\n`); await check(top);
}

function invented(seed, km) { const points = []; let a = seed, x = 0, z = 0; for (let i = 0; i < Math.round(km * 1000 / 24) + 1; i++) { a += Math.sin(i * .37 + seed) * .26 + Math.sin(i * .113 + seed * 2) * .1; a += (seed - a) * .02; x += Math.sin(a) * 24; z += Math.cos(a) * 24; points.push({ lat: 54 + z / 110540, lon: 22 + x / 65430 }); } return points; }
const number = (key, fallback, low, high) => { if (o[key] === undefined) return fallback; const v = Number(o[key]); if (!Number.isFinite(v) || v < low || v > high) throw new Error(`--${key} must be a number from ${low} to ${high}.`); return v; }, oneOf = (key, list, fallback) => { const v = o[key] ?? fallback; if (!list.includes(v)) throw new Error(`--${key} must be ${list.join(', ')}.`); return v; };
// The road a stage was made from: kept in its folder, or read back out of the stage file.
async function roadOf(top, m, openPack) {
    const kept = await readFile(join(top, 'route.txt'), 'utf8').catch(() => null); if (kept) return kept; const parts = await Promise.all([m.stage.pack].flat().map(async f => new Uint8Array(await readFile(join(top, f))))), b = await gunzip(joined(parts)), pack = openPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), r = pack.section('route', Float32Array), { lat0, lon0 } = pack.meta; if (!Number.isFinite(lat0)) throw new Error('This stage does not say where it is. Make it again from its route file.');
    return Array.from({ length: r.length / 3 }, (_, i) => `${(lat0 + r[i * 3 + 2] / 110540).toFixed(7)}, ${(lon0 - r[i * 3] / (111320 * Math.cos(lat0 * Math.PI / 180))).toFixed(7)}`).join('\n');
}
async function stage(...given) {
    const invent = o.invent !== undefined, again = !invent && given[0] && await folder(given[0]) ? full(given[0]) : null, before = again && await manifestIn(again); if (again && before?.type !== 'stage') throw new Error(`There is no stage in ${again}.`); const [route, name] = invent ? [null, given[0]] : again ? [null, given[1] ?? before.name] : given; if (!name || !invent && !route && !again) throw new Error('Say which route and what it is called: rally-mod stage route.gpx "Forest Loop"');
    const top = full(o.out ?? again ?? slug(name)), old = await manifestIn(top) ?? before; if (old && old.type !== 'stage') throw new Error(`${basename(top)} holds a ${old.type}, not a stage.`);
    const [{ readRoute }, { country }, { makeStage, tryStage, boundsOf }, { routePicture }, { openPack, Physics }, { sights }, { byroads }, { default: create }] = await Promise.all(['route', 'country', 'stage_maker', 'png', 'physics', 'places', 'roads'].map(f => import(`./lib/${f}.js`)).concat(import('./physics/rally.js')));
    // What it was made with the last time is what it is made with again, unless told otherwise.
    const last = await readFile(join(top, 'route.txt'), 'utf8').then(t => Object.fromEntries([...(t.match(/^#(.*)/)?.[1] ?? '').matchAll(/(\w+)=(\S+)/g)].map(m => [m[1], m[2]]))).catch(() => ({})), was = again && !last.surface ? await opened(again).then(({ m, read }) => checkMod(m, read)).then(r => r.facts.surface) : last.surface; for (const [k, v] of Object.entries({ ...last, surface: was })) if (v !== undefined && o[k] === undefined && ['surface', 'width', 'woods'].includes(k)) o[k] = v;
    const seed = number('invent', +(last.seed ?? 1), 1, 9999), surface = oneOf('surface', ['gravel', 'tarmac'], 'gravel'), sky = oneOf('sky', Object.keys(SKIES), old?.stage?.sky ?? (surface === 'tarmac' ? 'col_de_turini_full' : 'baranowo')), width = number('width', surface === 'tarmac' ? 6 : 5.5, 3, 9), woods = number('woods', 55, 0, 100);
    const road = again ? await roadOf(again, before, openPack) : route ? await readFile(route, 'utf8') : null, points = invent ? invented(seed, number('km', 4.5, .5, 15)) : readRoute(road, again ? 'route.txt' : basename(route)), { lat, lon } = points[points.length >> 1], plain = invent || o.plain || !again && last.plain === 'yes';
    // The look somebody chose stays; one that the maker chose is chosen anew.
    const chosen = o.look ?? last.look; if (chosen !== undefined && chosen !== 'northern' && !Object.hasOwn(LOOKS, chosen)) throw new Error(`--look must be northern, ${Object.keys(LOOKS).join(', ')}.`); let look = chosen === 'northern' ? undefined : chosen;
    const written = o.scene ? full(o.scene) : join(top, 'scene.json'), hand = await readFile(written, 'utf8').catch(() => null); if (o.scene && hand === null) throw new Error(`There is no ${written}.`); let scene; if (hand !== null) try { scene = JSON.parse(hand); } catch (e) { throw new Error(`${basename(written)} is not valid JSON: ${e.message}`); } for (const { file } of scene?.models ?? []) if (typeof file === 'string' && !await stat(join(top, file)).catch(() => null)) throw new Error(`scene.json names ${file}, which is not in ${top}.`);
    // Lines the stage maker wrote itself give way to those of what it uses this time.
    const own = s => /^(Climate: |Heights: |Land cover: |Tree heights: |Aerial photograph: |Satellite picture: )/.test(s) || s.startsWith('© OpenStreetMap contributors'), m = manifestOf({ name, id: old?.id, type: 'stage', ...about(old), sources: [...new Set(o.source ?? old?.sources?.filter(s => !own(s)) ?? [invent ? 'Road invented by the rally-mod stage maker' : `Route from ${basename(route)}`])], preview: old?.preview ?? 'preview.png', stage: { ...old?.stage, pack: ['stage.pack.gz'], sky, look } }), wrong = checkManifest({ ...m, sources: m.sources.length ? m.sources : ['Route'] }).errors; if (wrong.length) throw new Error(wrong.join('\n')); if (!m.sources.length) m.sources = ['Route from its maker'];
    const module = await create({ wasmBinary: await readFile(new URL('./physics/rally.wasm', import.meta.url)) }), soft = []; let real = {};
    if (!plain) { console.log('Asking the map services about the country along the road'); real = await country(points, console.log); if (!real.map && !o['without-map']) throw new Error('No map server answered, and without the map there are no houses, side roads or fields. They are often busy for a few minutes: run it again. What has arrived is kept. To go on without the map: --without-map');
        if (chosen === undefined) look = real.look; console.log(`  ${real.climate ? `Climate ${real.climate}, so t` : 'T'}he look is ${look ? `${look}: ${LOOKS[look].toLowerCase()}` : 'northern: green fields and woods'}`); if (look) m.stage.look = look; else delete m.stage.look; if (real.missing.length) soft.push(`Made without: ${real.missing.join('; ')}. Run it again later to get ${real.missing.length > 1 ? 'them' : 'it'}.`); }
    const made = await makeStage({ ...real, ...(plain && { byroads: byroads(points, seed) }), points, name, id: `mod-${m.id}`, surface, width, look, scene, forest: woods / 100, seed, module, progress: t => { if (!t.endsWith('%')) console.log(t); } }); console.log('Driving the first 20 seconds'); const drive = tryStage(Physics, module, openPack(made.bytes.buffer)); if (!drive.ok) throw new Error(`${drive.why} Try a road with gentler corners, or a wider one.`);
    // GitHub's web page takes files up to 25 MB.
    const packed = gzipSync(made.bytes), SPLIT = 20 << 20, parts = packed.length <= SPLIT ? [['stage.pack.gz', packed]] : Array.from({ length: Math.ceil(packed.length / SPLIT) }, (_, i) => [`stage.part${String(i + 1).padStart(2, '0')}`, packed.subarray(i * SPLIT, (i + 1) * SPLIT)]);
    m.stage.pack = parts.map(p => p[0]); if (made.models.length) m.stage.models = made.models; else delete m.stage.models; m.sources = [...new Set([...m.sources, ...real.credits ?? []])]; if (real.credits?.length && m.rights === 'own') m.rights = 'licensed'; await mkdir(top, { recursive: true });
    for (const f of [old?.stage?.pack ?? []].flat()) if (/^stage\.(pack\.gz|part\d+)$/.test(f)) await rm(join(top, f), { force: true }); for (const [f, b] of parts) await writeFile(join(top, f), b);
    if (real.photo && (!m.stage.aerial || m.stage.aerial === 'aerial.jpg')) { m.stage.aerial = 'aerial.jpg'; await writeFile(join(top, 'aerial.jpg'), real.photo.jpeg); } else if (m.stage.aerial === 'aerial.jpg') { delete m.stage.aerial; await rm(join(top, 'aerial.jpg'), { force: true }); }
    if (!invent) await writeFile(join(top, 'route.txt'), `# surface=${surface} width=${width} woods=${woods} seed=${seed} plain=${plain ? 'yes' : 'no'}${chosen === undefined ? '' : ` look=${chosen}`}\n${points.map(p => `${p.lat.toFixed(7)}, ${p.lon.toFixed(7)}`).join('\n')}\n`);
    if (m.preview === 'preview.png' && !(old && await stat(join(top, 'preview.png')).catch(() => null))) await writeFile(join(top, 'preview.png'), routePicture(made.line)); else if (top !== again && again && m.preview) await cp(join(again, m.preview), join(top, m.preview)).catch(() => { m.preview = undefined; }); await write(top, m, false);
    const f = made.facts, list = Object.entries(made.tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`); console.log(`\n${top}\n${f.km} km of ${surface}, ${f.climb} m from lowest to highest. The test drive went ${Math.round(drive.metres)} m, ${drive.off} m off the middle at most.\n${Object.entries(f).filter(([k, n]) => n && !['km', 'climb', 'things'].includes(k)).map(([k, n]) => `${k} ${n}`).join(', ')}${list.length ? `\nBeside the road: ${list.join(', ')}` : ''}`);
    if (made.bare.length) soft.push(`Hardly anything stands within 48 m of the road from km ${made.bare.map(([a, b]) => `${a.toFixed(1)} to ${b.toFixed(1)}`).slice(0, 12).join(', ')}. Look at those places first, and use scene.json.`);
    const known = real.map ? sights(points, real.map) : []; if (known.length) console.log(`\nWhat the place is known by, for models of your own:\n${known.map(s => `  km ${s.km.toFixed(2)}, ${s.metres} m to the ${s.side}: ${s.name} (${s.what}${s.wiki ? `, ${s.wiki}` : ''})`).join('\n')}\n`); say('!', [...made.warnings, ...soft]); console.log(''); await check(top);
}

async function roads(where = '') {
    const m = where.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/); if (!m || Math.abs(m[1]) > 85 || Math.abs(m[2]) > 180) throw new Error('Say where to look, as latitude,longitude: rally-mod roads 48.87,16.65'); const surface = o.surface === undefined ? null : oneOf('surface', ['gravel', 'tarmac']);
    const { findRoads, asGpx } = await import('./lib/roads.js'), list = await findRoads(+m[1], +m[2], { km: number('km', 5, 1, 15), reach: number('near', 6, 1, 20), surface }), top = full(o.out ?? 'roads'); if (!list.length) throw new Error('No road of that length found there. Try --near 12, a shorter --km, or the other --surface.'); await mkdir(top, { recursive: true });
    for (const [i, r] of list.entries()) { const f = join(top, `road-${i + 1}.gpx`), title = r.names[0] ?? r.places[0] ?? `Road ${i + 1}`; await writeFile(f, asGpx(r.line, title)); console.log(`${here(f)}: ${title}, ${r.km} km, ${r.surface}${r.sure ? '' : ' (the map does not say: check it)'}, ${r.width} m wide, turns ${r.bends}° in a km${r.places.length ? `, by ${r.places.join(', ')}` : ''}\n  rally-mod stage ${here(f)} "${title.replace(/["$`\\]/g, '')}" --surface ${r.surface} --width ${Math.min(9, Math.max(3, r.width))}`); } console.log('\n© OpenStreetMap contributors, ODbL 1.0');
}

// A stage's picture in the menu is a photograph from the game, in thumbnail.jpg, unless its author chose one. This says whether one is to be taken.
const CARD = 'thumbnail.jpg';
async function bare(top, m) {
    if (m?.type !== 'stage') return false; const b = m.preview && await readFile(join(top, m.preview)).catch(() => null); if (!b) return !m.preview || m.preview === CARD || m.preview === 'preview.png';
    return m.preview === CARD || (await import('./lib/png.js')).isDrawing(b);
}
async function hang(top, m, jpeg) { const drawn = m.preview === 'preview.png'; await writeFile(join(top, CARD), jpeg); m.preview = CARD; await write(top, m, false); if (drawn) await rm(join(top, 'preview.png'), { force: true }); console.log(`\nIts picture in the menu: ${join(top, CARD)}`); }
const filesIn = async (top, m) => { const files = new Map([['mod.json', new TextEncoder().encode(JSON.stringify({ ...m, preview: undefined }))]]); for (const f of filesOf({ ...m, preview: undefined })) files.set(f, new Uint8Array(await readFile(join(top, f)))); return files; };
const gameAt = () => o.game && { game: o.game.replace(/\/$/, '') };
async function look(where = '.') {
    const { lookAt } = await import('./lib/look.js'), top = full(where), m = await manifestIn(top); if (m?.type !== 'stage') throw new Error(`There is no stage in ${top}.`); const files = await filesIn(top, m);
    const at = o.at?.split(',').map(v => Math.round(Number(v) * 1000)), views = (o.views ?? 'road').split(','); if (at?.some(v => !Number.isFinite(v) || v < 0)) throw new Error('--at takes kilometres, such as 0.4,1.2,3'); if (views.some(v => !['road', 'left', 'right', 'over'].includes(v))) throw new Error('--views takes road, left, right and over.');
    const r = await lookAt(files, { ...gameAt(), at: at ?? 8, views, card: await bare(top, m), progress: t => console.log(t) }), to = join(top, 'pictures'); await mkdir(to, { recursive: true }); for (const f of await readdir(to)) if (/^km-[\d.]+-\w+\.jpg$/.test(f)) await rm(join(to, f)); console.log(''); for (const s of r.shots) { const f = join(to, `km-${(s.at / 1000).toFixed(2)}-${s.view}.jpg`); await writeFile(f, s.jpeg); console.log(f); }
    console.log(`\nOpen every one of them and judge it as a player would. The heaviest, ${(h => `km ${(h.at / 1000).toFixed(2)} ${h.view}, took ${h.calls} draws and ${(h.triangles / 1e6).toFixed(1)} million triangles`)(r.shots.reduce((a, b) => b.triangles + b.calls * 5000 > a.triangles + a.calls * 5000 ? b : a))}${r.triangles > 9e6 || r.calls > 1100 ? ', which is too much for many computers: take something away' : ''}.`); say('!', r.said.slice(0, 5)); if (r.card) { await hang(top, m, r.card); console.log('If one of the others shows the stage better, copy it to preview.jpg and set "preview": "preview.jpg" in mod.json.'); }
}
async function model(from, to) {
    if (!from) throw new Error('Name the .json file with the shapes.'); const { buildModel } = await import('./lib/shapes.js'), { inspectPiece } = await import('./lib/format.js'), { readFileSync } = await import('node:fs'), file = full(from), out = to ? full(to) : file.replace(/\.json$/i, '') + '.glb'; let raw; try { raw = JSON.parse(await readFile(file, 'utf8')); } catch (e) { throw new Error(`${basename(file)}: ${e.message}`); }
    const { glb, triangles } = buildModel(raw, name => { if (typeof name !== 'string' || !/^[\w. /-]+\.(png|jpe?g)$/i.test(name) || name.includes('..') || name.startsWith('/')) throw new Error(`"texture" must name a PNG or JPEG beside ${basename(file)}.`); return readFileSync(join(dirname(file), name)); }), seen = inspectPiece(glb, basename(out)); if (seen.errors.length) throw new Error(seen.errors.join('\n')); await writeFile(out, glb); say('!', seen.warnings); console.log(`${out}\n${triangles.toLocaleString('en')} triangles, ${(glb.length / 1024).toFixed(0)} KB. Put it in scene.json under "models".`);
}
async function things() { const { THINGS } = await import('./lib/props.js'); for (const [group, list] of Object.entries(THINGS)) console.log(`\n${group}\n${group === 'Parked cars' ? '  car_parked_<hatch|sedan|city|estate|suv|van>_<white|silver|graphite|black|blue|red>, covered_car' : Object.entries(list).map(([n, t]) => `  ${n}${t ? `: ${t}` : ''}`).join('\n')}`); }

// The key of every mod published from this computer: only it can change a mod or take it off.
const KEYS = join(homedir(), '.rally-mods', 'keys.json'), keys = async () => { const t = await readFile(KEYS, 'utf8').catch(() => null); if (t === null) return {}; try { return JSON.parse(t); } catch { throw new Error(`${KEYS} is damaged. It holds the keys of your published mods, so repair it rather than delete it.`); } };
const keep = async (id, key) => { const all = await keys(); if (all[id] === key) return; await mkdir(dirname(KEYS), { recursive: true, mode: 0o700 }); await writeFile(KEYS, `${JSON.stringify({ ...all, [id]: key }, null, 2)}\n`, { mode: 0o600 }); };
// Before a stage goes out: without a photograph, or with one from before the stage was last built. No browser is no reason not to publish.
async function photograph(where) {
    const top = full(where); if (!await folder(top)) return; const m = await manifestIn(top); if (!await bare(top, m)) return; const age = f => stat(join(top, f)).then(s => s.mtimeMs, () => 0); if (m.preview === CARD && await age(CARD) >= await age([m.stage?.pack].flat()[0] ?? 'mod.json')) return;
    try { const files = await filesIn(top, m); if (checkManifest({ ...m, preview: undefined }).errors.length) return; console.log('Photographing it for the menu'); await hang(top, m, await (await import('./lib/look.js')).thumbnail(files, gameAt())); } catch (e) { console.log(`  ! It has no photograph for the menu: ${e.message.split('\n')[0]}`); }
}
async function publish(where = '.') {
    await photograph(where); const { m, read } = await opened(where), known = await keys(); if (!describe(m, await checkMod(m, read))) return; let last = '';
    const got = await share({ manifest: m, read, key: o.key ?? known[m.id], open: o['not-public'] ? false : undefined, keep, progress: t => { if (t !== last) console.log(last = t); } });
    const { entry } = got; console.log(`\n${got.public ? 'Published' : 'Uploaded'}: ${entry.name} ${entry.version}, id ${entry.id}.\n${seen(entry.id, got)}\nIts key is in ${KEYS}. Keep that file: nobody can change this mod or take it off without it.`);
}
const seen = (id, state) => state.public ? `PUBLIC: everybody sees it in the game's menu. Its link: ${linkOf(id)}` : `NOT PUBLIC: only people with this link can play it: ${linkOf(id, state)}\nrally-mod show ${id} makes it public.`;
async function turn(id, open) { if (!id) throw new Error(`Say which: rally-mod ${open ? 'show' : 'hide'} <id>`); const key = o.key ?? (await keys())[id]; if (!key) throw new Error(`There is no key for "${id}" in ${KEYS}. Only whoever published it can change who sees it.`); const state = await visibility(id, key, open); console.log(seen(id, state)); if (!open) console.log('Copies people already have keep working.'); }
async function remove(id) { if (!id) throw new Error('Say which: rally-mod remove <id>'); const key = o.key ?? (await keys())[id]; if (!key) throw new Error(`There is no key for "${id}" in ${KEYS}. Only whoever published it can take it off.`); await unshare(id, key); console.log(`${id} is off the list and its files are deleted. The id stays yours.`); }
async function showList() { const { mods } = await refreshRegister(), mine = await keys(); for (const m of mods) console.log(`${m.id}  ${m.version}  ${TYPES[m.type]}  ${m.name}, by ${m.author}${mine[m.id] ? '  (yours, public)' : ''}`); if (!mods.length) console.log('There are no mods yet.');
    for (const id of Object.keys(mine).filter(id => !mods.some(m => m.id === id))) { const s = await visibility(id, mine[id]).catch(() => null); if (s && !s.public) console.log(`${id}  ${s.entry.version}  ${TYPES[s.entry.type]}  ${s.entry.name}  (yours, NOT PUBLIC)  ${linkOf(id, s)}`); } }
try { if (o.help || !command) console.log(HELP); else if (command === 'check') await check(args[0]); else if (command === 'new') await start(...args); else if (command === 'stage') await stage(...args); else if (command === 'look') await look(args[0]); else if (command === 'roads') await roads(args[0]); else if (command === 'things') await things(); else if (command === 'model') await model(...args); else if (command === 'pacenotes') await pacenotes(...args); else if (command === 'publish') await publish(args[0]); else if (command === 'hide' || command === 'show') await turn(args[0], command === 'show'); else if (command === 'remove') await remove(args[0]); else if (command === 'list') await showList(); else { console.error(HELP); process.exitCode = 2; } } catch (e) { console.error(e.report?.errors?.length > 1 ? e.report.errors.join('\n') : e.message); process.exitCode = 1; }
