#!/usr/bin/env node
// Makes, checks and registers RallySim mods. Needs Node 20 and nothing else. The lib and physics folders beside this file come from the game.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve as full } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { checkManifest, checkMod, filesOf, LICENCES, LIMITS, RIGHTS, SKIES, TYPES } from './lib/format.js';
import { addressOf, parseAddress, readFile as fetchFile, readManifest, resolve, sameHome } from './lib/source.js';
import { addUrl, lineOf, refreshRegister, REPO } from './lib/register.js';
import { manifestOf, scaffold, slug } from './lib/scaffold.js';
import { examine } from './lib/submit.js';

const HELP = `rally-mod new <car|livery|sponsors> "Name"      starts a mod from a working template
rally-mod stage <route file> "Name"             makes a stage from a GPX, KML or GeoJSON route
rally-mod stage --invent <number> "Name"        makes a stage on an invented road; another number, another road
rally-mod check [folder or address]             says what is wrong, if anything
rally-mod register [folder or address]          checks the published repository and adds it to the register with the GitHub CLI (gh)
rally-mod register [folder or address] --link   only prints the link that adds it

For new and stage:
  --out <folder>            where to put it (default: the name)
  --author, --description, --version
  --licence <licence>       ${LICENCES.join(', ')}
  --rights <why>            ${Object.keys(RIGHTS).join(', ')}
  --source <text>           where something in it came from; repeat it for each

For stage:
  --surface gravel|tarmac   --width <metres, 3 to 9>   --woods <percent, 0 to 100>
  --sky ${Object.keys(SKIES).join('|')}
  --plain                   do not fetch the real hills, houses, woods and lakes`;
const text = { type: 'string' }, { values: o, positionals: [command, ...args] } = (() => { try { return parseArgs({ allowPositionals: true, options: { out: text, author: text, description: text, version: text, licence: text, rights: text, source: { ...text, multiple: true }, surface: text, width: text, woods: text, sky: text, plain: { type: 'boolean' }, invent: text, link: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }); } catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2); } })();
const say = (mark, list) => list.forEach(t => console.log(`  ${mark} ${t}`)), folder = async path => { try { return (await stat(path)).isDirectory(); } catch { return false; } }, here = path => relative(process.cwd(), path) || '.';
const manifestIn = async top => { const b = await readFile(join(top, 'mod.json'), 'utf8').catch(() => null); if (b === null) return null; try { return JSON.parse(b.replace(/^\ufeff/, '')); } catch (e) { throw new Error(`mod.json is not valid JSON: ${e.message}`); } };
const describe = (m, r) => { console.log(`${m.name ?? 'This mod'}, ${TYPES[m.type]?.toLowerCase() ?? 'unknown kind'}, ${filesOf(m).length} files, ${(r.bytes / 1048576).toFixed(1)} MB`); if (Object.keys(r.facts).length) console.log(`  ${Object.entries(r.facts).map(([k, v]) => `${k} ${v}`).join(', ')}`); say('✗', r.errors); say('!', r.warnings); if (r.errors.length) { console.log(`\n${r.errors.length} to fix.`); process.exitCode = 1; } return !r.errors.length; };

