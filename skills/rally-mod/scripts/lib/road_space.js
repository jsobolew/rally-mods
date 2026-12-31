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
            const q = this.quads[id], within = inQuad(q, x, z);
            const left = segment(x, z, q[0], q[1], q[6], q[7]), right = segment(x, z, q[2], q[3], q[4], q[5]), side = Math.min(left, right);
            if (within) inside = Math.max(inside, side); const d = within ? 0 : Math.min(side, segment(x, z, q[0], q[1], q[2], q[3]), segment(x, z, q[4], q[5], q[6], q[7])); if (d < near || within) { near = d; this.level = q[8]; }
        }
        return inside ? -inside : near;
    }
    // For the ground's own triangles, which run on under the road: 4 at the edge, more on the road, less beside it, and 0
    // from four metres away. Straight between two corners, so the line where it is 4 is the edge itself.
    margins(pos) {
        // Most of the ground is nowhere near: one look at each cell under it is enough to know.
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
        const near = new Float32Array(pos.length / 3), S = 6, R = 4, fine = this.fine ??= this.sort(S, R); let any = false;
        for (let a = Math.floor(x0 / S); a <= Math.floor(x1 / S) && !any; a++) for (let b = Math.floor(z0 / S); b <= Math.floor(z1 / S); b++) if (fine.has(a * 65536 + b)) { any = true; break; }
        if (!any) return null;
        for (let i = 0; i < near.length; i++) {
            const x = pos[i * 3], z = pos[i * 3 + 2], list = fine.get(Math.floor(x / S) * 65536 + Math.floor(z / S)); if (!list) continue; let on = 0, off = R;
            for (const id of list) {
                const q = this.quads[id], side = Math.min(segment(x, z, q[0], q[1], q[6], q[7]), segment(x, z, q[2], q[3], q[4], q[5]));
                if (inQuad(q, x, z)) on = Math.max(on, side); else off = Math.min(off, side);
            }
            near[i] = R + (on ? Math.min(on, R) : -off);
        }
        return near;
    }
    sort(size, reach) {
        const cells = new Map(); this.quads.forEach((q, id) => {
            const x0 = Math.floor((Math.min(q[0], q[2], q[4], q[6]) - reach) / size), x1 = Math.floor((Math.max(q[0], q[2], q[4], q[6]) + reach) / size), z0 = Math.floor((Math.min(q[1], q[3], q[5], q[7]) - reach) / size), z1 = Math.floor((Math.max(q[1], q[3], q[5], q[7]) + reach) / size);
            for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = a * 65536 + b; (cells.get(k) ?? cells.set(k, []).get(k)).push(id); }
        }); return cells;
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
// A footprint that overlaps the road (its survey and the road's differ by a metre or two) steps back as a whole.
export function offTheRoad(pts, space) {
    for (let pass = 0; pass < 4; pass++) {
        let worst = pass ? .5 : -1, // less than that only meets the ragged edge, and its wall is solid there
             at = null; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(p.distanceTo(q))); for (let k = 0; k < n; k++) { const x = p.x + (q.x - p.x) * k / n, z = p.y + (q.y - p.y) * k / n, d = space.out(x, z); if (d < worst) { worst = d; at = [x, z]; } } });
        const to = at && space.clear(at[0], at[1], .55, 5); if (!to) return; for (const p of pts) { p.x += to[0] - at[0]; p.y += to[1] - at[1]; }
    }
}
// In either of the two triangles a piece is drawn with. In a tight bend the road's inner edge runs backwards and the piece is
// folded, so its four sides say nothing about what is inside.
const inTriangle = (x, z, ax, az, bx, bz, cx, cz) => { const p = (bx - ax) * (z - az) - (bz - az) * (x - ax), q = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), r = (ax - cx) * (z - cz) - (az - cz) * (x - cx); return p >= 0 && q >= 0 && r >= 0 || p <= 0 && q <= 0 && r <= 0; };
const inQuad = (q, x, z) => inTriangle(x, z, q[0], q[1], q[2], q[3], q[6], q[7]) || inTriangle(x, z, q[2], q[3], q[4], q[5], q[6], q[7]);
function segment(x, z, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); }
