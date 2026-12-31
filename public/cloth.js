// Turns a ready-made garment shape into cloth on a body: refines the mesh, lets it settle under gravity against the
// body and whatever is worn beneath it, and works out what it hides. Lengths are metres. No drawing in here.
import { normals } from './body.js';

/* ---------- mesh: smoothing (Catmull-Clark) kept as weights, so any body reuses it ---------- */

function refineOnce(m) {
  const { fv, fuv, nv, nt } = m, nf = fv.length / 4, edge = new Map(), eds = [], tEdge = new Map(), tEds = [];
  const quad = f => (fv[f * 4 + 3] === fv[f * 4] ? 3 : 4);
  const E = (a, b, f) => { const k = a < b ? a * 65536 + b : b * 65536 + a; let i = edge.get(k); if (i === undefined) { i = eds.length; edge.set(k, i); eds.push({ a, b, f: [] }); } if (f >= 0) eds[i].f.push(f); return i; };
  const TE = (a, b) => { const k = a < b ? a * 65536 + b : b * 65536 + a; let i = tEdge.get(k); if (i === undefined) { i = tEds.length; tEdge.set(k, i); tEds.push([a, b]); } return i; };
  for (let f = 0; f < nf; f++) { const n = quad(f); for (let k = 0; k < n; k++) { E(fv[f * 4 + k], fv[f * 4 + (k + 1) % n], f); TE(fuv[f * 4 + k], fuv[f * 4 + (k + 1) % n]); } }
  const rows = [], trows = [], mix = (r, o, w) => { for (const [i, x] of o) r.set(i, (r.get(i) || 0) + x * w); return r; };
  const one = i => new Map([[i, 1]]);
  const fRow = f => { const n = quad(f), r = new Map(); for (let k = 0; k < n; k++) mix(r, one(fv[f * 4 + k]), 1 / n); return r; };
  const fRows = Array.from({ length: nf }, (_, f) => fRow(f));
  const vf = Array.from({ length: nv }, () => []), ve = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) for (let k = 0; k < quad(f); k++) vf[fv[f * 4 + k]].push(f);
  eds.forEach((e, i) => { ve[e.a].push(i); ve[e.b].push(i); });
  for (let v = 0; v < nv; v++) {
    const open = ve[v].filter(e => eds[e].f.length === 1), r = new Map(), n = vf[v].length;
    if (open.length) { mix(r, one(v), open.length === 2 ? 0.75 : 1); if (open.length === 2) for (const e of open) mix(r, one(eds[e].a === v ? eds[e].b : eds[e].a), 0.125); }
    else { mix(r, one(v), (n - 3) / n); for (const f of vf[v]) mix(r, fRows[f], 1 / n / n); for (const e of ve[v]) { mix(r, one(eds[e].a), 1 / ve[v].length / n); mix(r, one(eds[e].b), 1 / ve[v].length / n); } }
    rows.push(r);
  }
  eds.forEach(e => { const r = new Map(); if (e.f.length === 2) { mix(r, one(e.a), 0.25); mix(r, one(e.b), 0.25); mix(r, fRows[e.f[0]], 0.25); mix(r, fRows[e.f[1]], 0.25); } else { mix(r, one(e.a), 0.5); mix(r, one(e.b), 0.5); } rows.push(r); });
  fRows.forEach(r => rows.push(r));
  for (let t = 0; t < nt; t++) trows.push(one(t));
  tEds.forEach(([a, b]) => trows.push(new Map([[a, 0.5], [b, 0.5]])));
  const F = [], T = [], ne = eds.length, te = tEds.length;
  for (let f = 0; f < nf; f++) {
    const n = quad(f), r = new Map(); for (let k = 0; k < n; k++) mix(r, one(fuv[f * 4 + k]), 1 / n); trows.push(r);
    for (let k = 0; k < n; k++) {
      const a = fv[f * 4 + k], b = fv[f * 4 + (k + 1) % n], z = fv[f * 4 + (k + n - 1) % n], ta = fuv[f * 4 + k], tb = fuv[f * 4 + (k + 1) % n], tz = fuv[f * 4 + (k + n - 1) % n];
      F.push(a, nv + E(a, b, -1), nv + ne + f, nv + E(z, a, -1)); T.push(ta, nt + TE(ta, tb), nt + te + f, nt + TE(tz, ta));
    }
  }
  const csr = R => { const o = new Uint32Array(R.length + 1), i = [], w = []; R.forEach((r, k) => { for (const [a, x] of r) { i.push(a); w.push(x); } o[k + 1] = i.length; }); return { o, i: Uint16Array.from(i), w: Float32Array.from(w), n: R.length }; };
  return { fv: Uint16Array.from(F), fuv: Uint16Array.from(T), nv: rows.length, nt: trows.length, S: csr(rows), St: csr(trows) };
}
export function spread(S, a, dim) {
  const out = new Float32Array(S.n * dim);
  for (let r = 0; r < S.n; r++) for (let j = S.o[r]; j < S.o[r + 1]; j++) for (let k = 0; k < dim; k++) out[r * dim + k] += S.w[j] * a[S.i[j] * dim + k];
  return out;
}

