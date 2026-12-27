// Before a repository goes on the register: the same look the register itself will take, so the answer comes at once.
import { checkMod, LIMITS } from './format.js';
import { addressOf, parseAddress, readFile, readManifest, resolve, sameHome } from './source.js';
import { REPO, blockedBy } from './register.js';
export const PROMISES = ['I made what is in it, or have permission to share it, and mod.json says where everything came from.', 'Nothing in it was taken from another game, and it carries no real company\'s marks without that company\'s permission.', 'I have read the rules, and understand that a mod which breaks them is removed.'];
// known: the register's index, or null when it cannot be read.
export async function examine(address, known, progress) {
    const given = parseAddress(address); if (given.host === 'web') throw new Error('The register takes repositories on GitHub, GitLab or Codeberg only.'); progress?.('Finding the repository');
    const source = await resolve({ ...given, ref: '' }), manifest = await readManifest(source); let got = 0;
    const report = await checkMod(manifest, f => readFile(source, f, LIMITS.file, n => { got += n; progress?.(`Checking, ${(got / 1048576).toFixed(1)} MB`); })), bad = blockedBy({ id: manifest.id, address: addressOf(source) }), twin = known?.mods.find(m => m.id === manifest.id), { errors } = report;
    if (bad) errors.unshift(`This mod was taken off the register: ${bad}`);
    if (twin && !sameHome(parseAddress(twin.address), source)) errors.push(`The id "${manifest.id}" belongs to another mod. Choose another "id" in mod.json.`);
    else if (twin?.commit === source.commit) errors.push('This version is already registered.'); else if (twin?.version === manifest.version) errors.push(`Version ${manifest.version} is already registered. Raise "version" in mod.json.`);
    return { address: addressOf(source), source, manifest, report, twin };
}
// What the register's form would have written.
export const issueFor = address => ({ repo: REPO, title: 'Add a mod', body: `### Address of the mod\n\n${address}\n\n### Your word\n\n${PROMISES.map(p => `- [X] ${p}`).join('\n')}\n` });
