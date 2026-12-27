// The folder a new mod is published as: written by `rally-mod new` and `rally-mod stage`.
import { FORMAT, RIGHTS } from './format.js';
import { REPO } from './register.js';
export const slug = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '').padEnd(3, '-mod');
export const manifestOf = ({ name, author, licence, rights, sources, description, type, version = '1.0.0', id = slug(name), preview, ...rest }) => ({ format: FORMAT, id, type, name, version, author, ...(description && { description }), licence, rights, sources, ...(preview && { preview }), [type]: rest[type] });
const NOTES = {
    car: 'The model is one `.glb` file in metres with its nose along +Z (−Y in Blender). Wheels are found by name: `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`. A material with "glass" in its name is a window, one with "brake" in it lights up. An empty called `driver_eye` gives the car an inside camera, and an object called `steering_wheel` turns.',
    livery: 'One picture that replaces the car\'s own livery sheet, laid out the same way.',
    sponsors: 'One or two boards that line the start of the daylight stages, 1296 × 360 pixels.',
    stage: 'The stage file was made from a route by `rally-mod stage`. Run that again to change it. The parts belong together, in the order `mod.json` lists them.',
};
// manifest: a finished mod.json. Returns { path: text }.
export function scaffold(m) {
    return {
        'mod.json': `${JSON.stringify(m, null, 2)}\n`,
        'README.md': `# ${m.name}\n\n${m.description ?? `A ${m.type} mod for RallySim.`}\n\nBy ${m.author}. A mod for [RallySim](https://github.com/${REPO}).\n\n## Play it\n\nIn the game press Esc, choose **Mods**, and paste the address of this repository.\n\n## What is in it\n\n${NOTES[m.type]}\n\n## Licence and sources\n\nLicence: ${m.licence}. ${RIGHTS[m.rights]}.\n\n${m.sources.map(s => `- ${s}`).join('\n')}\n\n## Change it\n\nEdit the files, raise \`version\` in \`mod.json\`, and check it with \`npx github:${REPO} check .\` (needs Node 20). Then register the new version the same way as the first, with \`npx github:${REPO} register .\`.\n`,
        'LICENSE': `${m.name}\nCopyright ${new Date().getFullYear()} ${m.author}\n\nLicensed under ${m.licence}. The full text is at https://spdx.org/licenses/${encodeURIComponent(m.licence)}.html\nParts made by others are listed under "sources" in mod.json and keep their own licences.\n`,
        '.github/workflows/check.yml': `name: Check the mod\non: [push, pull_request, workflow_dispatch]\npermissions:\n  contents: read\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 22\n      - run: npx --yes github:${REPO} check .\n`,
    };
}
