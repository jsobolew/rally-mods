// The register's own work. A line in mods/ is one file, mods/<id>.json, that holds the address of a repository:
//   { "address": "https://github.com/you/your-mod" }
// Mods are fetched and looked at as data; nothing from them, or from a pull request, is ever run.
//   node tools/register.mjs add <address>     writes that file
//   node tools/register.mjs index             index.json and the list in the README; takes in new versions
//   node tools/register.mjs pull              what the workflow runs on a pull request (GITHUB_EVENT_PATH)
import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { checkMod, LIMITS, TYPES } from '../skills/rally-mod/scripts/lib/format.js';
import { addressOf, parseAddress, readFile as fetchFile, readManifest, resolve, sameHome } from '../skills/rally-mod/scripts/lib/source.js';
const root = new URL('../', import.meta.url), json = async p => JSON.parse(await readFile(new URL(p, root), 'utf8')), text = v => `${JSON.stringify(v, null, 2)}\n`, FILE = /^mods\/([a-z0-9][a-z0-9-]{2,39})\.json$/;
const addressIn = line => { if (!line || typeof line !== 'object' || typeof line.address !== 'string' || Object.keys(line).length !== 1) throw new Error('The file must hold only { "address": "https://github.com/you/your-mod" }.'); return line.address; };
const registered = async () => Promise.all((await readdir(new URL('mods/', root))).filter(f => f.endsWith('.json')).sort().map(async f => ({ id: f.slice(0, -5), address: addressIn(await json(`mods/${f}`)) })));
const blockedBy = (list, id, address) => list.find(b => b.address ? parseAddress(b.address).repo.toLowerCase() === parseAddress(address).repo.toLowerCase() : b.id === id);