// px: the opened pack. Adds the finer mesh, its edges and how far each point is from an open hem.
export function openGarment(px, levels) {
  let m = { fv: px.fv, fuv: px.fuv, nv: px.n, nt: px.uv.length / 2 }; const steps = [];
  let uv = px.uv, pat = px.pat, base = px.base;
  for (let i = 0; i < levels; i++) { m = refineOnce(m); steps.push(m.S); uv = spread(m.St, uv, 2); pat = spread(m.St, pat, 2); base = spread(m.S, base, 3); }
  const g = { px, steps, fv: m.fv, fuv: m.fuv, n: m.nv, uv, pat, base };
  const seen = new Map(), nb = Array.from({ length: g.n }, () => new Set());
  for (let f = 0; f < g.fv.length; f += 4) { const n = g.fv[f + 3] === g.fv[f] ? 3 : 4; for (let k = 0; k < n; k++) { const a = g.fv[f + k], b = g.fv[f + (k + 1) % n], q = a < b ? a * 65536 + b : b * 65536 + a; seen.set(q, (seen.get(q) || 0) + 1); nb[a].add(b); nb[b].add(a); } }
  const link = [], kind = []; g.open = new Uint8Array(g.n);
  for (const [q, c] of seen) { const a = Math.floor(q / 65536), b = q % 65536; link.push(a, b); kind.push(0); if (c === 1) g.open[a] = g.open[b] = 1; }
  for (let f = 0; f < g.fv.length; f += 4) if (g.fv[f + 3] !== g.fv[f]) { link.push(g.fv[f], g.fv[f + 2], g.fv[f + 1], g.fv[f + 3]); kind.push(1, 1); }
  g.nb = nb.map(s => [...s]);
  // straight runs across a point resist folding
  for (let v = 0; v < g.n; v++) if (g.nb[v].length === 4) {
    const N = g.nb[v], opp = new Set(); for (const a of N) { if (opp.has(a)) continue; const shared = new Set(g.nb[a]); const o = N.find(b => b !== a && !opp.has(b) && ![...g.nb[b]].some(x => x !== v && shared.has(x))); if (o !== undefined) { link.push(a, o); kind.push(2); opp.add(a).add(o); } }
  }
  g.link = Uint16Array.from(link); g.kind = Uint8Array.from(kind);
  return g;
}
export const refined = (g, pos) => g.steps.reduce((p, S) => spread(S, p, 3), pos);

/* ---------- finding the nearest surface ---------- */

