// The public list of mods: links and facts, never the files. REPO is the one place that says where it lives.
export const REPO = 'jsobolew/rally-mods';
const URL_ = globalThis.location && new URLSearchParams(location.search).get('register') === 'local' ? '/register/index.json' : `https://raw.githubusercontent.com/${REPO}/main/index.json`, KEY = 'rallysim.register';
let known = null; if (globalThis.document) try { known = JSON.parse(localStorage.getItem(KEY)); } catch { /* none yet */ }
export const register = () => known;
export async function refreshRegister() {
    const r = await fetch(URL_, { cache: 'no-cache' }); if (!r.ok || !/json|text\/plain/.test(r.headers.get('content-type') ?? '')) throw new Error('The register cannot be reached.');
    const j = await r.json(); if (j?.format !== 1 || !Array.isArray(j.mods) || !Array.isArray(j.blocked)) throw new Error('The register needs a newer version of the game.'); known = j; try { localStorage.setItem(KEY, JSON.stringify(j)); } catch { /* shown, not kept */ } return j;
}
// Why the register took this mod down, or ''. Blocking an address covers every mod in that repository.
export function blockedBy({ id, address, manifest }) { const home = a => (a ?? '').toLowerCase().split('#')[0]; const b = known?.blocked.find(b => b.address ? address && home(b.address) === home(address) : b.id === (id ?? manifest?.id)); return b ? b.reason || 'no reason given' : ''; }
// A mod is on the register when the register holds this file. The link opens GitHub with the file written and named.
export const lineOf = (id, address) => ({ path: `mods/${id}.json`, text: `${JSON.stringify({ address }, null, 2)}\n` });
export const addUrl = (id, address) => `https://github.com/${REPO}/new/main/mods?filename=${encodeURIComponent(`${id}.json`)}&value=${encodeURIComponent(lineOf(id, address).text)}`;
export const reportUrl = m => `https://github.com/${REPO}/issues/new?template=report.yml&title=${encodeURIComponent(`Report: ${m.id}`)}&mod=${encodeURIComponent(m.id)}`;
