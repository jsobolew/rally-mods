// How far a place is from the road as it is drawn, so nothing is put on it. The surveyed centre line is no measure of
// that: the road is wider in places and leaves the line in bends.
const COLS = 25, CELL = 16, FAR = 14;
export class RoadSpace {
    constructor(meshes) {
        const q = this.quads = [], cells = this.cells = new Map();
        for (const { vertices: v } of meshes.filter(m => m.layer === 0)) {
            const rows = v.length / 6 / COLS, at = (j, k) => { const i = (j * COLS + k) * 6; return [-v[i], v[i + 2], v[i + 1]]; };
            for (let j = 0; j + 1 < rows;) {
                let n = j + 1; const [ax, az, y] = at(j, 0), [bx, bz] = at(j, COLS - 1); // about two metres of road at a time
                while (n + 1 < rows && Math.max(Math.hypot(at(n, 0)[0] - ax, at(n, 0)[1] - az), Math.hypot(at(n, COLS - 1)[0] - bx, at(n, COLS - 1)[1] - bz)) < 1.6) n++;
                const [cx, cz] = at(n, COLS - 1), [dx, dz] = at(n, 0), id = q.length; q.push([ax, az, bx, bz, cx, cz, dx, dz, y]); j = n;
                const x0 = Math.floor((Math.min(ax, bx, cx, dx) - FAR) / CELL), x1 = Math.floor((Math.max(ax, bx, cx, dx) + FAR) / CELL), z0 = Math.floor((Math.min(az, bz, cz, dz) - FAR) / CELL), z1 = Math.floor((Math.max(az, bz, cz, dz) + FAR) / CELL);
                for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = a * 65536 + b; (cells.get(k) ?? cells.set(k, []).get(k)).push(id); }
            }
        }
    }
    // Metres from the road's edge: negative on the road, FAR where there is no road near.
    out(x, z) {
        let inside = 0, near = FAR; this.level = null; // the road's height at the nearest edge
        for (const id of this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []) {
            const q = this.quads[id]; let sign = 0, within = true;
            for (let i = 0; i < 8; i += 2) { const n = (i + 2) % 8, c = (q[n] - q[i]) * (z - q[i + 1]) - (q[n + 1] - q[i + 1]) * (x - q[i]); if (c) { if (sign && c * sign < 0) within = false; sign ||= c; } }
            const left = segment(x, z, q[0], q[1], q[6], q[7]), right = segment(x, z, q[2], q[3], q[4], q[5]), side = Math.min(left, right);
            if (within) inside = Math.max(inside, side); const d = within ? 0 : Math.min(side, segment(x, z, q[0], q[1], q[2], q[3]), segment(x, z, q[4], q[5], q[6], q[7])); if (d < near || within) { near = d; this.level = q[8]; }
        }
        return inside ? -inside : near;
    }
    // The nearest place at least `room` metres off the road, or null when that is further than `most` away.
    clear(x, z, room, most = 3) {
        let px = x, pz = z;
        for (let i = 0; i < 8; i++) {
            const d = this.out(px, pz); if (d >= room - .01) return Math.hypot(px - x, pz - z) <= most ? [px, pz] : null;
            const e = .25; let gx = this.out(px + e, pz) - this.out(px - e, pz), gz = this.out(px, pz + e) - this.out(px, pz - e); const l = Math.hypot(gx, gz); if (l < 1e-4) return null;
            px += gx / l * (room - d + .03); pz += gz / l * (room - d + .03);
        }
        return null;
    }
}
function segment(x, z, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); }