const CELL = 0.036, key = (x, y, z) => ((x + 64) * 4096 + (y + 64)) * 256 + (z + 64);
// pts: positions + normals, optional limb group and distance to the nearest hem
export function surface(pos, nor, group, edge, skip) {
  const cells = new Map(), n = pos.length / 3;
  for (let i = 0; i < n; i++) { if (skip && skip[i]) continue; const k = key(Math.floor(pos[i * 3] / CELL), Math.floor(pos[i * 3 + 1] / CELL), Math.floor(pos[i * 3 + 2] / CELL)); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i); }
  return { pos, nor, group, edge, cells };
}
const cand = new Int32Array(4096), cd = new Float32Array(4096);
function gather(S, x, y, z, ok) {
  const X = Math.floor(x / CELL), Y = Math.floor(y / CELL), Z = Math.floor(z / CELL); let n = 0;
  for (let a = X - 1; a <= X + 1; a++) for (let b = Y - 1; b <= Y + 1; b++) for (let c = Z - 1; c <= Z + 1; c++) { const l = S.cells.get(key(a, b, c)); if (l) for (const i of l) { if (!(ok >> S.group[i] & 1) || n > 4095) continue; const dx = x - S.pos[i * 3], dy = y - S.pos[i * 3 + 1], dz = z - S.pos[i * 3 + 2]; cand[n] = i; cd[n++] = dx * dx + dy * dy + dz * dz; } }
  return n;
}
const out = new Float32Array(5);
// smooth plane under a point: out = normal(3), signed distance, sideways distance to the nearest sample
function plane(S, x, y, z, ok) {
  const n = gather(S, x, y, z, ok); if (!n) return false;
  let m = 1e9, mi = 0; for (let i = 0; i < n; i++) if (cd[i] < m) { m = cd[i]; mi = cand[i]; }
  let W = 0, d = 0, nx = 0, ny = 0, nz = 0; const h = 1 / 0.00016, bx = S.nor[mi * 3], by = S.nor[mi * 3 + 1], bz = S.nor[mi * 3 + 2];
  for (let i = 0; i < n; i++) { const e = (cd[i] - m) * h; if (e > 6) continue; const j = cand[i] * 3, a = S.nor[j], b = S.nor[j + 1], c = S.nor[j + 2]; if (a * bx + b * by + c * bz < 0.2) continue; const w = Math.exp(-e); W += w; nx += w * a; ny += w * b; nz += w * c; d += w * ((x - S.pos[j]) * a + (y - S.pos[j + 1]) * b + (z - S.pos[j + 2]) * c); }
  const l = Math.hypot(nx, ny, nz) || 1; out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; out[3] = d / W; out[4] = Math.sqrt(Math.max(0, m - out[3] * out[3])); return true;
}

/* ---------- limbs: a sleeve must only feel its own arm, a leg its own leg ---------- */

export function limbs(B) {
  return B.limbOf ??= B.bones.map(b => { const s = b.name.endsWith('.L') ? 0 : 1; return /upperarm|lowerarm|wrist|finger|metacarpal/.test(b.name) ? 1 + s : /upperleg|lowerleg|foot|toe/.test(b.name) ? 3 + s : 0; });
}
export function groups(B, wi, wv, n) {
  const L = limbs(B), main = new Uint8Array(n), ok = new Uint8Array(n);
  for (let v = 0; v < n; v++) { const w = [0, 0, 0, 0, 0]; for (let k = 0; k < 4; k++) w[L[wi[v * 4 + k]]] += wv[v * 4 + k]; let b = 0; for (let g = 1; g < 5; g++) if (w[g] > w[b]) b = g; main[v] = b; for (let g = 0; g < 5; g++) if (w[g] > (g ? 0.06 : 0.02) || g === b) ok[v] |= 1 << g; if (b > 2 || w[3] + w[4] > 0.3) ok[v] |= 1; }
  return { main, ok };
}

/* ---------- settling ---------- */

