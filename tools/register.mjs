// What the register's workflows run. Mods are fetched and looked at as data; nothing from them is executed.
//   node tools/register.mjs issue     reads the submitted form (GITHUB_EVENT_PATH), writes mods/<id>.json and result.md
//   node tools/register.mjs add <address>     the same by hand
//   node tools/register.mjs verify [mods/a.json …]     an entry must be exactly what the repository gives
//   node tools/register.mjs index     index.json and the list in the README, from mods/ and blocked.json
//   node tools/register.mjs alive     which registered repositories have gone
import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { checkMod, LIMITS, TYPES } from '../skills/rally-mod/scripts/lib/format.js';
import { addressOf, parseAddress, readFile as fetchFile, readManifest, resolve, sameHome } from '../skills/rally-mod/scripts/lib/source.js';
const root = new URL('../', import.meta.url), json = async p => JSON.parse(await readFile(new URL(p, root), 'utf8')), entries = async () => Promise.all((await readdir(new URL('mods/', root))).filter(f => f.endsWith('.json')).sort().map(f => json(`mods/${f}`)));
const [command, ...args] = process.argv.slice(2);

async function entryFor(address, commit) {
    const s = await resolve(commit ? { ...parseAddress(address), ref: commit } : parseAddress(address)); if (s.host === 'web') throw new Error('The register takes repositories on GitHub, GitLab or Codeberg only, because their contents can be fixed at one commit.');
    const m = await readManifest(s), r = await checkMod(m, f => fetchFile(s, f, LIMITS.file)); if (r.errors.length) throw Object.assign(new Error('The mod is not ready yet.'), { report: r });
    const blocked = (await json('blocked.json')).find(b => b.address ? parseAddress(b.address).repo.toLowerCase() === s.repo.toLowerCase() : b.id === m.id); if (blocked) throw new Error(`This was taken off the register: ${blocked.reason}`);
    const twin = (await entries()).find(e => e.id === m.id); if (twin && !sameHome(parseAddress(twin.address), s)) throw new Error(`The id "${m.id}" belongs to another mod. Choose another "id" in mod.json.`);
    return { entry: { id: m.id, type: m.type, name: m.name, author: m.author, version: m.version, ...(m.description && { description: m.description }), licence: m.licence, rights: m.rights, sources: m.sources, address: addressOf(s), commit: s.commit, bytes: r.bytes, ...(m.preview && { preview: m.preview }), facts: r.facts }, report: r, twin, source: s };
}
const file = id => new URL(`mods/${id}.json`, root), text = v => `${JSON.stringify(v, null, 2)}\n`, lines = list => `\n\`\`\`text\n${list.map(l => `- ${l.replace(/[`\r\n]/g, ' ')}`).join('\n')}\n\`\`\`\n`, output = async (k, v) => { if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
async function issue() {
    const { issue: i } = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8')), address = (i.body ?? '').split(/^### /m).find(p => p.startsWith('Address of the mod'))?.split('\n').slice(1).join('\n').trim().split(/\s/)[0] ?? '';
    try {
        const { entry, report, twin, source } = await entryFor(address); if (twin?.commit === entry.commit) throw new Error('This version is already registered.'); if (twin && twin.version === entry.version) throw new Error(`Version ${entry.version} is already registered. Raise "version" in mod.json first.`);
        await writeFile(file(entry.id), text(entry)); const owner = source.repo.split('/')[0], same = source.host === 'github' && owner.toLowerCase() === i.user.login.toLowerCase();
        await writeFile(new URL('result.md', root), `**${entry.name}** ${entry.version}, ${TYPES[entry.type].toLowerCase()} by ${entry.author}. ${twin ? `Replaces ${twin.version}.` : 'New.'}\n\n${entry.address} at \`${entry.commit.slice(0, 10)}\`, ${(entry.bytes / 1048576).toFixed(1)} MB, ${entry.licence}.\n\nThe check found no errors.${report.warnings.length ? ` Worth a look:\n${lines(report.warnings)}` : ''}\nWhere it came from (${entry.rights}):\n${lines(entry.sources)}\n${same ? 'Sent in by the owner of the repository.' : `**Sent in by \`${i.user.login}\`, but the repository belongs to \`${owner}\`.**`}\n\nBefore merging: look at the preview, and say no to anything taken from another game or carrying a real company's marks without permission.\n`);
        await output('ok', 'true'); await output('id', entry.id); await output('title', `${twin ? 'Update' : 'Add'} ${entry.id} ${entry.version}`);
    } catch (e) { console.error(e.message); await writeFile(new URL('result.md', root), `Not registered yet. ${lines([e.message, ...e.report?.errors ?? []])}\nFix it, then edit this issue to have it checked again. You can check it yourself first with \`npx github:${process.env.GITHUB_REPOSITORY ?? 'jsobolew/rally-mods'} check .\`\n`); await output('ok', 'false'); }
}
async function verify(files) {
    let bad = 0; for (const f of files.length ? files : (await readdir(new URL('mods/', root))).filter(n => n !== '.gitkeep').map(n => `mods/${n}`)) { if (!/^mods\/[a-z0-9-]+\.json$/.test(f)) { console.error(`${f}: entries live in mods/<id>.json`); bad++; continue; }
        let e; try { e = await json(f); } catch (x) { if (x.code === 'ENOENT') { console.log(`${f}: removed`); continue; } console.error(`${f}: ${x.message}`); bad++; continue; }
        try { if (!/^[0-9a-f]{40}$/.test(e.commit ?? '')) throw new Error('needs the full commit'); const { entry } = await entryFor(e.address, e.commit); if (f !== `mods/${entry.id}.json`) throw new Error(`must be called mods/${entry.id}.json`); if (text(entry) !== text(e)) throw new Error(`differs from the repository. Run: node tools/register.mjs add ${entry.address}`); console.log(`${f}: fine`); } catch (x) { console.error(`${f}: ${[x.message, ...x.report?.errors ?? []].join(' ')}`); bad++; } }
    if (bad) process.exitCode = 1;
}
async function index() {
    const blocked = await json('blocked.json'); if (!Array.isArray(blocked) || blocked.some(b => !b.id === !b.address)) throw new Error('blocked.json: each line needs an id or an address, and a reason.'); const list = (await entries()).map(({ rights, sources, ...e }) => e);
    await writeFile(new URL('index.json', root), text({ format: 1, mods: list, blocked })); const readme = await readFile(new URL('README.md', root), 'utf8'), safe = s => s.replace(/[|[\]\\]/g, ' ');
    await writeFile(new URL('README.md', root), readme.replace(/<!-- mods -->[\s\S]*<!-- \/mods -->/, () => `<!-- mods -->\n${list.length ? `| Mod | Kind | By | Licence |\n| --- | --- | --- | --- |\n${list.map(e => `| [${safe(e.name)}](${e.address}) ${e.version} | ${TYPES[e.type]} | ${safe(e.author)} | ${safe(e.licence)} |`).join('\n')}` : 'None yet.'}\n<!-- /mods -->`)); console.log(`${list.length} mods, ${blocked.length} blocked`);
}
async function alive() { let gone = 0; for (const e of await entries()) try { const m = await readManifest({ ...parseAddress(e.address), commit: e.commit }); if (m.id !== e.id) throw new Error('holds something else now'); } catch (x) { gone++; console.error(`${e.id}: ${x.message}`); } console.log(gone ? `${gone} gone` : 'All there'); if (gone) process.exitCode = 1; }
if (command === 'issue') await issue(); else if (command === 'verify') await verify(args); else if (command === 'index') await index(); else if (command === 'alive') await alive(); else if (command === 'add' && args[0]) { try { const { entry, report } = await entryFor(args[0]); await writeFile(file(entry.id), text(entry)); report.warnings.forEach(w => console.log(`! ${w}`)); console.log(`mods/${entry.id}.json`); } catch (e) { console.error([e.message, ...e.report?.errors ?? []].join('\n')); process.exitCode = 1; } } else { console.error('issue, add <address>, verify, index or alive'); process.exitCode = 2; }
