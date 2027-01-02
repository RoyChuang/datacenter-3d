// Paths for people over a map of cells they can stand in
export class Nav {
  constructor({ nx, nz, cell, x, z }, open) {
    Object.assign(this, { nx, nz, cell, x, z, open });
    const n = nx * nz;
    this.nearest = new Int32Array(n).fill(-1); // every cell knows the closest one to stand in
    let ring = []; for (let i = 0; i < n; i++) if (open[i]) { this.nearest[i] = i; ring.push(i); }
    while (ring.length) { const next = []; for (const c of ring) for (const d of this.around(c)) if (this.nearest[d] < 0) { this.nearest[d] = this.nearest[c]; next.push(d); } ring = next; }
    this.cost = new Float32Array(n); this.from = new Int32Array(n); this.mark = new Uint32Array(n); this.run = 0;
  }

  around(c) { const i = c % this.nx, r = []; if (i) r.push(c - 1); if (i < this.nx - 1) r.push(c + 1); if (c >= this.nx) r.push(c - this.nx); if (c < this.nx * (this.nz - 1)) r.push(c + this.nx); return r; }
  at(x, z) { const c = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v / this.cell))); return c(z - this.z, this.nz) * this.nx + c(x - this.x, this.nx); }
  point(c) { return { x: this.x + ((c % this.nx) + 0.5) * this.cell, z: this.z + (Math.floor(c / this.nx) + 0.5) * this.cell }; }
  stand(x, z) { return this.point(this.nearest[this.at(x, z)]); } // the closest place to stand
  free(x, z) { return this.open[this.at(x, z)] === 1; }
  clear(a, b) { const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / (this.cell * 0.5)); for (let i = 1; i < n; i++) if (!this.free(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false; return true; }

  spots(p, step) { return this.all ??= this.posts(p, step); } // the same for everybody

  // Places all over the floor, about `step` m apart, that can be walked to from p
  posts(p, step) {
    const start = this.nearest[this.at(p.x, p.z)], seen = new Uint8Array(this.open.length), list = []; seen[start] = 1;
    for (let ring = [start]; ring.length;) { const next = []; for (const c of ring) for (const d of this.around(c)) if (this.open[d] && !seen[d]) { seen[d] = 1; next.push(d); } ring = next; }
    for (let z = this.z + step / 2; z < this.z + this.nz * this.cell; z += step) for (let x = this.x + step / 2; x < this.x + this.nx * this.cell; x += step) { const c = this.nearest[this.at(x, z)], s = this.point(c); if (seen[c] && !list.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < step / 2)) list.push(s); }
    return list;
  }

  // Corner points from a to b, without a itself; [] if there is no way
  path(a, b) {
    const { nx, open, cost, from, mark } = this, start = this.nearest[this.at(a.x, a.z)], goal = this.nearest[this.at(b.x, b.z)], run = ++this.run;
    if (start === goal) return [this.point(goal)];
    const gx = goal % nx, gz = Math.floor(goal / nx), far = (c) => { const dx = Math.abs((c % nx) - gx), dz = Math.abs(Math.floor(c / nx) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const heap = [[far(start), start]], up = (e) => { let i = heap.push(e) - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= e[0]) break; heap[i] = heap[q]; i = q; } heap[i] = e; };
    const down = () => { const top = heap[0], e = heap.pop(); if (!heap.length) return top; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= e[0]) break; heap[i] = heap[k]; i = k; } heap[i] = e; return top; };
    cost[start] = 0; from[start] = -1; mark[start] = run;
    while (heap.length) {
      const [f, c] = down();
      if (c === goal) break;
      if (f > cost[c] + far(c) + 1e-3) continue;
      const i = c % nx;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || i + dx < 0 || i + dx >= nx) continue;
        const d = c + dx + dz * nx;
        if (!open[d] || (dx && dz && (!open[c + dx] || !open[c + dz * nx]))) continue;
        const g = cost[c] + (dx && dz ? 1.414 : 1);
        if (mark[d] === run && cost[d] <= g) continue;
        mark[d] = run; cost[d] = g; from[d] = c; up([g + far(d), d]);
      }
    }
    if (mark[goal] !== run) return [];
    const cells = []; for (let c = goal; c >= 0; c = from[c]) cells.push(this.point(c));
    cells.reverse();
    const out = []; let here = { x: a.x, z: a.z };
    for (let i = 1; i < cells.length; i++) if (i === cells.length - 1 || !this.clear(here, cells[i + 1])) { out.push(cells[i]); here = cells[i]; }
    return out;
  }
}