// posed: garment on the posed body; flat: same garment before posing (its true size). under: surfaces it must stay outside.
// o: gap, ease (extra cloth), loose (how far it may travel, m), hold(y01)->0..1 keeps waistbands and collars in place
export function settle(g, posed, flat, ok, unders, o) {
  const n = g.n, x = Float32Array.from(posed), nl = g.kind.length, L = new Float32Array(nl), K = [1, 0.35, o.bend ?? 0.12];
  for (let i = 0; i < nl; i++) { const a = g.link[i * 2] * 3, b = g.link[i * 2 + 1] * 3; L[i] = Math.hypot(flat[a] - flat[b], flat[a + 1] - flat[b + 1], flat[a + 2] - flat[b + 2]) * (o.ease || 1); }
  const N = unders.length, pl = new Float32Array(n * N * 4), on = new Uint8Array(n * N);
  const scan = () => { for (let u = 0; u < N; u++) { const S = unders[u], gap = o.gap; for (let v = 0; v < n; v++) { const q = u * n + v; on[q] = 0; const X = x[v * 3], Y = x[v * 3 + 1], Z = x[v * 3 + 2]; if (!plane(S, X, Y, Z, ok[v]) || (S.edge && out[4] > 0.014)) continue; if (out[3] < -0.06) continue; on[q] = 1; pl[q * 4] = out[0]; pl[q * 4 + 1] = out[1]; pl[q * 4 + 2] = out[2]; pl[q * 4 + 3] = out[0] * X + out[1] * Y + out[2] * Z - out[3] + gap; } } };
  const push = (rub, p) => { for (let u = 0; u < N; u++) for (let v = 0; v < n; v++) { const q = u * n + v; if (!on[q]) continue; const a = v * 3, d = pl[q * 4] * x[a] + pl[q * 4 + 1] * x[a + 1] + pl[q * 4 + 2] * x[a + 2] - pl[q * 4 + 3]; if (d < 0) { x[a] -= pl[q * 4] * d; x[a + 1] -= pl[q * 4 + 1] * d; x[a + 2] -= pl[q * 4 + 2] * d; if (p) for (let k = 0; k < 3; k++) p[a + k] += (x[a + k] - p[a + k]) * rub; } } };
  // first clear whatever is underneath, spreading each push to its neighbours so the cloth stays smooth
  for (let it = 0; it < 5; it++) { scan(); const b = x.slice(); push(0); const D = new Float32Array(n); let any = false; for (let v = 0; v < n; v++) { D[v] = Math.hypot(x[v * 3] - b[v * 3], x[v * 3 + 1] - b[v * 3 + 1], x[v * 3 + 2] - b[v * 3 + 2]); if (D[v] > 0.0005) any = true; } if (!any) break;
    const mv = x.map((q, i) => q - b[i]); for (let s = 0; s < 3; s++) { const c = mv.slice(); for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) { let t = 0; for (const j of g.nb[v]) t += c[j * 3 + k]; t /= g.nb[v].length || 1; if (Math.abs(t) > Math.abs(c[v * 3 + k])) mv[v * 3 + k] = t; } } for (let i = 0; i < x.length; i++) x[i] = b[i] + mv[i]; }
  // bring padded-out shoulders down onto the body: lowering the arms would otherwise leave them puffed
  if (o.snug) { const W = new Float32Array(n), T = o.snug, m = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { W[v] = o.shoulder(g.base[v * 3], g.base[v * 3 + 1]); if (!W[v]) continue; if (!plane(unders[0], x[v * 3], x[v * 3 + 1], x[v * 3 + 2], ok[v])) continue; const d = Math.max(0, out[3] - T) * W[v]; for (let k = 0; k < 3; k++) m[v * 3 + k] = -out[k] * d; }
    for (let s = 0; s < 6; s++) { const c = m.slice(); for (let v = 0; v < n; v++) if (W[v]) for (let k = 0; k < 3; k++) { let t = 0; for (const j of g.nb[v]) t += c[j * 3 + k]; m[v * 3 + k] = c[v * 3 + k] * 0.5 + t / g.nb[v].length * 0.5; } }
    for (let i = 0; i < n * 3; i++) x[i] += m[i]; scan(); push(0);
    for (let i = 0; i < nl; i++) { const a = g.link[i * 2], b = g.link[i * 2 + 1], w = Math.min(1, 1.6 * Math.max(W[a], W[b])); if (w) L[i] += (Math.min(L[i], Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2])) - L[i]) * w; } }
  // where the pose crumples the cloth hard, as under the arms, ease the tangle out
  { const r = new Float32Array(n), c = new Uint8Array(n); for (let i = 0; i < nl; i++) { if (g.kind[i] > 1 || !L[i]) continue; const a = g.link[i * 2], b = g.link[i * 2 + 1], q = Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]) / L[i]; r[a] += Math.abs(q - 1); r[b] += Math.abs(q - 1); c[a]++; c[b]++; }
    let W = r.map((q, v) => { const X = Math.abs(g.base[v * 3]), Y = g.base[v * 3 + 1]; return X > 1.2 && X < 2.7 && Y > 3.2 && Y < 5 && !g.open[v] ? Math.min(1, Math.max(0, (q / (c[v] || 1) - 0.18) * 4)) : o.crotch && X < 0.55 && Y > -1.3 && Y < 0 ? 0.9 : 0; });
    for (let s = 0; s < 3; s++) { const k = W.slice(); for (let v = 0; v < n; v++) for (const j of g.nb[v]) W[v] = Math.max(W[v], k[j] * 0.85); }
    if (o.big !== undefined) { const hd = hemDistance(g, posed); W = W.map((q, v) => q * Math.min(1, hd[v] / 0.05) * Math.min(1, Math.max(0, (2.9 - Math.abs(g.base[v * 3])) / 0.8))); }
    for (let s = 0; s < 14; s++) { const k = x.slice(); for (let v = 0; v < n; v++) if (W[v] > 0.02 && !g.open[v]) for (let d = 0; d < 3; d++) { let t = 0; for (const j of g.nb[v]) t += k[j * 3 + d]; x[v * 3 + d] += (t / g.nb[v].length - x[v * 3 + d]) * 0.6 * W[v]; } }
    scan(); push(0);
    for (let i = 0; i < nl; i++) { const a = g.link[i * 2], b = g.link[i * 2 + 1], w = Math.min(W[a], W[b]); if (w > 0.02) L[i] += (Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]) - L[i]) * w; } }
  // cloth bridges the chest rather than tracing it
  { const Z = [], hd = hemDistance(g, posed), inZ = new Uint8Array(n); for (let v = 0; v < n; v++) { const y = g.base[v * 3 + 1]; if (hd[v] > 0.02 && y > 3.1 && y < 4.8 && g.base[v * 3 + 2] > 0.35 && Math.abs(g.base[v * 3]) < 1.7 && !g.open[v]) { Z.push(v); inZ[v] = 1; } }
    for (let r = 0; r < (o.big ? 12 : 24); r++) { const c = x.slice(); for (const v of Z) for (let k = 0; k < 3; k++) { let t = 0; for (const j of g.nb[v]) t += c[j * 3 + k]; x[v * 3 + k] = c[v * 3 + k] * 0.4 + t / g.nb[v].length * 0.6; } if (r % 6 === 5) { scan(); push(0); } }
    if (!o.big) for (let i = 0; i < nl; i++) { const a = g.link[i * 2], b = g.link[i * 2 + 1]; if (inZ[a] && inZ[b]) L[i] = Math.min(L[i], Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2])); } }
  const home = x.slice(), p = x.slice(), free = new Float32Array(n);
  for (let v = 0; v < n; v++) free[v] = o.loose * o.free(g.base[v * 3], g.base[v * 3 + 1], g.base[v * 3 + 2]);
  const steps = o.steps ?? 60, dt2 = 9.8 / 3600 * (o.fall ?? 1);
  for (let s = 0; s < steps && o.loose > 0; s++) {
    const damp = s > steps - 12 ? 0.8 : 0.95;
    for (let i = 0; i < n * 3; i++) { const v = (x[i] - p[i]) * damp; p[i] = x[i]; x[i] += v - (i % 3 === 1 ? dt2 : 0); }
    if (s % 6 === 0) scan();
    for (let r = 0; r < 4; r++) {
      const back = r & 1;
      for (let j = 0; j < nl; j++) { const i = back ? nl - 1 - j : j, a = g.link[i * 2] * 3, b = g.link[i * 2 + 1] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, k = g.kind[i]; const e = (d - L[i]) / d * 0.5 * (k ? K[k] : d < L[i] ? 0.6 : 1);
        x[a] += dx * e; x[a + 1] += dy * e; x[a + 2] += dz * e; x[b] -= dx * e; x[b + 1] -= dy * e; x[b + 2] -= dz * e; }
      for (let v = 0; v < n; v++) { const a = v * 3, dx = x[a] - home[a], dy = x[a + 1] - home[a + 1], dz = x[a + 2] - home[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > free[v]) { const f = free[v] / d; x[a] = home[a] + dx * f; x[a + 1] = home[a + 1] + dy * f; x[a + 2] = home[a + 2] + dz * f; } }
      push(o.rub ?? 0.35, p);
      if (o.floor !== undefined) for (let i = 1; i < n * 3; i += 3) if (x[i] < o.floor) { x[i] = o.floor; p[i] = o.floor; }
    }
  }
  // a trouser hem that lands on a shoe keeps a clean edge
  if (o.cuff) { const hd = hemDistance(g, flat, null, 0.12), W = hd.map((d, v) => (g.base[v * 3 + 1] < -5 ? Math.min(1, (0.12 - d) / 0.05) : 0));
    for (let r = 0; r < 30; r++) { const c = x.slice(); for (let v = 0; v < n; v++) { if (!(W[v] > 0)) continue; let q = 0, t = [0, 0, 0]; for (const j of g.nb[v]) { if (g.open[v] && !g.open[j]) continue; q++; for (let k = 0; k < 3; k++) t[k] += c[j * 3 + k]; } if (q > 1) for (let k = 0; k < 3; k++) x[v * 3 + k] += (t[k] / q - c[v * 3 + k]) * 0.55 * W[v]; } if (r % 10 === 9) { scan(); push(0); } } }
  for (let i = 0; i < 3; i++) { scan(); push(0); }
  return x;
}

