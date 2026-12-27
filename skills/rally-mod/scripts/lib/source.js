// Where a mod lives: a public Git repository on GitHub, GitLab or Codeberg, or any web folder that lets other sites read
// it. A repository is always read at one exact commit, so what was checked is what is played.
const clean = s => s.replace(/^\/+|\/+$/g, ''), SAFE = /^[\w.-]+$/;
export function parseAddress(input) {
    const given = String(input ?? '').trim().replace(/^git@([^:]+):/, 'https://$1/').replace(/^git\+/, ''); if (!given) throw new Error('Type the address of a mod.');
    const short = given.match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:@([\w./-]+))?(?:#([\w ./-]+))?$/); if (short && !/^(localhost|[\w-]+\.(com|org|net|io))$/i.test(short[1])) return make('github', `${short[1]}/${short[2]}`, short[3], short[4]);
    let u; try { u = new URL(/^https?:\/\//.test(given) ? given : `https://${given}`); } catch { throw new Error('That is not an address. Paste the link of the repository, such as https://github.com/you/your-mod.'); }
    const p = decodeURIComponent(clean(u.pathname)).split('/').filter(Boolean), host = u.hostname.replace(/^www\./, ''), folder = clean(decodeURIComponent(u.hash.slice(1)));
    if (host === 'github.com' && p.length >= 2) return make('github', `${p[0]}/${p[1].replace(/\.git$/, '')}`, ['tree', 'blob', 'commit'].includes(p[2]) ? p[3] : '', p[2] === 'tree' ? p.slice(4).join('/') : folder);
    if (host === 'codeberg.org' && p.length >= 2) return make('codeberg', `${p[0]}/${p[1].replace(/\.git$/, '')}`, p[2] === 'src' ? p[4] : '', p[2] === 'src' ? p.slice(5).join('/') : folder);
    if (host === 'gitlab.com' && p.length >= 2) { const cut = p.indexOf('-'), name = (cut < 0 ? p : p.slice(0, cut)).join('/').replace(/\.git$/, ''); return make('gitlab', name, cut >= 0 && p[cut + 1] === 'tree' ? p[cut + 2] : '', cut >= 0 ? p.slice(cut + 3).join('/') : folder); }
    if (['github.com', 'codeberg.org', 'gitlab.com'].includes(host)) throw new Error('That link is not a repository. It should look like https://github.com/you/your-mod.');
    if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(host)) throw new Error('A web folder must be on https.');
    return { host: 'web', repo: `${u.origin}/${clean(u.pathname.replace(/mod\.json$/, ''))}`.replace(/\/$/, ''), ref: '', folder: '' };
}
function make(host, repo, ref = '', folder = '') { folder = clean((folder ?? '').replace(/mod\.json$/, '')); if (!repo.split('/').every(s => SAFE.test(s) && !/^\.+$/.test(s)) || ref && (!/^[\w./-]+$/.test(ref) || ref.includes('..')) || folder.split('/').some(s => s === '..')) throw new Error('That address has characters a repository cannot have.'); return { host, repo, ref: ref ?? '', folder }; }

// One line that parseAddress reads back, and the page people can open.
export const addressOf = s => s.host === 'web' ? s.repo : `https://${{ github: 'github.com', gitlab: 'gitlab.com', codeberg: 'codeberg.org' }[s.host]}/${s.repo}${s.folder ? `#${s.folder}` : ''}`;
export const sameHome = (a, b) => a.host === b.host && a.repo.toLowerCase() === b.repo.toLowerCase() && a.folder === b.folder;

async function ask(url, options) { let r; try { r = await fetch(url, options); } catch { throw new Error('No connection, or that site does not let games read it.'); } return r; }
// The commit the address stands for now. A web folder has none.
export async function resolve(s) {
    if (s.host === 'web' || /^[0-9a-f]{40}$/.test(s.ref)) return { ...s, commit: s.ref };
    const id = encodeURIComponent(s.repo), ref = encodeURIComponent(s.ref || 'HEAD'), token = globalThis.process?.env?.GITHUB_TOKEN;
    const r = await ask(s.host === 'github' ? `https://api.github.com/repos/${s.repo}/commits/${ref}` : s.host === 'gitlab' ? `https://gitlab.com/api/v4/projects/${id}/repository/commits/${ref}` : `https://codeberg.org/api/v1/repos/${s.repo}/commits?limit=1&stat=false${s.ref ? `&sha=${ref}` : ''}`, s.host === 'github' ? { headers: { Accept: 'application/vnd.github+json', ...(token && { Authorization: `Bearer ${token}` }) } } : {});
    if (r.status === 403 || r.status === 429) throw new Error('The Git host asks you to wait before looking up more repositories. Try again in an hour.'); if (!r.ok) throw Object.assign(new Error(`There is no public repository at ${addressOf(s)}${s.ref ? `, or no "${s.ref}" in it` : ''}.`), { gone: r.status === 404 });
    const j = await r.json(), commit = s.host === 'gitlab' ? j.id : (Array.isArray(j) ? j[0] : j)?.sha; if (!/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error('The repository is empty.'); return { ...s, commit };
}
export function fileUrl(s, path) {
    const full = clean([s.folder, path].filter(Boolean).join('/')), parts = full.split('/').map(encodeURIComponent).join('/');
    return s.host === 'web' ? `${s.repo}/${parts}` : s.host === 'github' ? `https://raw.githubusercontent.com/${s.repo}/${s.commit}/${parts}` : s.host === 'gitlab' ? `https://gitlab.com/api/v4/projects/${encodeURIComponent(s.repo)}/repository/files/${encodeURIComponent(full)}/raw?ref=${s.commit}` : `https://codeberg.org/api/v1/repos/${s.repo}/raw/${parts}?ref=${s.commit}`;
}
// The bytes, or null when there is no such file. Stops as soon as it is bigger than allowed.
export async function readFile(s, path, most, progress) {
    const r = await ask(fileUrl(s, path)); if (r.status === 404) return null; if (r.status === 429) throw new Error('The Git host asks you to wait before downloading more. Try again later.'); if (!r.ok) throw new Error(`The host answered ${r.status}.`);
    if (+r.headers.get('content-length') > most) { await r.body?.cancel(); throw new Error('The file is bigger than a mod may be.'); }
    const reader = r.body.getReader(), parts = []; let size = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > most) { await reader.cancel(); throw new Error('The file is bigger than a mod may be.'); } parts.push(value); progress?.(value.length); }
    const out = new Uint8Array(size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
export async function readManifest(s) {
    const b = await readFile(s, 'mod.json', 256 << 10); if (!b) throw new Error(`There is no mod.json ${s.folder ? `in ${s.folder}` : 'at the top of that repository'}.`);
    try { return JSON.parse(new TextDecoder().decode(b).replace(/^\ufeff/, '')); } catch (e) { throw new Error(`mod.json is not valid JSON: ${e.message}`); }
}
