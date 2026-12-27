// The public list of mods, and the way onto it. The mods themselves are stored beside it. web/modding/store is the server.
export const HOME = 'jsobolew/rally-mods'; // the skill and the guide
export const STORE = globalThis.process?.env?.RALLY_MODS ?? 'https://rallysim-mods.vercel.app', API = `${STORE}/api/mods`, KEY = 'rallysim.register';
let known = null; if (globalThis.document) try { known = JSON.parse(localStorage.getItem(KEY)); } catch { /* none yet */ }
export const register = () => known;
export async function refreshRegister() {
    const r = await fetch(API, { cache: 'no-cache' }); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) throw new Error('The list of mods cannot be reached.');
    const j = await r.json(); if (j?.format !== 1 || !Array.isArray(j.mods) || !Array.isArray(j.blocked)) throw new Error('The list of mods needs a newer version of the game.'); known = j; if (globalThis.document) try { localStorage.setItem(KEY, JSON.stringify(j)); } catch { /* shown, not kept */ } return j;
}
// What this page has just published, or taken off with no entry, before the list everybody reads has caught up.
export function changed(id, entry) { if (known) { known = { ...known, mods: [...(entry ? [entry] : []), ...known.mods.filter(m => m.id !== id)] }; if (globalThis.document) try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* shown, not kept */ } } }
// Why this mod was taken down, or ''.
export function blockedBy({ id, manifest }) { const b = known?.blocked.find(b => b.id === (id ?? manifest?.id)); return b ? b.reason || 'no reason given' : ''; }
export const reportUrl = m => `https://github.com/${HOME}/issues/new?template=report.yml&title=${encodeURIComponent(`Report: ${m.id}`)}&mod=${encodeURIComponent(m.id)}`;