/* ---------- what is hidden ---------- */

// `closed` marks slits, such as a jacket's back vent, that should not count as an edge
export function hemDistance(g, pos, closed, cap = 0.08) {
  const d = new Float32Array(g.n).fill(cap); for (let v = 0; v < g.n; v++) if (g.open[v] && !(closed && closed(g.base[v * 3], g.base[v * 3 + 1], g.base[v * 3 + 2]))) d[v] = 0;
  for (let it = 0; it < 24; it++) { let ch = false; for (let i = 0; i < g.kind.length; i++) { if (g.kind[i] > 1) continue; const a = g.link[i * 2], b = g.link[i * 2 + 1], l = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]); if (d[a] + l < d[b]) { d[b] = d[a] + l; ch = true; } else if (d[b] + l < d[a]) { d[a] = d[b] + l; ch = true; } } if (!ch) break; }
  return d;
}
// for every inner point, how far inside the outer garment it lies (0 = at its hem or not covered)
export function covered(pos, nor, main, outer, into, reach = 0.012) {
  const n = pos.length / 3;
  for (let v = 0; v < n; v++) {
    const a = v * 3, x = pos[a], y = pos[a + 1], z = pos[a + 2], c = gather(outer, x, y, z, 31); let best = 1e9, bi = -1, bu = 0;
    for (let i = 0; i < c; i++) { const j = cand[i] * 3, up = (outer.pos[j] - x) * nor[a] + (outer.pos[j + 1] - y) * nor[a + 1] + (outer.pos[j + 2] - z) * nor[a + 2]; if (up < -reach) continue; if (nor[a] * outer.nor[j] + nor[a + 1] * outer.nor[j + 1] + nor[a + 2] * outer.nor[j + 2] < 0) continue; if (!(outer.ok[cand[i]] >> main[v] & 1)) continue; const l = Math.sqrt(Math.max(0, cd[i] - up * up)) + Math.abs(up) * 0.25; if (l < best) { best = l; bi = cand[i]; bu = up; } }
    // a wide opening shows more of what is inside it
    if (bi >= 0 && best < 0.022) into[v] = Math.max(into[v], outer.edge[bi] - best * 0.8 - Math.max(0, bu - 0.008) * 1.6);
  }
  return into;
}
export { normals };
