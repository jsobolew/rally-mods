// Pictures of a stage as the game draws it, for whoever made it to judge: an agent cannot drive, but it can look.
// Opens the game in the Chrome that is on this computer, gives it the folder and photographs the road. Nothing is uploaded.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const PLACES = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map(n => `/usr/bin/${n}`), '/snap/bin/chromium', ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap(p => [join(p, 'Google/Chrome/Application/chrome.exe'), join(p, 'Microsoft/Edge/Application/msedge.exe')])];
const wait = ms => new Promise(r => setTimeout(r, ms));

// The browser's own remote control, by its web socket.
async function browser() {
    const path = PLACES.find(p => p && existsSync(p)); if (!path) throw new Error('No Chrome, Chromium or Edge was found on this computer. Set CHROME to its path, or have somebody drive the stage and describe it.');
    if (typeof WebSocket === 'undefined') throw new Error('Taking pictures needs Node 22 or newer. Everything else works without.');
    const home = await mkdtemp(join(tmpdir(), 'rally-look-')), child = spawn(path, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), 'about:blank'], { stdio: 'ignore' });
    const close = async () => { const gone = new Promise(r => child.once('exit', r)); child.kill(); await Promise.race([gone, wait(4000)]); await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); };
    try {
        let port = null; for (let i = 0; i < 100 && !port; i++) { await wait(100); port = (await readFile(join(home, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0]; } if (!port) throw new Error('The browser did not start.');
        const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'), socket = new WebSocket(page.webSocketDebuggerUrl), asked = new Map(), said = []; let n = 0;
        await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('The browser does not answer.')); });
        socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const a = asked.get(m.id); asked.delete(m.id); if (m.error) a?.no(new Error(m.error.message)); else a?.ok(m.result); } else if (m.method === 'Runtime.exceptionThrown') said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) said.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' ')); };
        const send = (method, params = {}) => new Promise((ok, no) => { const id = ++n, late = setTimeout(() => { asked.delete(id); no(new Error('The browser stopped answering. The computer may be too busy: try again, with fewer pictures (--at).')); }, 60000), done = f => v => { clearTimeout(late); f(v); }; asked.set(id, { ok: done(ok), no: done(no) }); socket.send(JSON.stringify({ id, method, params })); });
        const run = async (f, ...args) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
        const until = async (f, ms, what) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) { const v = await run(f).catch(() => null); if (v) return v; } throw new Error([what, await run(() => [document.getElementById('step')?.textContent, location.href].join(' ')).catch(e => e.message), ...said.slice(-4)].join('\n')); };
        await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
        return { send, run, until, said, close };
    } catch (e) { await close(); throw e; }
}

