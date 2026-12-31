// The stage pack and the WebAssembly physics. No behaviour here: inputs in, state out.
import { openGates } from './gates.js';
export const STATE = { time: 0, position: 1, rotation: 4, speed: 8, rpm: 9, gear: 10, ticks: 11, impact: 12, stalled: 13, clutch: 15, velocity: 16, wheels: 20, steer: 52, forces: 60, gravel: 156, dust: 204 };
export const AUTO_GEAR = -0x80000000;
export const PAGE = 64;
const PARTS = { world: 0, collider: 1, heights: 2, stage: 3 }; // Bridge.cpp

const headSize = head => { if (new TextDecoder().decode(head.subarray(0, 8)) !== 'RWEBPK01') throw new Error('Not a stage pack'); return new DataView(head.buffer, head.byteOffset).getUint32(8, true); }, words = bytes => JSON.parse(new TextDecoder().decode(bytes));
export function openPack(buffer) {
    const bytes = new Uint8Array(buffer), size = headSize(bytes), meta = words(bytes.subarray(12, 12 + size));
    return ready({ meta, drop() {}, section(name, Type = Uint8Array) { const [at, n] = meta.sections[name]; return new Type(buffer, 12 + size + at, n / Type.BYTES_PER_ELEMENT); } });
}
// The same from a stream, as it arrives. Every section gets memory of its own, so none of the stage is held twice and
// drop() gives back what nobody reads any more: a phone has no room for the whole of a long stage beside its picture.
export async function readPack(stream) {
    const reader = stream.getReader(); let chunk = new Uint8Array(), at = 0;
    const take = async n => { const out = new Uint8Array(n); for (let have = 0; have < n;) { if (at === chunk.length) { const { done, value } = await reader.read(); if (done) throw new Error('The stage did not arrive whole. Load the page again.'); chunk = value; at = 0; } const k = Math.min(n - have, chunk.length - at); out.set(chunk.subarray(at, at + k), have); have += k; at += k; } return out; };
    const meta = words(await take(headSize(await take(12)))), own = {}; let passed = 0;
    for (const [name, [from, n]] of Object.entries(meta.sections).sort((a, b) => a[1][0] - b[1][0])) { await take(from - passed); own[name] = await take(n); passed = from + n; }
    return ready({ meta, drop(...names) { for (const n of names) if (own[n]) own[n] = null; }, section(name, Type = Uint8Array) { const s = own[name]; if (s === null) throw new Error(`The stage's ${name} is no longer in memory`); return new Type(s.buffer, 0, s.length / Type.BYTES_PER_ELEMENT); } });
}
function ready(pack) {
    const { meta } = pack; if (meta.sections.collider) { pack.repaired = levelPeaks(pack); pack.gates = openGates(pack); } return pack;
}

