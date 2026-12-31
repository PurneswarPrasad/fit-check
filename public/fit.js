// Puts a photographed garment's own pixels on a 3D shape. Named points on the garment (where the neck, shoulder, armpit,
// cuff and hem are) are matched to the same places on the shape, and everything between them is stretched smoothly.
// "L" and "R" are the left and right of the picture. Shape lengths are decimetres on the unmorphed body.

export const POINTS = {
  top: { neckL: 'Neck, left', neckR: 'Neck, right', neckF: 'Bottom of the neck opening', tipL: 'Shoulder, left', tipR: 'Shoulder, right', pitL: 'Armpit, left', pitR: 'Armpit, right', elbowL: 'Elbow, left', elbowR: 'Elbow, right', cuffLo: 'Left sleeve end, outer', cuffLi: 'Left sleeve end, inner', cuffRo: 'Right sleeve end, outer', cuffRi: 'Right sleeve end, inner', hemL: 'Hem, left', hemM: 'Hem, middle', hemR: 'Hem, right' },
  legs: { waistL: 'Waist, left', waistR: 'Waist, right', crotch: 'Where the legs meet', hemLo: 'Left leg end, outer', hemLi: 'Left leg end, inner', hemRi: 'Right leg end, inner', hemRo: 'Right leg end, outer' },
  skirt: { waistL: 'Waist, left', waistR: 'Waist, right', hemL: 'Hem, left', hemM: 'Hem, middle', hemR: 'Hem, right' },
};
const NO_SLEEVES = ['dress_midi', 'dress_pleated'], KIND = { tee: 'top', tee_fitted: 'top', longsleeve: 'top', shirt: 'top', blouse: 'top', jacket: 'top', blazer: 'top', dress_shift: 'top', dress_midi: 'top', dress_pleated: 'top', jeans: 'legs', trousers: 'legs', shorts: 'legs', skirt: 'skirt', skirt_straight: 'skirt' };
export const kindOf = shape => KIND[shape] || null;
export const pointsFor = (shape, sleeveless) => { const k = kindOf(shape); if (!k) return []; return Object.keys(POINTS[k]).filter(n => !(k === 'top' && (sleeveless || NO_SLEEVES.includes(shape)) && /^(elbow|cuff)/.test(n))); };

const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mid = (p, q, t = 0.5) => [mix(p[0], q[0], t), mix(p[1], q[1], t)], dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), sub = (p, q) => [p[0] - q[0], p[1] - q[1]], dot = (p, q) => p[0] * q[0] + p[1] * q[1];

/* ---------- reading the outline in the photo ---------- */

// Fill in points nobody gave, so there is always a full set to start from. box: [l, t, r, b]. All in pixels.
export function complete(pts, shape, box, sleeveless) {
  const [l, t, r, b] = box, w = r - l, h = b - t, at = (x, y) => [l + w * x, t + h * y], P = {}, k = kindOf(shape), names = pointsFor(shape, sleeveless), has = n => Array.isArray(pts?.[n]) && pts[n].every(Number.isFinite), guess = [];
  const long = ['longsleeve', 'shirt', 'blouse', 'jacket', 'blazer'].includes(shape), D = k === 'top' ? { neckL: at(0.4, 0.02), neckR: at(0.6, 0.02), neckF: at(0.5, 0.1), tipL: at(0.22, 0.08), tipR: at(0.78, 0.08), pitL: at(0.24, 0.32), pitR: at(0.76, 0.32), hemL: at(0.22, 0.97), hemM: at(0.5, 0.98), hemR: at(0.78, 0.97), cuffLo: at(0, long ? 0.8 : 0.3), cuffLi: at(0.12, long ? 0.84 : 0.36), cuffRo: at(1, long ? 0.8 : 0.3), cuffRi: at(0.88, long ? 0.84 : 0.36) }
    : k === 'legs' ? { waistL: at(0.25, 0.01), waistR: at(0.75, 0.01), crotch: at(0.5, 0.35), hemLo: at(0.05, 0.98), hemLi: at(0.32, 0.98), hemRi: at(0.68, 0.98), hemRo: at(0.95, 0.98) } : { waistL: at(0.28, 0.01), waistR: at(0.72, 0.01), hemL: at(0.03, 0.96), hemM: at(0.5, 0.98), hemR: at(0.97, 0.96) };
  for (const n of names) if (has(n)) P[n] = pts[n].map(Number); else { guess.push(n); if (D[n]) P[n] = D[n]; }
  // one side can stand in for the other, mirrored about the middle
  const c = k === 'top' ? [mid(has('neckL') && has('neckR') ? mid(P.neckL, P.neckR) : at(0.5, 0), P.hemM), sub(P.hemM, has('neckL') && has('neckR') ? mid(P.neckL, P.neckR) : at(0.5, 0))] : [mid(mid(P.waistL, P.waistR), P.hemM || P.crotch), [0, 1]];
  const flip = p => { const L = Math.hypot(...c[1]) || 1, n = [-c[1][1] / L, c[1][0] / L], d = dot(sub(p, c[0]), n); return [p[0] - 2 * d * n[0], p[1] - 2 * d * n[1]]; };
  for (const n of guess) { const o = n.includes('L') ? n.replace('L', 'R') : n.includes('R') ? n.replace('R', 'L') : null; if (o && has(o)) P[n] = flip(pts[o].map(Number)); }
  if (names.includes('elbowL')) for (const s of ['L', 'R']) if (!has('elbow' + s)) P['elbow' + s] = mid(mid(P['tip' + s], P['pit' + s]), mid(P[`cuff${s}o`], P[`cuff${s}i`]));
  return { pts: P, guess };
}

