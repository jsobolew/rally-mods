// The register's own work. A line in mods/ is one file, mods/<id>.json, that holds the address of a repository:
//   { "address": "https://github.com/you/your-mod" }
// Mods are fetched and looked at as data; nothing from them, or from a pull request, is ever run.
//   node tools/register.mjs add <address>     writes that file
//   node tools/register.mjs index             index.json and the list in the README; takes in new versions
//   node tools/register.mjs pulls             looks at the open pull requests: merges what passes, answers the rest
import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { checkMod, LIMITS, TYPES } from '../skills/rally-mod/scripts/lib/format.js';
import { addressOf, parseAddress, readFile as fetchFile, readManifest, resolve, sameHome } from '../skills/rally-mod/scripts/lib/source.js';
const root = new URL('../', import.meta.url), json = async p => JSON.parse(await readFile(new URL(p, root), 'utf8')), text = v => `${JSON.stringify(v, null, 2)}\n`, FILE = /^mods\/([a-z0-9][a-z0-9-]{2,39})\.json$/;
const addressIn = line => { if (!line || typeof line !== 'object' || typeof line.address !== 'string' || Object.keys(line).length !== 1) throw new Error('The file must hold only { "address": "https://github.com/you/your-mod" }.'); return line.address; };
const registered = async () => {
    const list = []; for (const f of (await readdir(new URL('mods/', root))).filter(f => f.endsWith('.json')).sort()) try { const address = addressIn(await json(`mods/${f}`)); parseAddress(address); list.push({ id: f.slice(0, -5), address }); } catch (e) { console.log(`mods/${f} is skipped. ${e.message}`); } // one bad file must not stop the list
    return list;
};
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
// Everything is read at the one commit that is then merged, so changing the branch meanwhile gains nothing.
const REPO = process.env.GITHUB_REPOSITORY ?? 'jsobolew/rally-mods', BOT = 'github-actions[bot]';
const api = (path, { accept = 'application/vnd.github+json', ...rest } = {}) => fetch(`https://api.github.com/${path}`, { ...rest, headers: { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) } });
const get = async path => { const r = await api(path); if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${path}.`); return r.json(); };
const listed = (head, lines, tail = '') => `${head}\n\n\`\`\`text\n${lines.map(l => `- ${l.replace(/[`\r\n]/g, ' ')}`).join('\n')}\n\`\`\`\n${tail}`;
async function look(pr, now, blocked) {
    const who = pr.user.login, bad = [], wait = [], good = [], { files = [] } = await get(`repos/${REPO}/compare/main...${pr.head.sha}`);
    if (!files.some(f => f.filename.startsWith('mods/'))) return null; // work on the register itself is for people
    const works = async address => { const s = parseAddress(address); if (s.host !== 'github') return false; if (s.repo.split('/')[0].toLowerCase() === who.toLowerCase()) return true; const r = await api(`repos/${s.repo}/commits?per_page=1&author=${encodeURIComponent(who)}`); return r.ok && (await r.json()).length > 0; };
    if (files.length > 10) wait.push('It changes more than ten files.');
    for (const f of files.length > 10 ? [] : files) {
        const id = f.filename.match(FILE)?.[1], old = now.find(m => m.id === id); if (!id) { wait.push(`${f.filename} is not a mod's file (mods/<id>.json).`); continue; }
        if (!['added', 'modified', 'removed'].includes(f.status)) { wait.push(`${f.filename} is ${f.status}.`); continue; } if (old && !await works(old.address)) { wait.push(`"${id}" is somebody else's mod.`); continue; } if (f.status === 'removed') { good.push(`${id} comes off the register.`); continue; }
        try {
            const r = await api(`repos/${REPO}/git/blobs/${f.sha}`, { accept: 'application/vnd.github.raw+json' }); if (!r.ok) throw new Error(`GitHub answered ${r.status} for the file.`); const body = await r.text(); if (body.length > 2000) throw new Error('The file is too long.'); let parsed; try { parsed = JSON.parse(body); } catch { throw new Error('The file is not valid JSON.'); }
            const address = addressIn(parsed), off = blockedBy(blocked, id, address); if (off) throw new Error(`This was taken off the register: ${off.reason}`); const { line, warnings } = await lineFor(address); if (line.id !== id) throw new Error(`The mod calls itself "${line.id}", so the file must be mods/${line.id}.json.`);
            const same = now.find(m => m.id !== id && sameHome(parseAddress(m.address), parseAddress(address))); if (same) throw new Error(`That repository is registered already, as "${same.id}".`);
            if (await works(address)) good.push(`${line.name} ${line.version}, ${TYPES[line.type].toLowerCase()} by ${line.author}.${warnings.map(w => ` Worth a look: ${w}`).join('')}`); else wait.push(`GitHub does not show that ${who} works on ${line.address}.`);
        } catch (e) { bad.push(...(e.errors ?? [e.message]).map(m => `${f.filename}: ${m}`)); }
    }
    if (bad.length) return { answer: 'fix', body: listed('Not yet.', bad, '\nFix it, here or in the mod itself. It is checked again by itself.\n') };
    if (wait.length) return { answer: 'wait', body: listed('This one needs a person to look at it.', wait) };
    return { answer: 'merge', body: listed('Done, it passes and is merged.', good, '\nThe game shows it within a few minutes.\n') };
}
async function pulls() {
    const now = await registered(), blocked = await json('blocked.json'), since = Date.now() - 30 * 864e5; let merged = 0;
    for (const pr of (await get(`repos/${REPO}/pulls?state=open&base=main&sort=updated&direction=desc&per_page=30`)).filter(p => !p.draft && Date.parse(p.updated_at) > since)) try {
        let result = await look(pr, now, blocked); if (!result) continue;
        if (result.answer === 'merge') {
            const r = await api(`repos/${REPO}/pulls/${pr.number}/merge`, { method: 'PUT', body: JSON.stringify({ merge_method: 'squash', sha: pr.head.sha }) });
            if (r.ok) merged++; else { const { message = '' } = await r.json().catch(() => ({})); result = { answer: 'stuck', body: listed('It passes, but GitHub would not merge it.', [`${r.status} ${message}`], '\nIt is tried again by itself. If it stays like this, bring the branch up to date with main.\n') }; }
        }
        console.log(`#${pr.number}: ${result.answer}`); const said = (await get(`repos/${REPO}/issues/${pr.number}/comments?per_page=100`)).filter(c => c.user.login === BOT).at(-1); if (said?.body.trim() === result.body.trim()) continue;
        const r = await api(`repos/${REPO}/issues/${pr.number}/comments`, { method: 'POST', body: JSON.stringify({ body: result.body }) }); if (!r.ok) console.log(`#${pr.number}: the answer was not posted, ${r.status}`);
    } catch (e) { console.log(`#${pr.number}: ${e.message}`); }
    console.log(`${merged} merged`); if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `merged=${merged}\n`);
}
const [command, address] = process.argv.slice(2);
try { if (command === 'index') await index(); else if (command === 'pulls') await pulls(); else if (command === 'add' && address) { const { line, warnings } = await lineFor(address), twin = (await registered()).find(m => m.id === line.id); if (twin && !sameHome(parseAddress(twin.address), parseAddress(address))) throw new Error(`The id "${line.id}" belongs to another mod.`); await writeFile(new URL(`mods/${line.id}.json`, root), text({ address: line.address })); warnings.forEach(w => console.log(`! ${w}`)); console.log(`mods/${line.id}.json`); } else { console.error('add <address>, index or pulls'); process.exitCode = 2; } } catch (e) { console.error(e.message); process.exitCode = 1; }