// The survey left a few points standing metres above everything around them: stone needles beside the road that are solid
// too. They are lowered to the ground around them here, before the physics and the picture read it, so both agree.
// The hill over a tunnel really is that steep and stays.
const PEAK = 1.2, MOST = 7;
function levelPeaks(pack) {
    const bytes = pack.section('collider'), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), route = pack.meta.tunnels?.length ? pack.section('route', Float32Array) : null; let at = 13, repaired = 0;
    const bored = (x, z) => pack.meta.tunnels.some(([a, b]) => { for (let i = Math.max(0, a - 3); i <= b + 3; i++) if (Math.hypot(route[i * 3] - x, route[i * 3 + 2] - z) < 60) return true; return false; });
    for (let m = view.getInt32(9, true); m > 0; m--) {
        const layer = view.getInt32(at, true), n = view.getInt32(at + 9, true), k = view.getInt32(at + 13, true), V = at + 22, I = V + n * 24; at = I + k * 4; if (layer !== 2) continue;
        const v = new Float32Array(bytes.slice(V, I).buffer), index = new Int32Array(bytes.slice(I, at).buffer), low = new Float32Array(n).fill(1e9), high = new Set(), y = i => v[i * 6 + 1];
        for (let t = 0; t < k; t += 3) { const least = Math.min(y(index[t]), y(index[t + 1]), y(index[t + 2])); for (let a = 0; a < 3; a++) low[index[t + a]] = Math.min(low[index[t + a]], least); }
        // Neighbours, both ways round, of the points on steep ground only. At the edge of a piece the two ways differ.
        const ahead = new Map(), behind = new Map(); for (let i = 0; i < n; i++) if (y(i) - low[i] > PEAK) { ahead.set(i, []); behind.set(i, []); }
        for (let t = 0; t < k; t += 3) for (let a = 0; a < 3; a++) { const i = index[t + a]; if (ahead.has(i)) { ahead.get(i).push(index[t + (a + 1) % 3]); behind.get(i).push(index[t + (a + 2) % 3]); } }
        for (const start of ahead.keys()) {
            if (high.has(start)) continue; const group = [start], foot = []; let whole = true;
            for (let g = 0; g < group.length && whole; g++) { const next = ahead.get(group[g]); if (!next || group.length > MOST || behind.get(group[g]).some(i => !next.includes(i))) { whole = false; break; } for (const i of next) if (!group.includes(i)) (y(i) > y(start) - PEAK ? group : foot).push(i); }
            if (!whole || group.length > MOST || route && bored(-v[start * 6], v[start * 6 + 2])) continue;
            if (Math.min(...group.map(y)) - Math.max(...foot.map(y)) < PEAK) continue; // a natural knoll slopes away, a needle does not
            const ground = foot.reduce((sum, i) => sum + y(i), 0) / foot.length; for (const i of group) { v[i * 6 + 1] = ground; high.add(i); }
        }
        if (!high.size) continue; repaired += high.size;
        // The slopes around a lowered point face elsewhere now.
        const turned = new Set(high); for (let t = 0; t < k; t += 3) if (high.has(index[t]) || high.has(index[t + 1]) || high.has(index[t + 2])) for (let a = 0; a < 3; a++) turned.add(index[t + a]);
        const normal = new Map([...turned].map(i => [i, [0, 0, 0]]));
        for (let t = 0; t < k; t += 3) { const c = [index[t] * 6, index[t + 1] * 6, index[t + 2] * 6]; if (!c.some(i => turned.has(i / 6))) continue;
            const [a, b, d] = c, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[d] - v[a], wy = v[d + 1] - v[a + 1], wz = v[d + 2] - v[a + 2]; let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; if (y < 0) { x = -x; y = -y; z = -z; }
            for (const i of c) { const s = normal.get(i / 6); if (s) { s[0] += x; s[1] += y; s[2] += z; } } }
        for (const [i, [x, y, z]] of normal) { const l = Math.hypot(x, y, z) || 1; v[i * 6 + 3] = x / l; v[i * 6 + 4] = y / l; v[i * 6 + 5] = z / l; }
        bytes.set(new Uint8Array(v.buffer), V);
    }
    return repaired;
}

