// The stage pack and the WebAssembly physics. No behaviour here: inputs in, state out.
export const STATE = { time: 0, position: 1, rotation: 4, speed: 8, rpm: 9, gear: 10, ticks: 11, impact: 12, stalled: 13, velocity: 16, wheels: 20, steer: 52, forces: 60, gravel: 156, dust: 204 };
export const AUTO_GEAR = -0x80000000;
export const PAGE = 64;

export function openPack(buffer) {
    const bytes = new Uint8Array(buffer);
    if (new TextDecoder().decode(bytes.subarray(0, 8)) !== 'RWEBPK01') throw new Error('Not a stage pack');
    const size = new DataView(buffer).getUint32(8, true), meta = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + size)));
    return { meta, buffer, section(name, Type = Uint8Array) { const [at, n] = meta.sections[name]; return new Type(buffer, 12 + size + at, n / Type.BYTES_PER_ELEMENT); } };
}

export class Physics {
    constructor(module, pack) {
        this.m = module; const { grid: g, start, startIndex, car, equipment } = pack.meta, held = [];
        const put = data => { const p = module._malloc(data.byteLength); module.HEAPU8.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), p); held.push(p); return p; };
        const parts = ['stage', 'world', 'collider'].flatMap(n => { const s = pack.section(n); return [put(s), s.byteLength]; });
        this.sim = module._web_create(...parts, put(pack.section('heights')), g.nx, g.nz, put(new Float32Array([g.minX, g.minZ, g.cell, g.base, g.step])), put(new Float32Array(start)), startIndex, car, equipment);
        held.forEach(p => module._free(p));
        if (!this.sim) throw new Error(this.error());
        this.statePtr = module._web_state(this.sim) >> 2; this.pack = pack; this.car = car;
        const info = module._malloc(24); const known = module._web_field_info(this.sim, info) > 0; // nothing is written for a stage without one
        this.field = known ? [...module.HEAPF32.subarray(info >> 2, (info >> 2) + 6)] : [0, 0, 0, 0, 0, 0]; module._free(info);
        this.pageCapacity = 256; this.pageIds = module._malloc(this.pageCapacity * 8); this.pageData = module._malloc(this.pageCapacity * PAGE * PAGE * 2);
        this.heard = module._malloc(29 * 4); this.felt = module._malloc(8); this.lock = 0;
        this.scratch = module._malloc(this.scratchBytes = 4 << 20);
    }
    // The service menu's choices, applied by rebuilding the car and restarting the run. sheet: setup JSON text, ''
    // for the bare preset, or left out for the stage's own. tyres: compound 0 to 5, -1 the car's kit, or left
    // out for the kit, with snow tyres on snow. conditions: 0 dry, 1 wet, 2 mixed, 3 snow.
    service({ car = this.car, sheet, tyres, conditions = 0 }) {
        const m = this.m, text = bytes => { const p = m._malloc(bytes.length + 1); m.HEAPU8.set(bytes, p); m.HEAPU8[p + bytes.length] = 0; return p; }, has = name => name in this.pack.meta.sections;
        const setup = text(sheet === undefined ? has('setup') ? this.pack.section('setup') : new Uint8Array() : new TextEncoder().encode(sheet)), winter = conditions > 1 ? this.pack.section('surface') : null, surface = winter ? text(winter) : 0;
        const ok = m._web_service(this.sim, car, setup, tyres ?? (conditions === 3 ? 3 : -1), conditions, surface, winter?.length ?? 0); m._free(setup); if (surface) m._free(surface); this.check(ok); this.car = car;
    }
    // true: the front wheels follow the input at once; false: through a driver's arms and the rack, 75 ms later.
    direct(on) { this.m._web_direct(this.sim, +on); }
    // Who shifts: 0 the core's automatic, 1 the browser's, by road speed, 2 the driver.
    gearbox(mode, rpm = 7400) { this.gears = this.m._web_gearbox(this.sim, mode, rpm); this.check(this.gears); }
    // Torque for a wheel's motor, -1 to 1, positive to the right (Bridge.cpp). lock: the car's own steering wheel, lock to lock in degrees.
    force(most, gain, effects) { const f = this.m._web_force(this.sim, most, gain, +effects, this.felt), at = this.felt >> 2; this.lock = this.m.HEAPF32[at]; this.grounded = this.m.HEAPF32[at + 1]; return f; }
    error() { return this.m.UTF8ToString(this.m._web_error()); }
    check(ok) { if (!ok) throw new Error(this.error()); }
    // Views are fetched on each read: the heap can move when it grows.
    // shown: what a replay (replay.js) puts in the simulator's place, { state, audio, pebbles() }. threw: called with every batch of stones.
    get state() { return this.shown ? this.shown.state : this.m.HEAPF32.subarray(this.statePtr, this.statePtr + 208); }
    step(ticks, steer, throttle, brake, handbrake = 0, gear = AUTO_GEAR) { this.check(this.m._web_step(this.sim, ticks, steer, throttle, brake, handbrake, gear)); }
    // A step between two pictures: knocks and stones since the last picture stay readable, as each step reports only its own.
    stepMore(...inputs) { const { impact: i, gravel: g } = STATE, before = this.state, [hit, stones, energy] = [before[i], before[g + 1], before[g + 2]]; this.step(...inputs); const s = this.state; s[i] = Math.max(s[i], hit); s[g + 1] += stones; s[g + 2] = Math.max(s[g + 2], energy); }
    // Engine and tyres for the sound: rpm, load, throttle, boost, speed, gear, shifting, limiter, volume, then for each
    // wheel its surface, rolling speed, slip speed, load and suspension speed.
    get audio() { if (this.shown) return this.shown.audio.slice(); this.check(this.m._web_audio(this.sim, this.heard) === 29); return this.m.HEAPF32.slice(this.heard >> 2, (this.heard >> 2) + 29); }
    restart() { this.check(this.m._web_restart(this.sim)); }
    recover(p, f) { this.check(this.m._web_recover(this.sim, p[0], p[1], p[2], f[0], f[1])); }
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
