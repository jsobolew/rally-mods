// Puts a mod on the list, from the Mods tab and from `rally-mod publish` alike. The files go straight to the store.
import { checkMod, filesOf, LIMITS, refusal } from './format.js';
import { API } from './register.js';
async function ask(method, body) {
    let r; try { r = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('The mods server cannot be reached. Try again later.'); }
    const j = await r.json().catch(() => null); if (!r.ok) throw Object.assign(new Error(j?.errors?.[0] ?? `The mods server answered ${r.status}.`), { status: r.status, report: { errors: j?.errors ?? [] } }); return j;
}
// read(path): the bytes of a file, or null. key: what the first publish of this mod gave back. keep(id, key): called before
// anything is uploaded, so that a broken connection never loses the key. open: true for everybody, false for those with the link
// only, left out to leave an update as it was. Returns { entry, key, report, public, link }.
export async function share({ manifest, read, key, open, keep, progress }) {
    if (refusal(manifest)) throw new Error(refusal(manifest));
    const files = new Map(), report = await checkMod(manifest, async f => { const b = await read(f); if (b) files.set(f, b); return b; }); if (report.bytes > LIMITS.shared) report.errors.push(`The mod is ${Math.ceil(report.bytes / 1048576)} MB. The most is ${LIMITS.shared / 1048576} MB.`);
    if (report.errors.length) throw Object.assign(new Error(report.errors[0]), { report }); progress?.('Asking for a place');
    const begun = await ask('POST', { manifest, key, public: open, sizes: Object.fromEntries([...files].map(([f, b]) => [f, b.length])) }); await keep?.(manifest.id, begun.key); let sent = 0;
    for (const f of filesOf(manifest)) {
        const b = files.get(f); progress?.(`Uploading ${f}, ${(b.length / 1048576).toFixed(1)} MB${sent ? `, after ${(sent / 1048576).toFixed(1)} MB` : ''} of ${(report.bytes / 1048576).toFixed(1)}`); let r;
        for (let i = 0; ; i++) { r = await fetch(begun.uploads[f], { method: 'PUT', body: b }).catch(() => null); if (r?.ok || i > 1 || r && r.status < 500) break; await new Promise(q => setTimeout(q, 1500)); }
        if (!r?.ok) throw new Error(`${f} did not upload${r ? ` (${r.status})` : ''}. Try again.`); sent += b.length;
    }
    progress?.('Checking it on the server'); const { entry, public: seen, link } = await ask('PUT', { folder: begun.folder, key: begun.key }); return { entry, key: begun.key, report, public: seen, link };
}
// Who can see a mod: { entry, public, link }. With open, true or false, it is changed first.
export const visibility = (id, key, open) => ask('PATCH', { id, key, public: open });
export const unshare = (id, key) => ask('DELETE', { id, key });