export class Physics {
    // service: the first service() to do, in the same breath: the solid things are then read once instead of twice.
    constructor(module, pack, service = null) {
        this.m = module; const { grid: g, start, startIndex, car, equipment } = pack.meta;
        const lend = (data, use, more = null) => { const size = data.byteLength + (more?.length ?? 0), p = module._malloc(size); if (!p) throw new Error('Not enough memory for the physics'); module.HEAPU8.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), p); if (more) module.HEAPU8.set(more, p + data.byteLength); try { return use(p, size); } finally { module._free(p); } };
        this.sim = module._web_begin(car, equipment); this.check(this.sim);
        // One section at a time: its copy is freed before the next needs the room. Reading the stage leaves the most room behind, so it goes first.
        try {
            // pack.paved: one more part for the collider (solid_paving.js), whose number of parts is at its ninth byte.
            ['stage', 'collider', 'heights', 'world'].forEach(name => { const more = name === 'collider' ? pack.paved : null; this.check(lend(pack.section(name), (p, n) => { if (more) { const head = new DataView(module.HEAPU8.buffer, p + 9, 4); head.setInt32(0, head.getInt32(0, true) + 1, true); } return module._web_part(this.sim, PARTS[name], p, n); }, more)); });
            this.check(lend(new Float32Array([g.minX, g.minZ, g.cell, g.base, g.step, ...start]), p => module._web_open(this.sim, g.nx, g.nz, p, p + 20, startIndex, +!!service)));
        } catch (e) { module._web_destroy(this.sim); throw e; }
        this.statePtr = module._web_state(this.sim) >> 2; this.pack = pack; this.car = car;
        const info = module._malloc(24); const known = module._web_field_info(this.sim, info) > 0; // nothing is written for a stage without one
        this.field = known ? [...module.HEAPF32.subarray(info >> 2, (info >> 2) + 6)] : [0, 0, 0, 0, 0, 0]; module._free(info);
        this.pageCapacity = 256; this.pageIds = module._malloc(this.pageCapacity * 8); this.pageData = module._malloc(this.pageCapacity * PAGE * PAGE * 2);
        this.heard = module._malloc(29 * 4); this.felt = module._malloc(8); this.lock = 0;
        // What it was last told to be. log: writes down everything that changes the drive (drive_log.js).
        this.chosen = { service: { conditions: 0 }, gearbox: [0, 7400, 0], direct: false }; this.log = null;
        this.scratch = module._malloc(this.scratchBytes = 4 << 20);
        if (service) this.service(service);
    }
    // The service menu's choices, applied by rebuilding the car and restarting the run. sheet: setup JSON text, ''
    // for the bare preset, or left out for the stage's own. tyres: compound 0 to 5, -1 the car's kit, or left
    // out for the kit, with snow tyres on snow. conditions: 0 dry, 1 wet, 2 mixed, 3 snow.
    service({ car = this.car, sheet, tyres, conditions = 0 }) {
        Object.assign(this.chosen, { service: { car, sheet, tyres, conditions }, from: 'service' });
        const m = this.m, text = bytes => { const p = m._malloc(bytes.length + 1); m.HEAPU8.set(bytes, p); m.HEAPU8[p + bytes.length] = 0; return p; }, has = name => name in this.pack.meta.sections;
        const setup = text(sheet === undefined ? has('setup') ? this.pack.section('setup') : new Uint8Array() : new TextEncoder().encode(sheet)), winter = conditions > 1 ? this.pack.section('surface') : null, surface = winter ? text(winter) : 0;
        const ok = m._web_service(this.sim, car, setup, tyres ?? (conditions === 3 ? 3 : -1), conditions, surface, winter?.length ?? 0); m._free(setup); if (surface) m._free(surface); this.check(ok); this.car = car;
    }
    // true: the front wheels follow the input at once; false: through a driver's arms and the rack, 75 ms later.
    direct(on) { this.chosen.direct = !!on; this.log?.event('direct', !!on); this.m._web_direct(this.sim, +on); }
    // Who shifts: 0 the core's automatic, 1 the browser's, by road speed, 2 the driver. clutch: 1 the driver works that too
    // and can stall the engine; only with 2.
    gearbox(mode, rpm = 7400, clutch = 0) { this.chosen.gearbox = [mode, rpm, +clutch]; this.log?.event('gearbox', mode, rpm, +clutch); this.gears = this.m._web_gearbox(this.sim, mode, rpm, +clutch); this.check(this.gears); }
    // Torque for a wheel's motor, -1 to 1, positive to the right (Bridge.cpp). lock: the car's own steering wheel, lock to lock in degrees.
    force(most, gain, effects) { const f = this.m._web_force(this.sim, most, gain, +effects, this.felt), at = this.felt >> 2; this.lock = this.m.HEAPF32[at]; this.grounded = this.m.HEAPF32[at + 1]; return f; }
    error() { return this.m.UTF8ToString(this.m._web_error()); }
    check(ok) { if (!ok) throw new Error(this.error()); }
    // Views are fetched on each read: the heap can move when it grows.
    // shown: what a replay (replay.js) puts in the simulator's place, { state, audio, pebbles() }. threw: called with every batch of stones.
    get state() { return this.shown ? this.shown.state : this.m.HEAPF32.subarray(this.statePtr, this.statePtr + 208); }
    step(ticks, steer, throttle, brake, handbrake = 0, gear = AUTO_GEAR, clutch = 0) { if (this.log) [steer, throttle, brake, handbrake, clutch] = this.log.step(ticks, steer, throttle, brake, handbrake, gear, clutch); this.check(this.m._web_step(this.sim, ticks, steer, throttle, brake, handbrake, gear, clutch)); this.log?.ran(ticks, this.state); }
    // A step between two pictures: knocks and stones since the last picture stay readable, as each step reports only its own.
    stepMore(...inputs) { const { impact: i, gravel: g } = STATE, before = this.state, [hit, stones, energy] = [before[i], before[g + 1], before[g + 2]]; this.step(...inputs); const s = this.state; s[i] = Math.max(s[i], hit); s[g + 1] += stones; s[g + 2] = Math.max(s[g + 2], energy); }
    // Engine and tyres for the sound: rpm, load, throttle, boost, speed, gear, shifting, limiter, volume, then for each
    // wheel its surface, rolling speed, slip speed, load and suspension speed.
    get audio() { if (this.shown) return this.shown.audio.slice(); this.check(this.m._web_audio(this.sim, this.heard) === 29); return this.m.HEAPF32.slice(this.heard >> 2, (this.heard >> 2) + 29); }
    restart() { this.chosen.from = 'restart'; this.check(this.m._web_restart(this.sim)); }
    recover(p, f) { this.log?.event('recover', ...p, ...f); this.check(this.m._web_recover(this.sim, p[0], p[1], p[2], f[0], f[1])); }
    height(x, z) { return this.m._web_height(this.sim, x, z); }
    fieldRows(first, last) { const n = (last - first + 1) * this.field[1] * 4; if (n * 4 > this.scratchBytes) throw new Error('Too many field rows'); this.check(this.m._web_field_rows(this.sim, first, last, this.scratch, n) === n); return this.m.HEAPF32.subarray(this.scratch >> 2, (this.scratch >> 2) + n); }
    dirtyRows() { const n = this.m._web_field_dirty(this.sim, this.scratch, 4096); return n > 0 && n <= 4096 ? [...this.m.HEAP32.subarray(this.scratch >> 2, (this.scratch >> 2) + n)] : []; }
    trackPages(visit) { const n = this.m._web_tracks(this.sim, this.pageIds, this.pageData, this.pageCapacity); this.check(n >= 0); for (let i = 0; i < n; i++) { const id = (this.pageIds >> 2) + 2 * i, d = (this.pageData >> 1) + i * PAGE * PAGE; visit(this.m.HEAP32[id], this.m.HEAP32[id + 1], this.m.HEAP16.subarray(d, d + PAGE * PAGE)); } return n; }
    // One page of tyre imprint as it is now, or null where nobody has driven.
    trackPage(x, z) { const n = this.m._web_track_page(this.sim, x, z, this.pageData); this.check(n >= 0); return n ? this.m.HEAP16.subarray(this.pageData >> 1, (this.pageData >> 1) + PAGE * PAGE) : null; }
    // 41-byte events: position, velocity, half-size (9 floats), seed (int32), kind (byte).
    pebbles() { if (this.shown) return this.shown.pebbles(); const n = this.m._web_pebbles(this.sim, this.scratch, this.scratchBytes); const v = n > 0 && n <= this.scratchBytes ? new DataView(this.m.HEAPU8.buffer, this.scratch, n) : null; this.threw?.(v); return v; }
    // Runs a recorded tape and compares position, rotation, speed and rpm bits with the native run every second.
    replay(tape, seconds = tape.bits.length) {
        let ticks = 0, first = null, checked = 0; const inputs = new Float32Array(4);
        for (let f = 0; f < Math.min(seconds, tape.bits.length) * 60; f++) {
            const [n, ...values] = tape.tape[f]; inputs.set(values); this.step(n, inputs[0], inputs[1], inputs[2], inputs[3]); ticks += n;
            if ((f + 1) % 60) continue;
            const s = this.state, bytes = new Uint8Array(s.buffer, s.byteOffset + 4, 36), hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
            checked++; if (hex !== tape.bits[(f + 1) / 60 - 1] && first === null) first = (f + 1) / 60;
        }
        return { seconds: checked, ticks, firstDifference: first };
    }
}