// Follow the garment's real edge between the points. mask: { w, h, a } with a from 0 to 1, in photo pixels.
export function trace(mask, P, shape, sleeveless) {
  const inn = (x, y) => { x |= 0; y |= 0; return x >= 0 && y >= 0 && x < mask.w && y < mask.h && mask.a[y * mask.w + x] > 0.5; };
  // from a point well inside, out through "to": the edge, if it is close enough to where it was expected
  const cast = (from, to, give) => { const L = dist(from, to); if (L < 4) return null; const u = [(to[0] - from[0]) / L, (to[1] - from[1]) / L]; let out = 0; for (let s = L * (1 - give); s < L * (1 + give); s += 0.7) { if (inn(from[0] + u[0] * s, from[1] + u[1] * s)) out = 0; else if (++out > 3) { const e = s - out * 0.7 + 0.7; return e < L * (1 - give) + 2 ? null : [from[0] + u[0] * e, from[1] + u[1] * e]; } } return null; };
  const side = (a, b, c, d, give = 0.2) => { const o = []; for (const k of [0.17, 0.34, 0.5, 0.67, 0.84]) { const c0 = mid(mid(a, b, k), mid(c, d, k)), e = mid(a, b, k); o.push([k, ...(cast(c0, e, give) || e)]); } return o; };
  const M = {}, kind = kindOf(shape), n = { ...P };
  const snap = (name, from, give) => { const e = cast(from, n[name], give); if (e) n[name] = e; };
  if (kind === 'top') {
    const pm = mid(P.pitL, P.pitR), up = mid(pm, P.hemM, 0.6);
    for (const [q, x] of [['hemL', mid(P.hemL, P.hemM, 0.12)], ['hemR', mid(P.hemR, P.hemM, 0.12)], ['hemM', null]]) snap(q, x ? mid(mid(P['pit' + q.at(-1)], P.hemM, 0.1), x, 0.4) : up, 0.14);
    M.L = side(P.pitL, n.hemL, P.pitR, n.hemR); M.R = side(P.pitR, n.hemR, P.pitL, n.hemL);
    M.hem = [-0.7, -0.35, 0.35, 0.7].map(k => { const e = mid(n.hemM, k < 0 ? n.hemL : n.hemR, Math.abs(k)), f = mid(pm, e, 0.6); return [k, ...(cast(f, e, 0.32) || e)]; });
    M.top = ['L', 'R'].map(s => { const e = mid(P['neck' + s], P['tip' + s]), f = mid(e, pm, 0.5); return [s, ...(cast(f, e, 0.25) || e)]; });
    if (!sleeveless && P.cuffLo) for (const s of ['L', 'R']) {
      const c0 = mid(P['tip' + s], P['pit' + s]), c2 = mid(P[`cuff${s}o`], P[`cuff${s}i`]), e = P['elbow' + s], l1 = dist(c0, e), l2 = dist(e, c2), bent = l1 > 0.15 * (l1 + l2) && l2 > 0.15 * (l1 + l2) && l1 + l2 > 1.6 * dist(P['tip' + s], P['pit' + s]), w0 = dist(P['tip' + s], P['pit' + s]) * 0.42, w2 = dist(P[`cuff${s}o`], P[`cuff${s}i`]) / 2;
      const C = k => { if (!bent) return mid(c0, c2, k); const d = k * (l1 + l2), p = d < l1 ? mid(c0, e, d / l1) : mid(e, c2, (d - l1) / l2); return p; }, o = [];
      for (const k of [0.35, 0.55, 0.75, 0.92]) { const p = C(k), a = C(k - 0.08), b = C(Math.min(1, k + 0.08)), d = sub(b, a), L = Math.hypot(...d) || 1; let q = [-d[1] / L, d[0] / L]; if (dot(q, sub(P[`cuff${s}o`], P[`cuff${s}i`])) < 0) q = q.map(v => -v); const w = mix(w0, w2, k); for (const f of [1, -1]) { const t = bent ? [p[0] + q[0] * w * f, p[1] + q[1] * w * f] : f > 0 ? mid(P['tip' + s], P[`cuff${s}o`], k) : mid(P['pit' + s], P[`cuff${s}i`], k); o.push([f, k, ...(cast(p, t, 0.4) || t)]); } }
      M['arm' + s] = o; M['bend' + s] = { at: l1 / (l1 + l2 || 1), len: l1 + l2 };
    }
  } else if (kind === 'legs') {
    const cw = mid(P.waistL, P.waistR); for (const s of ['L', 'R']) { const far = P['hem' + s + 'o'], near = P['hem' + s + 'i'], w = P['waist' + s], h = dist(cw, P.crotch) / (dist(w, far) || 1), hip = mid(w, far, clamp(h, 0.1, 0.8)); M['hip' + s] = cast(mid(P.crotch, hip, 0.3), hip, 0.5) || hip; const c = cast(mid(cw, P.crotch, 0.5), mid(w, M['hip' + s], 0.5), 0.35); M['side' + s] = c || mid(w, M['hip' + s]); const o = []; for (const k of [0.25, 0.5, 0.75]) { const a = mid(M['hip' + s], far, k), b = mid(P.crotch, near, k), m = mid(a, b); o.push([1, k, ...(cast(m, a, 0.4) || a)], [-1, k, ...(cast(m, b, 0.4) || b)]); } M['leg' + s] = o; }
  } else { M.L = side(P.waistL, P.hemL, P.waistR, P.hemR, 0.25); M.R = side(P.waistR, P.hemR, P.waistL, P.hemL, 0.25); const wm = mid(P.waistL, P.waistR); M.hem = [-0.5, 0.5].map(k => { const e = mid(P.hemM, k < 0 ? P.hemL : P.hemR), f = mid(wm, e, 0.7); return [k, ...(cast(f, e, 0.2) || e)]; }); }
  M.pts = n; return M;
}