async function check(where = '.') {
    let m, read;
    if (await folder(where)) {
        const top = full(where); m = await manifestIn(top); if (!m) throw new Error(`There is no mod.json in ${top}.`);
        read = async f => { const p = full(top, f); if (relative(top, p).startsWith('..')) return null; const s = await stat(p).catch(() => null); if (!s?.isFile()) return null; if (s.size > 2 * LIMITS.file) throw new Error('is far too big.'); return new Uint8Array(await readFile(p)); };
    } else { const s = await resolve(parseAddress(where)); console.log(`${addressOf(s)} at ${s.commit.slice(0, 10) || 'its web address'}`); m = await readManifest(s); read = f => fetchFile(s, f, LIMITS.file); }
    if (describe(m, await checkMod(m, read))) console.log('\nReady to share.');
}
const about = was => ({ author: o.author ?? was?.author ?? 'Your name', description: o.description ?? was?.description, licence: o.licence ?? was?.licence ?? 'CC-BY-4.0', rights: o.rights ?? was?.rights ?? 'own', version: o.version ?? was?.version });
// Writes the texts around a mod. What somebody has changed by hand stays as it is.
async function write(top, m, fresh) { for (const [path, body] of Object.entries(scaffold(m))) { const to = join(top, path); if (!fresh && path !== 'mod.json' && await stat(to).catch(() => null)) continue; await mkdir(dirname(to), { recursive: true }); await writeFile(to, body); } }
async function start(type, name) {
    if (type === 'stage') throw new Error('Stages are made from a route: rally-mod stage route.gpx "Name"'); if (!Object.hasOwn(TYPES, type ?? '') || !name) throw new Error('Say what to start, for example: rally-mod new car "Morav Kestrel"');
    const top = full(o.out ?? slug(name)); if (await manifestIn(top)) throw new Error(`${basename(top)} already has a mod in it.`); const own = { car: { model: 'car.glb', base: 'fabia' }, livery: { for: 'skarvane', image: 'livery.jpg' }, sponsors: { boards: ['board-1.png', 'board-2.png'] } }[type];
    const from = { car: 'The rally-mod starter car', livery: 'Painted over the Morav Skarvane\'s sheet', sponsors: 'The rally-mod example boards' }[type];
    const m = manifestOf({ name, type, ...about(), sources: o.source ?? [from], [type]: own }), wrong = checkManifest(m).errors; if (wrong.length) throw new Error(wrong.join('\n'));
    await mkdir(top, { recursive: true }); await cp(new URL(`../templates/${type}`, import.meta.url), top, { recursive: true, force: false }); await write(top, m, false); console.log(`${top}\nIt works as it is. Now replace ${filesOf({ type, [type]: own }).join(' and ')} and say in mod.json where the new files came from.\n`); await check(top);
}