// files: Map of path to bytes. at: metres from the start, or how many pictures to spread over the stage. views: road, left, right, over.
// card: also takes the stage's picture for the menu, our own car on its road, and gives it back as card.
// Returns [{ at, view, jpeg }] and what the picture costs.
export async function lookAt(files, { game = 'https://worldrallysim.com', at = 8, views = ['road'], conditions = 0, card = false, progress = () => {} } = {}) {
    const id = JSON.parse(new TextDecoder().decode(files.get('mod.json'))).id, b = await browser();
    try {
        progress('Opening the game'); await b.send('Page.navigate', { url: `${game}/play` }); await b.until(() => typeof window.rallyFolder === 'function', 40000, `The game at ${game} did not open.`);
        for (const [path, bytes] of files) { const text = Buffer.from(bytes).toString('base64'); for (let i = 0; i < text.length; i += 8 << 20) await b.run((path, part) => { ((window.given ??= {})[path] ??= []).push(part); }, path, text.slice(i, i + (8 << 20))); }
        await b.run(async () => { const files = new Map(); for (const [path, parts] of Object.entries(window.given)) files.set(path, new Uint8Array(await (await fetch(`data:application/octet-stream;base64,${parts.join('')}`)).arrayBuffer())); await window.rallyFolder(files); });
        progress('Loading the stage'); b.said.length = 0; await b.send('Page.navigate', { url: `${game}/?stage=mod:${id}&view=0&conditions=${conditions}&pace=0&body=skarvane` });
        const state = await b.until(() => window.rallyError ? { wrong: window.rallyError } : window.rally && document.getElementById('load').hidden && { ok: true }, 90000, 'The stage did not finish loading in a minute and a half.'); if (state.wrong) throw new Error(`The game could not open the stage: ${state.wrong}`);
        await b.run(() => { const s = document.createElement('style'); s.textContent = 'body>*:not(canvas){visibility:hidden!important}'; document.head.append(s); rally.pause = true; });
        const length = await b.run(() => { const r = rally.pack.section('route', Float32Array); let l = 0; for (let i = 3; i < r.length; i += 3) l += Math.hypot(r[i] - r[i - 3], r[i + 2] - r[i - 1]); return l; });
        const spread = (n, from, to) => Array.from({ length: n }, (_, i) => Math.round(from + (to - from) * i / Math.max(1, n - 1))), spots = Array.isArray(at) ? at : spread(at, 60, length - 100), shots = [], cards = []; let calls = 0, triangles = 0;
        for (const [metres, view] of [...spots.flatMap(s => views.map(v => [s, v])), ...card ? spread(8, length * .1, length * .88).map(s => [s, 'card']) : []]) {
            progress(view === 'card' ? `${metres} m, for the menu` : `${metres} m, ${view}`);
            // For the menu: the car on the road, seen from a little above and behind, both on the road however it turns. bend: how far it turns in front of the car.
            const bend = view === 'card' && await b.run(async metres => {
                const { pack, physics } = rally, r = pack.section('route', Float32Array), n = r.length / 3, at = want => { let i = 1, run = 0; for (; i < n - 1; i++) { const l = Math.hypot(r[i * 3] - r[i * 3 - 3], r[i * 3 + 2] - r[i * 3 - 1]); if (run + l >= want) { const t = (want - run) / l; return [0, 1, 2].map(k => r[i * 3 - 3 + k] * (1 - t) + r[i * 3 + k] * t); } run += l; } return [...r.slice(-3)]; };
                const way = (a, b) => { const x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; return [x / l, z / l]; }, car = at(metres), eye = at(metres - 10), to = at(metres + 20), f = way(at(metres - 2), at(metres + 2)), g = way(at(metres + 40), at(metres + 50)), e = way(eye, car);
                physics.recover(car, f); rally.eye = [eye[0] - e[1] * 1.6, Math.max(eye[1], car[1]) + 3.3, eye[2] + e[0] * 1.6, ...[0, .8, 0].map((up, k) => car[k] * .65 + to[k] * .35 + up)];
                rally.pause = false; await new Promise(done => setTimeout(done, 1200)); rally.pause = true; return Math.acos(Math.max(-1, Math.min(1, f[0] * g[0] + f[1] * g[1]))); // meanwhile the car comes down onto its wheels
            }, metres);
            if (view !== 'card') await b.run((metres, view) => {
                const { pack, physics, world } = rally, r = pack.section('route', Float32Array), n = r.length / 3; let i = 1, run = 0; while (i < n - 12 && run < metres) { run += Math.hypot(r[i * 3] - r[i * 3 - 3], r[i * 3 + 2] - r[i * 3 - 1]); i++; }
                const x = r[i * 3], z = r[i * 3 + 2], dx = r[i * 3 + 6] - x, dz = r[i * 3 + 8] - z, l = Math.hypot(dx, dz) || 1, f = [dx / l, dz / l], h = (x, z) => world.roadHeight?.(x, z) ?? r[i * 3 + 1]; physics.recover([x - f[0] * 14, h(x - f[0] * 14, z - f[1] * 14), z - f[1] * 14], f);
                // From the driver's eyes, to either side, or from a crane behind the car.
                const from = (a, s, up) => { const p = x + f[0] * a - f[1] * s, q = z + f[1] * a + f[0] * s; return [p, r[i * 3 + 1] + up, q]; }; rally.eye = view === 'left' ? [...from(0, 0, 1.6), ...from(14, -16, 1)] : view === 'right' ? [...from(0, 0, 1.6), ...from(14, 16, 1)] : view === 'over' ? [...from(-46, 0, 30), ...from(60, 0, 0)] : [...from(0, 0, 1.5), ...from(24, 0, .9)];
            }, metres, view);
            // Grass and leaves near a new place grow over a few pictures.
            await b.run(() => new Promise(done => { const to = rally.stats.frames.length + 30, late = performance.now() + 6000, look = () => rally.stats.frames.length >= to || performance.now() > late ? done() : requestAnimationFrame(look); look(); }));
            if (view === 'card') {
                const take = async height => Buffer.from((await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: 1600, height, scale: .8 } })).data, 'base64');
                cards.push({ jpeg: await take(900), worth: (await take(360)).length * (1 + Math.min(.5, bend / 2)) }); continue; }
            const { data } = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }), cost = await b.run(() => ({ calls: rally.stats.calls, triangles: rally.stats.triangles })); calls = Math.max(calls, cost.calls); triangles = Math.max(triangles, cost.triangles); shots.push({ at: metres, view, ...cost, jpeg: Buffer.from(data, 'base64') });
        }
        // The best card has the most standing in its upper part, where houses and woods take more room in the file than sky, and a bend ahead.
        return { shots, ...(card && { card: cards.reduce((a, b) => b.worth > a.worth ? b : a).jpeg }), length: Math.round(length), calls, triangles, said: [...new Set(b.said)].filter(t => !/GPU stall|GL Driver|preload|deprecat/i.test(t)).slice(0, 12), missing: await b.run(() => rally.world.roadside?.missing ?? {}) };
    } finally { await b.close(); }
}

// The picture of a stage for the menu, for one that has none of its author's own.
export const thumbnail = async (files, more) => (await lookAt(files, { ...more, at: [], card: true })).card;