/* ---------- the same places on the 3D shape ---------- */

const charts = new WeakMap();
function chart(g, shape) {
  const got = charts.get(g); if (got) return got; const B = g.base, n = g.n, kind = kindOf(shape), arms = kind === 'top' && !NO_SLEEVES.includes(shape), body = v => (g.main[v] === 0 || (kind !== 'legs' && g.main[v] > 2)), Y0 = -9, st = 0.25, rows = Array.from({ length: 72 }, () => null);
  const put = (R, i, x, z) => { const r = (R[i] ??= [0, 9, -9]); r[0] = Math.max(r[0], Math.abs(x)); r[1] = Math.min(r[1], z); r[2] = Math.max(r[2], z); };
  for (let v = 0; v < n; v++) if (body(v) || (kind === 'legs' && B[v * 3 + 1] > -0.4)) for (const o of [-1, 0, 1]) put(rows, clamp(Math.floor((B[v * 3 + 1] - Y0) / st) + o, 0, 71), B[v * 3], B[v * 3 + 2]);
  const row = y => { let i = clamp((y - Y0) / st - 0.5, 0, 70.99), a = i | 0; const near = k => { for (let d = 0; d < 72; d++) { if (rows[k - d]) return rows[k - d]; if (rows[k + d]) return rows[k + d]; } }; const p = near(a), q = near(a + 1), f = i - a; return [mix(p[0], q[0], f), mix(p[1], q[1], f), mix(p[2], q[2], f)]; };
  const open = []; for (let v = 0; v < n; v++) if (g.open[v]) open.push(v); const ys = l => l.map(v => B[v * 3 + 1]), C = { kind, arms, row };
  const low = open.filter(v => body(v) && B[v * 3 + 1] < 3), front = low.filter(v => B[v * 3 + 2] > 0.5 && Math.abs(B[v * 3]) < 0.7);
  if (kind === 'top') {
    C.hemY = low.length ? ys(low).reduce((s, y) => s + y, 0) / low.length : 0; const fr = ys(front).filter(y => y < C.hemY + 0.8); C.hemF = fr.length ? Math.min(...fr) : C.hemY; C.hemS = (l => (l.length ? l.reduce((s, y) => s + y, 0) / l.length : C.hemY))(ys(low.filter(v => Math.abs(B[v * 3]) > row(C.hemY)[0] * 0.85)));
    const edge = []; for (let v = 0; v < n; v++) if (g.main[v] === 1 && g.nb[v].some(j => g.main[j] === 0)) edge.push(v);
    C.pitY = edge.length ? Math.min(...ys(edge)) : 4.25; C.tip = [1.52, edge.length ? Math.max(...ys(edge)) - 0.04 : 5.75]; C.neck = [0.72, 5.8];
    const nk = open.filter(v => g.main[v] === 0 && B[v * 3 + 1] > 4.4 && Math.abs(B[v * 3]) < 0.25 && B[v * 3 + 2] > 0); C.neckF = nk.length ? Math.min(...ys(nk)) : 5.4;
    if (['shirt', 'blouse', 'jacket', 'blazer'].includes(shape)) { C.vee = true; const at = y => { let m = 9; for (let v = 0; v < n; v++) if (g.main[v] === 0 && B[v * 3 + 2] > 0.3 && Math.abs(B[v * 3 + 1] - y) < 0.12) m = Math.min(m, Math.abs(B[v * 3])); return m; }; let y = 5.6; while (y > 2 && at(y) > 0.16) y -= 0.05; C.neckF = y; }
    if (arms) for (const s of [1, 2]) C[s] = limb(g, v => g.main[v] === s, s === 1 ? 1 : -1, true, C);
  } else {
    const all = Array.from({ length: n }, (_, v) => v), high = Math.max(...ys(all)); C.topY = high - 0.05;
    if (kind === 'legs') { C.crotch = Math.min(...all.filter(v => Math.abs(B[v * 3]) < 0.1).map(v => B[v * 3 + 1])); for (const s of [3, 4]) C[s] = limb(g, v => g.main[v] === s, s === 3 ? 1 : -1, false, C); }
    else { C.hemY = ys(low.filter(v => B[v * 3 + 1] < high - 1)).reduce((s, y, i, l) => s + y / l.length, 0); C.hemF = C.hemS = C.hemY; }
  }
  charts.set(g, C); return C;
}
// a sleeve or trouser leg: how far along it, and how far round it, any point is
function limb(g, use, sx, arm, C) {
  const B = g.base, vs = []; for (let v = 0; v < g.n; v++) if (use(v)) vs.push(v); const end = vs.filter(v => g.open[v] && (arm || B[v * 3 + 1] < C.crotch - 0.05)), mean = l => [0, 1, 2].map(k => l.reduce((t, v) => t + B[v * 3 + k], 0) / (l.length || 1));
  const e = mean(end.length ? end : vs), s = arm ? [sx * 1.53, (C.tip[1] + C.pitY) / 2] : [e[0] - (e[0] - sx * 0.9) * 0.9, C.crotch + 0.2], d0 = [e[0] - s[0], e[1] - s[1]], L = Math.hypot(...d0), d = d0.map(v => v / L), out = [-d[1], d[0]]; if (out[0] * sx < 0) { out[0] *= -1; out[1] *= -1; }
  const N = 14, bins = Array.from({ length: N }, () => null), T = v => (B[v * 3] - s[0]) * d[0] + (B[v * 3 + 1] - s[1]) * d[1], Q = v => (B[v * 3] - s[0]) * out[0] + (B[v * 3 + 1] - s[1]) * out[1];
  for (const v of vs) { const i = clamp(Math.floor(T(v) / L * N), -1, N - 1); if (i < 0) continue; const b = (bins[i] ??= [9, -9, 9, -9]), q = Q(v), z = B[v * 3 + 2]; b[0] = Math.min(b[0], q); b[1] = Math.max(b[1], q); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z); }
  for (let i = 0; i < N; i++) bins[i] ??= bins[i - 1] || bins.find(Boolean); const at = t => { const i = clamp(t / L * N - 0.5, 0, N - 1.01), a = i | 0; return bins[a].map((p, k) => mix(p, bins[a + 1][k], i - a)); };
  return { s, d, out, L, sx, at, arm };
}
// how far down a sleeve (0 to 1) the line across it sits, for a sleeve ended part way
const along = (l, how) => l.L * how;