function invented(seed) { const points = []; let a = seed, x = 0, z = 0; for (let i = 0; i < 190; i++) { a += Math.sin(i * .37 + seed) * .26 + Math.sin(i * .113 + seed * 2) * .1; a += (seed - a) * .02; x += Math.sin(a) * 24; z += Math.cos(a) * 24; points.push({ lat: 54 + z / 110540, lon: 22 + x / 65430 }); } return points; }
const number = (key, fallback, low, high) => { if (o[key] === undefined) return fallback; const v = Number(o[key]); if (!Number.isFinite(v) || v < low || v > high) throw new Error(`--${key} must be a number from ${low} to ${high}.`); return v; }, oneOf = (key, list, fallback) => { const v = o[key] ?? fallback; if (!list.includes(v)) throw new Error(`--${key} must be ${list.join(', ')}.`); return v; };
async function stage(...given) {
    const invent = o.invent !== undefined, [route, name] = invent ? [null, given[0]] : given; if (!name || !invent && !route) throw new Error('Say which route and what it is called: rally-mod stage route.gpx "Forest Loop"');
    const top = full(o.out ?? slug(name)), old = await manifestIn(top); if (old && old.type !== 'stage') throw new Error(`${basename(top)} holds a ${old.type}, not a stage.`);
    const seed = number('invent', 1, 1, 9999), surface = oneOf('surface', ['gravel', 'tarmac'], 'gravel'), sky = oneOf('sky', Object.keys(SKIES), old?.stage?.sky ?? (surface === 'tarmac' ? 'col_de_turini_full' : 'baranowo')), width = number('width', 5.5, 3, 9), woods = number('woods', 55, 0, 100);
    const [{ readRoute }, places, { makeStage, tryStage }, { routePicture }, { openPack, Physics }, { default: create }] = await Promise.all(['route', 'places', 'stage_maker', 'png', 'physics'].map(f => import(`./lib/${f}.js`)).concat(import('./physics/rally.js'))), points = invent ? invented(seed) : readRoute(await readFile(route, 'utf8'), basename(route));
    const m = manifestOf({ name, id: old?.id, type: 'stage', ...about(old), sources: [], preview: old?.preview ?? 'preview.png', stage: { ...old?.stage, pack: ['stage.pack.gz'], sky } }), real = {}, credits = [], soft = []; m.sources = [...new Set([...o.source ?? old?.sources?.filter(s => !Object.values(places.CREDITS).includes(s)) ?? [invent ? 'Road invented by the rally-mod stage maker' : `Route from ${basename(route)}`]])];
    const wrong = checkManifest(m).errors; if (wrong.length) throw new Error(wrong.join('\n'));
    const module = await create({ wasmBinary: await readFile(new URL('./physics/rally.wasm', import.meta.url)) });
    if (!invent && !o.plain) {
        const lat = points.map(p => p.lat), lon = points.map(p => p.lon), room = .0075, wide = room / Math.cos(lat[0] * Math.PI / 180); console.log('Getting the hills'); real.heights = await places.heightsFor({ south: Math.min(...lat) - room, north: Math.max(...lat) + room, west: Math.min(...lon) - wide, east: Math.max(...lon) + wide }); credits.push(places.CREDITS.heights);
        console.log('Getting houses, woods and lakes'); try { Object.assign(real, await places.mapAround(points)); credits.push(places.CREDITS.map); } catch { soft.push('Houses, woods and lakes are missing: OpenStreetMap did not answer. Run it again later to get them.'); }
    }
    const made = await makeStage({ ...real, points, name, id: `mod-${m.id}`, surface, width, forest: real.woods?.length ? undefined : woods / 100, seed, module, progress: t => { if (!t.endsWith('%')) console.log(t); } }); console.log('Driving the first 20 seconds'); const drive = tryStage(Physics, module, openPack(made.bytes.buffer)); if (!drive.ok) throw new Error(`${drive.why} Try a road with gentler corners, or a wider one.`);
    // GitHub's web page takes files up to 25 MB.
    const packed = gzipSync(made.bytes), SPLIT = 20 << 20, parts = packed.length <= SPLIT ? [['stage.pack.gz', packed]] : Array.from({ length: Math.ceil(packed.length / SPLIT) }, (_, i) => [`stage.part${String(i + 1).padStart(2, '0')}`, packed.subarray(i * SPLIT, (i + 1) * SPLIT)]);
    m.stage.pack = parts.map(p => p[0]); m.sources = [...new Set([...m.sources, ...credits])]; if (credits.length && !o.rights && !old) m.rights = 'licensed'; await mkdir(top, { recursive: true });
    for (const f of [old?.stage?.pack ?? []].flat()) if (/^stage\.(pack\.gz|part\d+)$/.test(f)) await rm(join(top, f), { force: true }); for (const [f, b] of parts) await writeFile(join(top, f), b);
    if (m.preview === 'preview.png' && !(old && await stat(join(top, 'preview.png')).catch(() => null))) await writeFile(join(top, 'preview.png'), routePicture(made.line)); await write(top, m, false);
    console.log(`\n${top}\n${made.facts.km} km of ${surface}, ${made.facts.climb} m from lowest to highest, ${made.facts.trees} trees, ${made.facts.buildings} houses. The test drive went ${Math.round(drive.metres)} m, ${drive.off} m off the middle at most.`); say('!', [...made.warnings, ...soft]); console.log(''); await check(top);
}

