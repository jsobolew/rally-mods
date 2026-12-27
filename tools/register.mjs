// The register's own work. A line in mods/ is one file, mods/<id>.json, that holds the address of a repository:
//   { "address": "https://github.com/you/your-mod" }
// Mods are fetched and looked at as data; nothing from them, or from a pull request, is ever run.
//   node tools/register.mjs add <address>     writes that file
//   node tools/register.mjs index             index.json and the list in the README; takes in new versions
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { checkMod, LIMITS, TYPES } from '../skills/rally-mod/scripts/lib/format.js';
import { addressOf, parseAddress, readFile as fetchFile, readManifest, resolve, sameHome } from '../skills/rally-mod/scripts/lib/source.js';
const root = new URL('../', import.meta.url), json = async p => JSON.parse(await readFile(new URL(p, root), 'utf8')), text = v => `${JSON.stringify(v, null, 2)}\n`;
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

const [command, address] = process.argv.slice(2);
try { if (command === 'index') await index(); else if (command === 'add' && address) { const { line, warnings } = await lineFor(address), twin = (await registered()).find(m => m.id === line.id); if (twin && !sameHome(parseAddress(twin.address), parseAddress(address))) throw new Error(`The id "${line.id}" belongs to another mod.`); await writeFile(new URL(`mods/${line.id}.json`, root), text({ address: line.address })); warnings.forEach(w => console.log(`! ${w}`)); console.log(`mods/${line.id}.json`); } else { console.error('add <address> or index'); process.exitCode = 2; } } catch (e) { console.error(e.message); process.exitCode = 1; }