const TURN = Math.PI / 2;
// the flat drawing of the body part of a garment, seen from the front (dir 1) or the back (dir -1)
function flatBody(C, x, y, z, flat, dir) {
  const [a, z0, z1] = C.row(y), up = C.kind === 'top' ? ease((y - C.pitY) / 1) : 0, zc = mix((z0 + z1) / 2, -0.05, up), b = Math.max(0.4, dir > 0 ? z1 - zc : zc - z0), w = Math.max(a, 0.5), th = Math.atan2(x / w, (z - zc) * dir / b), f = th / TURN, A = TURN * Math.sqrt((w * w + b * b) / 2), X = flat ? mix(f * A, x * 1.1, up) : Math.abs(f) <= 1 ? x : Math.sign(f) * w * (1 + (Math.abs(f) - 1) * 0.3);
  return [X, y, Math.abs(f)];
}
const bodyEdge = (C, y, s, flat, dir) => { const [a, z0, z1] = C.row(y), up = C.kind === 'top' ? ease((y - C.pitY) / 1) : 0, zc = mix((z0 + z1) / 2, -0.05, up), b = Math.max(0.4, dir > 0 ? z1 - zc : zc - z0), w = Math.max(a, 0.5); return s * (flat ? mix(TURN * Math.sqrt((w * w + b * b) / 2), w * 1.1, up) : w * mix(0.94, 1, up)); };
function flatLimb(l, x, y, z, flat, dir) {
  const px = x - l.s[0], py = y - l.s[1], t = px * l.d[0] + py * l.d[1], q0 = px * l.out[0] + py * l.out[1], [a, b, c, e] = l.at(t), h = Math.max(0.2, (b - a) / 2), q = q0 - (a + b) / 2, r = Math.max(0.2, (e - c) / 2), th = Math.atan2(q / h, (z - (c + e) / 2) * dir / r), f = th / TURN, W = TURN * Math.sqrt((h * h + r * r) / 2);
  return [flat ? f * W : Math.abs(f) <= 1 ? q : Math.sign(f) * h * (1 + (Math.abs(f) - 1) * 0.3), t, Math.abs(f)];
}
const limbEdge = (l, t, f, flat) => { const [a, b, c, e] = l.at(t), h = Math.max(0.2, (b - a) / 2), r = Math.max(0.2, (e - c) / 2); return [f * (flat ? TURN * Math.sqrt((h * h + r * r) / 2) : h), t]; };