const git = (top, ...a) => { try { return execFileSync('git', ['-C', top, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
async function send(where = '.') {
    let address = where, top = null; if (await folder(where)) { top = full(where); if (!git(top, 'ls-files', 'mod.json')) throw new Error('That folder is not committed to a repository yet. Publish it first, or give the address of the repository.'); address = git(top, 'remote', 'get-url', 'origin').replace(/^ssh:\/\/git@/, 'https://'); if (!address) throw new Error('That folder has no public repository yet. Publish it first, or give the address of the repository.'); const inside = git(top, 'rev-parse', '--show-prefix').replace(/\/$/, ''); if (inside) address += `#${inside}`; }
    const known = await refreshRegister().catch(() => null), r = await examine(address, known); console.log(`${r.address} at ${r.source.commit.slice(0, 10)}`); if (!describe(r.manifest, r.report)) return;
    if (top && (git(top, 'rev-parse', 'HEAD') !== r.source.commit || git(top, 'status', '--porcelain', '--', '.'))) console.log('  ! This folder differs from what is published. Commit and push first if the newer version is the one to register.');
    if (!known) console.log('  ! The register could not be read, so names already taken were not checked.');
    const gh = (path, method, body) => { const out = execFileSync('gh', ['api', path, '--method', method ?? 'GET', ...(body ? ['--input', '-'] : [])], { encoding: 'utf8', input: body && JSON.stringify(body), stdio: ['pipe', 'pipe', 'pipe'] }); return out ? JSON.parse(out) : null; }, line = lineOf(r.manifest.id, r.address);
    // The list the game reads is a few minutes old at times, so the file itself is asked for. undefined: no answer, trust the list.
    let there; try { there = parseAddress(JSON.parse(Buffer.from(gh(`repos/${REPO}/contents/${line.path}`).content, 'base64')).address); } catch (e) { there = /HTTP 404/.test(e.stderr) ? null : undefined; }
    if (there && !sameHome(there, r.source)) throw new Error(`The id "${r.manifest.id}" belongs to another mod. Choose another "id" in mod.json.`);
    if (there === undefined ? r.listed : there) { console.log(`\n${r.note || 'It is on the register. The game shows it once the list is written again.'}`); return; }
    const link = `Open this and press "Commit changes" or "Propose changes":\n${addUrl(r.manifest.id, r.address)}`; if (o.link) { console.log(`\nIt passes. ${link}`); return; }
    const title = `Add ${r.manifest.id}`, content = Buffer.from(line.text).toString('base64');
    try {
        const home = gh(`repos/${REPO}`), branch = home.default_branch; if (home.permissions?.push) { gh(`repos/${REPO}/contents/${line.path}`, 'PUT', { message: title, content, branch }); console.log(`\nAdded: https://github.com/${REPO}/blob/${branch}/${line.path}\nThe game shows it once the list is written again: node tools/register.mjs index, in the register.`); return; }
        const me = gh('user').login, fork = gh(`repos/${REPO}/forks`, 'POST', {}).full_name, name = `add-${r.manifest.id}`; for (let i = 0; ; i++) try { gh(`repos/${fork}/merge-upstream`, 'POST', { branch }); break; } catch (e) { if (i > 9) throw e; await new Promise(q => setTimeout(q, 3000)); } // a new fork takes a moment
        const { object } = gh(`repos/${fork}/git/ref/heads/${branch}`); try { gh(`repos/${fork}/git/refs`, 'POST', { ref: `refs/heads/${name}`, sha: object.sha }); } catch { gh(`repos/${fork}/git/refs/heads/${name}`, 'PATCH', { sha: object.sha, force: true }); }
        gh(`repos/${fork}/contents/${line.path}`, 'PUT', { message: title, content, branch: name }); const pull = gh(`repos/${REPO}/pulls`, 'POST', { title, head: `${me}:${name}`, base: branch, body: r.address }); console.log(`\nSent: ${pull.html_url}\nSomebody at the register looks at it and adds the mod to the list.`);
    } catch (e) { throw new Error(`The GitHub CLI could not add it: ${(e.stderr || e.message).trim()}\n${link}`); }
}
try { if (o.help || !command) console.log(HELP); else if (command === 'check') await check(args[0]); else if (command === 'new') await start(...args); else if (command === 'stage') await stage(...args); else if (command === 'register') await send(args[0]); else { console.error(HELP); process.exitCode = 2; } } catch (e) { console.error(e.message); process.exitCode = 1; }
