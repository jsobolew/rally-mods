// Before a repository goes on the register: the same look the register itself will take, so the answer comes at once.
import { checkMod, LIMITS } from './format.js';
import { addressOf, parseAddress, readFile, readManifest, resolve, sameHome } from './source.js';
import { blockedBy } from './register.js';
// known: the register's index, or null when it cannot be read.
export async function examine(address, known, progress) {
    const given = parseAddress(address); if (given.host === 'web') throw new Error('The register takes repositories on GitHub, GitLab or Codeberg only.'); progress?.('Finding the repository');
    const source = await resolve({ ...given, ref: '' }), manifest = await readManifest(source); let got = 0;
    const report = await checkMod(manifest, f => readFile(source, f, LIMITS.file, n => { got += n; progress?.(`Checking, ${(got / 1048576).toFixed(1)} MB`); })), bad = blockedBy({ id: manifest.id, address: addressOf(source) }), twin = known?.mods.find(m => m.id === manifest.id), { errors } = report;
    if (bad) errors.unshift(`This mod was taken off the register: ${bad}`);
    if (twin && !sameHome(parseAddress(twin.address), source)) errors.push(`The id "${manifest.id}" belongs to another mod. Choose another "id" in mod.json.`);
    return { address: addressOf(source), source, manifest, report, listed: !!twin && !errors.length, note: !twin ? '' : twin.commit === source.commit ? 'It is on the register.' : twin.version === manifest.version ? `Version ${twin.version} is on the register. Raise "version" in mod.json to have this one taken in.` : `Version ${twin.version} is on the register. This one follows when the list is next written.` };
}