/* ---------- matching ---------- */

// Smooth stretch through matched points: rows of [X, Y, u, v]
function warp(rows) {
  const n = rows.length, N = n + 3, M = Array.from({ length: N }, () => new Float64Array(N + 2)), U = r2 => (r2 < 1e-9 ? 0 : r2 * Math.log(r2));
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] = U((rows[i][0] - rows[j][0]) ** 2 + (rows[i][1] - rows[j][1]) ** 2) + (i === j ? 0.02 : 0); M[i][n] = M[n][i] = 1; M[i][n + 1] = M[n + 1][i] = rows[i][0]; M[i][n + 2] = M[n + 2][i] = rows[i][1]; M[i][N] = rows[i][2]; M[i][N + 1] = rows[i][3]; }
  for (let c = 0; c < N; c++) { let p = c; for (let r = c + 1; r < N; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-9) continue; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < N; r++) if (r !== c) { const k = M[r][c] / M[c][c]; if (k) for (let q = c; q < N + 2; q++) M[r][q] -= k * M[c][q]; } }
  const s = [0, 1].map(k => M.map((r, i) => r[N + k] / (r[i] || 1)));
  return (x, y) => { let u = s[0][n] + s[0][n + 1] * x + s[0][n + 2] * y, v = s[1][n] + s[1][n + 1] * x + s[1][n + 2] * y; for (let i = 0; i < n; i++) { const k = U((x - rows[i][0]) ** 2 + (y - rows[i][1]) ** 2); u += s[0][i] * k; v += s[1][i] * k; } return [u, v]; };
}

