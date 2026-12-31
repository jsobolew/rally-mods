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
        const send = (method, params = {}) => new Promise((ok, no) => { asked.set(++n, { ok, no }); socket.send(JSON.stringify({ id: n, method, params })); });
        const run = async (f, ...args) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
        const until = async (f, ms, what) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) { const v = await run(f).catch(() => null); if (v) return v; } throw new Error([what, await run(() => [document.getElementById('step')?.textContent, location.href].join(' ')).catch(e => e.message), ...said.slice(-4)].join('\n')); };
        await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
        return { send, run, until, said, close };
    } catch (e) { await close(); throw e; }
}

// files: Map of path to bytes. at: metres from the start, or how many pictures to spread over the stage. views: road, left, right, over.
// Returns [{ at, view, jpeg }] and what the picture costs.
export async function lookAt(files, { game = 'https://worldrallysim.com', at = 8, views = ['road'], conditions = 0, progress = () => {} } = {}) {
    const id = JSON.parse(new TextDecoder().decode(files.get('mod.json'))).id, b = await browser();
    try {
        progress('Opening the game'); await b.send('Page.navigate', { url: `${game}/play` }); await b.until(() => typeof window.rallyFolder === 'function', 40000, `The game at ${game} did not open.`);
        for (const [path, bytes] of files) { const text = Buffer.from(bytes).toString('base64'); for (let i = 0; i < text.length; i += 8 << 20) await b.run((path, part) => { ((window.given ??= {})[path] ??= []).push(part); }, path, text.slice(i, i + (8 << 20))); }
        await b.run(async () => { const files = new Map(); for (const [path, parts] of Object.entries(window.given)) files.set(path, new Uint8Array(await (await fetch(`data:application/octet-stream;base64,${parts.join('')}`)).arrayBuffer())); await window.rallyFolder(files); });
        progress('Loading the stage'); b.said.length = 0; await b.send('Page.navigate', { url: `${game}/?stage=mod:${id}&view=0&conditions=${conditions}&pace=0` });
        const state = await b.until(() => window.rallyError ? { wrong: window.rallyError } : window.rally && document.getElementById('load').hidden && { ok: true }, 90000, 'The stage did not finish loading in a minute and a half.'); if (state.wrong) throw new Error(`The game could not open the stage: ${state.wrong}`);
        await b.run(() => { const s = document.createElement('style'); s.textContent = 'body>*:not(canvas){visibility:hidden!important}'; document.head.append(s); rally.pause = true; });
        const length = await b.run(() => { const r = rally.pack.section('route', Float32Array); let l = 0; for (let i = 3; i < r.length; i += 3) l += Math.hypot(r[i] - r[i - 3], r[i + 2] - r[i - 1]); return l; });
        const spots = Array.isArray(at) ? at : Array.from({ length: at }, (_, i) => Math.round(60 + (length - 160) * i / Math.max(1, at - 1))), shots = []; let calls = 0, triangles = 0;
        for (const metres of spots) for (const view of views) {
            progress(`${metres} m, ${view}`);
            await b.run((metres, view) => {
                const { pack, physics, world } = rally, r = pack.section('route', Float32Array), n = r.length / 3; let i = 1, run = 0; while (i < n - 12 && run < metres) { run += Math.hypot(r[i * 3] - r[i * 3 - 3], r[i * 3 + 2] - r[i * 3 - 1]); i++; }
                const x = r[i * 3], z = r[i * 3 + 2], dx = r[i * 3 + 6] - x, dz = r[i * 3 + 8] - z, l = Math.hypot(dx, dz) || 1, f = [dx / l, dz / l], h = (x, z) => world.roadHeight?.(x, z) ?? r[i * 3 + 1]; physics.recover([x - f[0] * 14, h(x - f[0] * 14, z - f[1] * 14), z - f[1] * 14], [f[0], 0, f[1]]);
                // From the driver's eyes, to either side, or from a crane behind the car.
                const from = (a, s, up) => { const p = x + f[0] * a - f[1] * s, q = z + f[1] * a + f[0] * s; return [p, r[i * 3 + 1] + up, q]; }; rally.eye = view === 'left' ? [...from(0, 0, 1.6), ...from(14, -16, 1)] : view === 'right' ? [...from(0, 0, 1.6), ...from(14, 16, 1)] : view === 'over' ? [...from(-46, 0, 30), ...from(60, 0, 0)] : [...from(0, 0, 1.5), ...from(24, 0, .9)];
            }, metres, view);
            // Grass and leaves near a new place grow over a few pictures.
            await b.run(() => new Promise(done => { const to = rally.stats.frames.length + 30, late = performance.now() + 6000, look = () => rally.stats.frames.length >= to || performance.now() > late ? done() : requestAnimationFrame(look); look(); }));
            const { data } = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }), cost = await b.run(() => ({ calls: rally.stats.calls, triangles: rally.stats.triangles })); calls = Math.max(calls, cost.calls); triangles = Math.max(triangles, cost.triangles); shots.push({ at: metres, view, ...cost, jpeg: Buffer.from(data, 'base64') });
        }
        return { shots, length: Math.round(length), calls, triangles, said: [...new Set(b.said)].filter(t => !/GPU stall|GL Driver|preload|deprecat/i.test(t)).slice(0, 12), missing: await b.run(() => rally.world.roadside?.missing ?? {}) };
    } finally { await b.close(); }
}
