// The folder a new mod is published as: written by `rally-mod new` and `rally-mod stage`.
import { FORMAT, RIGHTS } from './format.js';
import { HOME } from './register.js';
export const slug = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '').padEnd(3, '-mod');
export const manifestOf = ({ name, author, licence, rights, sources, description, type, version = '1.0.0', id = slug(name), preview, private: own, ...rest }) => ({ format: FORMAT, id, type, name, version, author, ...(own && { private: true }), ...(description && { description }), licence, ...(rights && { rights }), sources, ...(preview && { preview }), [type]: rest[type] });
const NOTES = {
    car: 'The model is one `.glb` file in metres with its nose along +Z (−Y in Blender). Wheels are found by name: `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`. A material with "glass" in its name is a window, one with "brake" in it lights up. An empty called `driver_eye` gives the car an inside camera, and an object called `steering_wheel` turns.',
    livery: 'One picture that replaces the car\'s own livery sheet, laid out the same way.',
    sponsors: 'One or two boards that line the start of the daylight stages, 1296 × 360 pixels.',
    pacenotes: 'A co-driver: `voice.wav` holds every call one after another and `words.json` says where each one is. Both were made from a folder of recordings by `rally-mod pacenotes`. Run that again to change them.',
    stage: 'The stage file was made from a route by `rally-mod stage`. Run it again with this folder to change it; `scene.json`, if there is one, holds what was placed by hand. The parts belong together, in the order `mod.json` lists them.',
};
// manifest: a finished mod.json. Returns { path: text }.
export function scaffold(m) {
    return {
        'mod.json': `${JSON.stringify(m, null, 2)}\n`,
        'README.md': `# ${m.name}\n\n${m.description ?? `A ${m.type} mod for RallySim.`}\n\nBy ${m.author}. A mod for [RallySim](https://github.com/${HOME}).\n\n## Play it\n\nIn the game's main menu choose **Mods**. Once it is published it is there. Before that, choose **Open a folder** and pick this one.\n\n## What is in it\n\n${NOTES[m.type]}\n\n## Licence and sources\n\nLicence: ${m.licence}. ${m.private ? 'Private: it holds work that is not mine to share, so do not pass it on' : RIGHTS[m.rights]}.\n\n${m.sources.map(s => `- ${s}`).join('\n')}\n\n## Change it\n\nEdit the files, raise \`version\` in \`mod.json\`, and publish again with \`npx github:${HOME} publish .\` (needs Node 20). It checks the mod first.\n`,
        ...!m.private && { 'LICENSE': `${m.name}\nCopyright ${new Date().getFullYear()} ${m.author}\n\nLicensed under ${m.licence}. The full text is at https://spdx.org/licenses/${encodeURIComponent(m.licence)}.html\nParts made by others are listed under "sources" in mod.json and keep their own licences.\n` },
    };
}