// marks: what trace() returned, with points as 0-1 fractions of the prepared picture. Returns [u, v, weight] for every point of the mesh.
export function mapOnto(g, shape, marks, view, sleeve, dir = 1, form = null) {
  const C = chart(g, shape), flat = view !== 'worn', P = marks.pts, B = g.base, n = g.n, out = new Float32Array(n * 3), S = { L: -dir, R: dir }, rows = [], F = {}; // seen from behind, left and right swap
  const body = (x, y, z) => flatBody(C, x, y, z, flat, dir), edge = (y, s) => bodyEdge(C, y, s, flat, dir), add = (R, X, Y, p) => p && R.push([X, Y, p[0], p[1]]);
  if (C.kind === 'top') {
    const wide = flat ? 1.1 : 1, deep = dir > 0 && !C.vee && C.arms && form?.neck && form.neck[1] < C.neckF - 0.15, cut = deep ? form.neck[1] : C.neckF, nx = deep ? Math.max(C.neck[0], Math.min(1.2, form.neck[0])) : C.neck[0]; for (const s of ['L', 'R']) { const q = S[s]; add(rows, q * nx * wide, C.neck[1], P['neck' + s]); add(rows, q * C.tip[0] * wide, C.tip[1], P['tip' + s]); add(rows, edge(C.pitY, q), C.pitY, P['pit' + s]); add(rows, edge(C.hemS, q), C.hemS, P['hem' + s]); for (const [k, x, y] of marks[s] || []) { const Y = mix(C.pitY, C.hemS, k); add(rows, edge(Y, q), Y, [x, y]); } add(rows, q * edge(C.tip[1] - 0.8, 1), (C.tip[1] + C.pitY) / 2, mid(P['tip' + s], P['pit' + s])); }
    add(rows, 0, dir > 0 ? C.hemF : C.hemY, P.hemM); for (const [k, x, y] of marks.hem || []) add(rows, edge(C.hemY, k * dir), (C.hemF + C.hemS) / 2, [x, y]); for (const [s, x, y] of marks.top || []) add(rows, S[s] * (C.neck[0] + C.tip[0]) / 2 * wide, (C.neck[1] + C.tip[1]) / 2, [x, y]);
    if (dir > 0 && P.neckF && (C.vee || (form?.neck && C.arms))) add(rows, 0, C.vee ? C.neckF : cut, P.neckF);
    const T = warp(rows), arm = {};
    if (C.arms && marks.armL) for (const s of ['L', 'R']) { const id = S[s] > 0 ? 1 : 2, l = C[id], R = [], end = sleeve ? along(l, sleeve) : l.L, k0 = p => { const t = (p[0] - l.s[0]) * l.d[0] + (p[1] - l.s[1]) * l.d[1]; return t; }, tip = k0([l.sx * C.tip[0], C.tip[1]]), pit = k0([l.sx * 1.6, C.pitY]);
      const at = (t, f, p) => { const [X, Y] = limbEdge(l, t, f, flat); add(R, X, Y, p); }; at(tip, 1, P['tip' + s]); at(pit, -1, P['pit' + s]); at(end, 1, P[`cuff${s}o`]); at(end, -1, P[`cuff${s}i`]);
      for (const [f, k, x, y] of marks['arm' + s]) at(f > 0 ? mix(tip, end, k) : mix(pit, end, clamp((k - 0.15) / 0.85, 0.05, 1)), f, [x, y]); arm[id] = [l, warp(R)]; }
    for (let v = 0; v < n; v++) { const x = B[v * 3], y = B[v * 3 + 1], z = B[v * 3 + 2], q = body(x, y, z); let [u, w] = T(q[0], q[1]), f = q[2];
      if (C.arms) { const id = x > 0 ? 1 : 2, k = ease((g.limbs[v * 5 + id] - 0.3) / 0.4), A = arm[id]; if (k && A) { const p = flatLimb(A[0], x, y, z, flat, dir), [a, b] = A[1](p[0], p[1]); u = mix(u, a, k); w = mix(w, b, k); f = mix(f, p[2], k); } else if (k) f = mix(f, 2, k); }
      out[v * 3] = u; out[v * 3 + 1] = w; out[v * 3 + 2] = 1 - ease((f - (flat ? 0.93 : 0.8)) / (flat ? 0.12 : 0.16)); if (marks.thin && C.arms) { const id = x > 0 ? 1 : 2; if (marks.thin.includes(S.L > 0 === (id === 1) ? 'L' : 'R')) out[v * 3 + 2] *= 1 - ease((g.limbs[v * 5 + id] - 0.3) / 0.4); } }
  } else if (C.kind === 'legs') {
    for (const s of ['L', 'R']) { const q = S[s]; add(rows, edge(C.topY, q), C.topY, P['waist' + s]); add(rows, edge(C.crotch, q), C.crotch, marks['hip' + s]); add(rows, edge((C.topY + C.crotch) / 2, q), (C.topY + C.crotch) / 2, marks['side' + s]); } add(rows, 0, C.crotch, P.crotch); add(rows, 0, C.topY, mid(P.waistL, P.waistR)); const T = warp(rows), leg = {};
    for (const s of ['L', 'R']) { const id = S[s] > 0 ? 3 : 4, l = C[id], R = [], t0 = 0.2, at = (t, f, p) => { const [X, Y] = limbEdge(l, t, f, flat); add(R, X, Y, p); }; at(t0, 1, marks['hip' + s]); at(t0, -1, P.crotch); at(l.L, 1, P[`hem${s}o`]); at(l.L, -1, P[`hem${s}i`]); for (const [f, k, x, y] of marks['leg' + s]) at(mix(t0, l.L, k), f, [x, y]); leg[id] = [l, warp(R)]; }
    for (let v = 0; v < n; v++) { const x = B[v * 3], y = B[v * 3 + 1], z = B[v * 3 + 2], q = body(x, y, z), k = ease((C.crotch + 0.5 - y) / 1.1); let [u, w] = T(q[0], q[1]), f = q[2]; if (k) { const A = leg[x > 0 ? 3 : 4], p = flatLimb(A[0], x, y, z, flat, dir), [a, b] = A[1](p[0], p[1]); u = mix(u, a, k); w = mix(w, b, k); f = mix(f, p[2], k); } out[v * 3] = u; out[v * 3 + 1] = w; out[v * 3 + 2] = 1 - ease((f - (flat ? 0.93 : 0.8)) / (flat ? 0.12 : 0.16)); }
  } else {
    for (const s of ['L', 'R']) { const q = S[s]; add(rows, edge(C.topY, q), C.topY, P['waist' + s]); add(rows, edge(C.hemY, q), C.hemY, P['hem' + s]); for (const [k, x, y] of marks[s] || []) { const Y = mix(C.topY, C.hemY, k); add(rows, edge(Y, q), Y, [x, y]); } } add(rows, 0, C.hemY, P.hemM); add(rows, 0, C.topY, mid(P.waistL, P.waistR)); for (const [k, x, y] of marks.hem || []) add(rows, edge(C.hemY, k * dir), C.hemY, [x, y]);
    const T = warp(rows); for (let v = 0; v < n; v++) { const q = body(B[v * 3], B[v * 3 + 1], B[v * 3 + 2]), [u, w] = T(q[0], q[1]); out[v * 3] = u; out[v * 3 + 1] = w; out[v * 3 + 2] = 1 - ease((q[2] - (flat ? 0.93 : 0.8)) / (flat ? 0.12 : 0.16)); }
  }
  return out;
}