// The full line of index.json for a repository, at the commit it has now. was: its line until now, kept while the version is the same.
async function lineFor(address, was) {
    const given = { ...parseAddress(address), ref: '' }; if (given.host === 'web') throw new Error('The register takes repositories on GitHub, GitLab or Codeberg.'); const s = await resolve(given); if (was?.commit === s.commit) return { line: was, warnings: [] };
    const m = await readManifest(s); if (was && m.id === was.id && m.version === was.version) return { line: was, warnings: [] };
    const r = await checkMod(m, f => fetchFile(s, f, LIMITS.file)); if (r.errors.length) throw Object.assign(new Error(r.errors.join(' ')), { errors: r.errors });
    return { line: { id: m.id, type: m.type, name: m.name, author: m.author, version: m.version, ...(m.description && { description: m.description }), licence: m.licence, address: addressOf(s), commit: s.commit, bytes: r.bytes, ...(m.preview && { preview: m.preview }), facts: r.facts }, warnings: r.warnings };
}
async function index() {
    const blocked = await json('blocked.json'); if (!Array.isArray(blocked) || blocked.some(b => !b.id === !b.address)) throw new Error('blocked.json: each line needs an id or an address, and a reason.');
    const before = await json('index.json').then(i => i.mods, () => []), list = []; for (const { id, address } of await registered()) {
        if (blockedBy(blocked, id, address)) continue; const old = before.find(m => m.id === id), was = old && sameHome(parseAddress(old.address), parseAddress(address)) ? old : undefined;
        try { const { line } = await lineFor(address, was); if (line.id !== id) throw new Error(`calls itself "${line.id}" now`); if (line !== was) console.log(`${id}: ${line.version}`); list.push(line); } catch (e) { console.log(`${id}: ${e.gone ? 'left out' : was ? 'stays as it was' : 'not listed'}. ${e.message}`); if (was && !e.gone) list.push(was); } // a broken new version never replaces a good one
    }
    await writeFile(new URL('index.json', root), text({ format: 1, mods: list, blocked })); const readme = await readFile(new URL('README.md', root), 'utf8'), safe = s => s.replace(/[|[\]\\`]/g, ' ');
    await writeFile(new URL('README.md', root), readme.replace(/<!-- mods -->[\s\S]*<!-- \/mods -->/, () => `<!-- mods -->\n${list.length ? `| Mod | Kind | By | Licence |\n| --- | --- | --- | --- |\n${list.map(e => `| [${safe(e.name)}](${e.address}) ${e.version} | ${TYPES[e.type]} | ${safe(e.author)} | ${safe(e.licence)} |`).join('\n')}` : 'None yet.'}\n<!-- /mods -->`)); console.log(`${list.length} mods, ${blocked.length} blocked`);
}

// A pull request goes in by itself when all it does is add, move or remove lines for repositories its sender works on.
async function pull() {
    const { pull_request: pr, repository } = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8')), who = pr.user.login, api = async (path, accept = 'application/vnd.github+json') => fetch(`https://api.github.com/${path}`, { headers: { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) } }), get = async path => { const r = await api(path); if (!r.ok) throw new Error(`GitHub answered ${r.status}.`); return r.json(); };
    const works = async address => { const s = parseAddress(address); if (s.host !== 'github') return false; if (s.repo.split('/')[0].toLowerCase() === who.toLowerCase()) return true; const r = await api(`repos/${s.repo}/commits?per_page=1&author=${encodeURIComponent(who)}`); return r.ok && (await r.json()).length > 0; };
    const bad = [], wait = [], good = [], blocked = await json('blocked.json'), now = await registered(), files = await get(`repos/${repository.full_name}/pulls/${pr.number}/files?per_page=100`);
    if (!files.length || files.length > 10) wait.push('It changes no files, or more than ten.');
    for (const f of files.length > 10 ? [] : files) {
        const id = f.filename.match(FILE)?.[1], old = now.find(m => m.id === id); if (!id) { wait.push(`${f.filename} is not a mod's file (mods/<id>.json).`); continue; }
        if (!['added', 'modified', 'removed'].includes(f.status)) { wait.push(`${f.filename} is ${f.status}.`); continue; } if (old && !await works(old.address)) { wait.push(`"${id}" is somebody else's mod.`); continue; } if (f.status === 'removed') { good.push(`${id} comes off the register.`); continue; }
        try {
            const r = await api(`repos/${repository.full_name}/contents/${f.filename}?ref=${pr.head.sha}`, 'application/vnd.github.raw+json'); if (!r.ok) throw new Error(`GitHub answered ${r.status} for the file.`); const body = await r.text(); if (body.length > 2000) throw new Error('The file is too long.'); let parsed; try { parsed = JSON.parse(body); } catch { throw new Error('The file is not valid JSON.'); }
            const address = addressIn(parsed), off = blockedBy(blocked, id, address); if (off) throw new Error(`This was taken off the register: ${off.reason}`); const { line, warnings } = await lineFor(address); if (line.id !== id) throw new Error(`The mod calls itself "${line.id}", so the file must be mods/${line.id}.json.`);
            const same = now.find(m => m.id !== id && sameHome(parseAddress(m.address), parseAddress(address))); if (same) throw new Error(`That repository is registered already, as "${same.id}".`);
            if (await works(address)) good.push(`${line.name} ${line.version}, ${TYPES[line.type].toLowerCase()} by ${line.author}.${warnings.map(w => ` Worth a look: ${w}`).join('')}`); else wait.push(`GitHub does not show that ${who} works on ${line.address}.`);
        } catch (e) { bad.push(...(e.errors ?? [e.message]).map(m => `${f.filename}: ${m}`)); }
    }
    const lines = list => `\n\`\`\`text\n${list.map(l => `- ${l.replace(/[`\r\n]/g, ' ')}`).join('\n')}\n\`\`\`\n`, answer = bad.length ? 'fix' : wait.length ? 'wait' : 'merge';
    await writeFile(new URL('result.md', root), { fix: `Not yet. ${lines(bad)}\nFix it and it is checked again: push to this pull request, or close and reopen it if the fix was in the mod itself.\n`, wait: `This one needs a person to look at it. ${lines(wait)}`, merge: `Done, it passes. ${lines(good)}\nThe game shows it within about five minutes.\n` }[answer]); console.log(answer, ...bad, ...wait, ...good); if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `answer=${answer}\n`);
}
const [command, address] = process.argv.slice(2);
try { if (command === 'index') await index(); else if (command === 'pull') await pull(); else if (command === 'add' && address) { const { line, warnings } = await lineFor(address), twin = (await registered()).find(m => m.id === line.id); if (twin && !sameHome(parseAddress(twin.address), parseAddress(address))) throw new Error(`The id "${line.id}" belongs to another mod.`); await writeFile(new URL(`mods/${line.id}.json`, root), text({ address: line.address })); warnings.forEach(w => console.log(`! ${w}`)); console.log(`mods/${line.id}.json`); } else { console.error('add <address>, index or pull'); process.exitCode = 2; } } catch (e) { console.error(e.message); process.exitCode = 1; }
