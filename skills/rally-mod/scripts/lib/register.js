// The public list of mods, and the way onto it. The mods themselves are stored beside it. web/modding/store is the server.
export const HOME = 'jsobolew/rally-mods'; // the skill and the guide
// __MODS_HERE__: npm run preview has a mods server of its own (tools/mods_here.mjs), so that trying things out never reaches the real one.
export const HERE = typeof __MODS_HERE__ !== 'undefined' && __MODS_HERE__, STORE = HERE ? '' : globalThis.process?.env?.RALLY_MODS ?? 'https://rallysim-mods.vercel.app', API = `${STORE}/api/mods`, KEY = 'rallysim.register';
// The link that opens the game with a mod chosen, for posting. One that is not public is found by its secret alone.
export const linkOf = (id, state) => `${HERE ? location.origin : 'https://worldrallysim.com'}/?mod=${id}${state && !state.public ? `~${state.link}` : ''}`;
let known = null; if (globalThis.document) try { known = JSON.parse(localStorage.getItem(KEY)); } catch { /* none yet */ }
export const register = () => known;
async function ask(url) {
    const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) throw new Error('The list of mods cannot be reached.');
    const j = await r.json(); if (j?.format !== 1 || !Array.isArray(j.mods) || !Array.isArray(j.blocked)) throw new Error('The list of mods needs a newer version of the game.'); return j;
}
export async function refreshRegister() {
    const j = known = await ask(API); if (globalThis.document) try { localStorage.setItem(KEY, JSON.stringify(j)); } catch { /* shown, not kept */ } return j;
}
// The mod behind a link that is not on the public list, or nothing.
export const lookup = async (id, link) => (await ask(`${API}?${new URLSearchParams({ id, link })}`)).mods[0];
// What this page has just published, or taken off with no entry, before the list everybody reads has caught up.
export function changed(id, entry) { if (known) { known = { ...known, mods: [...(entry ? [entry] : []), ...known.mods.filter(m => m.id !== id)] }; if (globalThis.document) try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* shown, not kept */ } } }
// Why this mod was taken down, or ''.
export function blockedBy({ id, manifest }) { const b = known?.blocked.find(b => b.id === (id ?? manifest?.id)); return b ? b.reason || 'no reason given' : ''; }
export const reportUrl = m => `https://github.com/${HOME}/issues/new?template=report.yml&title=${encodeURIComponent(`Report: ${m.id}`)}&mod=${encodeURIComponent(m.id)}`;