// The garment's proportions in the photo against the ready-made shape's: how much longer, wider at the hem, and where the sleeves end. P in pixels.
export function proportions(g, shape, P, view, words = {}) {
  const C = chart(g, shape), flat = view !== 'worn', o = {}, e = y => bodyEdge(C, y, 1, flat, 1);
  if (C.kind === 'top') {
    const pm = mid(P.pitL, P.pitR), w = dist(P.pitL, P.pitR), base = 2 * e(C.pitY); o.long = clamp(dist(pm, P.hemM) / w / ((C.pitY - C.hemF) / base), 0.72, 1.45); o.flare = clamp(dist(P.hemL, P.hemR) / w / (e(C.hemS) / e(C.pitY)), flat ? 0.9 : C.vee ? 1.06 : 1, flat ? 1.7 : 1.4);
    if (C.arms && P.cuffLo && !words.sleeveless) { const len = s => { const a = mid(P['tip' + s], P['pit' + s]), c = mid(P[`cuff${s}o`], P[`cuff${s}i`]), b = P['elbow' + s], d = dist(a, b) + dist(b, c); return d; }, r = Math.max(len('L'), len('R')) / w / (C[1].L / base); o.sleeve = r; }
    // sleeves folded away in the photo: too narrow a strip to stretch over a whole sleeve
    if (C.arms && P.cuffLo && flat) { const l = C[1], full = 2 * limbEdge(l, l.L * 0.6, 1, true)[0] / base; o.thin = ['L', 'R'].filter(s => { const a = mid(P['tip' + s], P['pit' + s]), c = mid(P[`cuff${s}o`], P[`cuff${s}i`]), L = dist(a, c) || 1, d = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], w2 = (dist(P[`cuff${s}o`], P[`cuff${s}i`]) + Math.abs((P['tip' + s][0] - P['pit' + s][0]) * d[1] - (P['tip' + s][1] - P['pit' + s][1]) * d[0])) / 2; return w2 / w < full * 0.5; }).join(''); }
    // a neck opening deeper than the shape's own
    const nm = mid(P.neckL, P.neckR), ax = sub(pm, nm), k = dot(sub(P.neckF, nm), ax) / (dot(ax, ax) || 1), y = C.neck[1] - k * (C.neck[1] - C.pitY), nx = dist(P.neckL, P.neckR) / dist(P.tipL, P.tipR) * C.tip[0]; o.neck = [clamp(nx, 0.6, 1.25), clamp(y, 4.35, 5.7)];
  } else if (C.kind === 'legs') { const w = dist(P.waistL, P.waistR), wm = mid(P.waistL, P.waistR), l = (dist(wm, mid(P.hemLo, P.hemLi)) + dist(wm, mid(P.hemRo, P.hemRi))) / 2, base = 2 * e(C.topY), L = C[3], cw = (dist(P.hemLo, P.hemLi) + dist(P.hemRo, P.hemRi)) / 2; o.long = clamp(l / w / ((C.topY - C.crotch + L.L) / base), 0.6, flat ? 1.12 : 1.06); o.leg = clamp(cw / w / (2 * limbEdge(L, L.L, 1, flat)[0] / base), 0.7, 1.9); }
  else { const w = dist(P.waistL, P.waistR), base = 2 * e(C.topY); o.long = clamp(dist(mid(P.waistL, P.waistR), P.hemM) / w / ((C.topY - C.hemY) / base), 0.65, 1.6); o.flare = clamp(dist(P.hemL, P.hemR) / w / (e(C.hemY) / e(C.topY)), 0.75, 1.8); }
  return o;
}
export const sleeveLine = (g, shape, side) => chart(g, shape)[side];
export const neckLine = (g, shape) => chart(g, shape).neckF;
