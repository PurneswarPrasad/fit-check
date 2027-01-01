// Turns a photo of someone's face into the figure's face. All of it runs in this browser: the photo is never sent anywhere.
// Lengths called "dm" are the figure's own units on its unposed shape.
import { joint } from './body.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const here = f => new URL(f, import.meta.url).href;
const wasm = () => ({ wasmLoaderPath: here('./lib/vision/vision_wasm_internal.js'), wasmBinaryPath: here('./lib/vision/vision_wasm_internal.wasm') });

let finder, points;
const find = () => (finder ??= import('./lib/vision/vision_bundle.mjs').then(V => V.FaceLandmarker.createFromOptions(wasm(), { baseOptions: { modelAssetPath: here('./data/face.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 4, minFaceDetectionConfidence: 0.35, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true })).catch(e => { finder = null; throw e; }));
const pointMap = () => (points ??= fetch(here('./data/face_points.json')).then(r => { if (!r.ok) throw new Error('face points ' + r.status); return r.json(); }).catch(e => { points = null; throw e; }));

// How the camera saw the scene. Phones write the lens's width into the photo; without it, a usual phone lens is assumed.
export async function lens(file) {
  try {
    const d = new DataView(await file.slice(0, 262144).arrayBuffer()); if (d.getUint16(0) !== 0xffd8) return null;
    for (let p = 2; p + 10 < d.byteLength;) {
      const m = d.getUint16(p), n = d.getUint16(p + 2); if (m !== 0xffe1 || d.getUint32(p + 4) !== 0x45786966) { if ((m & 0xff00) !== 0xff00 || m === 0xffda) return null; p += 2 + n; continue; }
      const t = p + 10, le = d.getUint16(t) === 0x4949, u16 = o => d.getUint16(t + o, le), u32 = o => d.getUint32(t + o, le);
      const seek = (o, tag) => { for (let i = 0, c = u16(o); i < c; i++) { const e = o + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
      const sub = seek(u32(4), 0x8769), e = sub && seek(u32(sub + 8), 0xa405), v = e ? u16(e + 8) : 0; return v > 8 && v < 300 ? v : null;
    }
  } catch { /* no lens details */ } return null;
}

/* ---------- finding the face ---------- */

const lifted = (photo, g) => { const k = Math.min(1, 1280 / Math.max(photo.width, photo.height)), c = canvas(Math.round(photo.width * k), Math.round(photo.height * k)), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(photo, 0, 0, c.width, c.height); const im = x.getImageData(0, 0, c.width, c.height), L = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255) ** g); for (let i = 0; i < im.data.length; i++) if (i % 4 < 3) im.data[i] = L[im.data[i]]; x.putImageData(im, 0, 0); return c; };
// photo: a canvas. Returns every face, largest first.
export async function faces(photo) {
  const F = await find(); let r = F.detect(photo);
  // the finder misses some faces in deep shade or with deep skin, so it looks again at brighter copies
  for (const g of [0.6, 0.42]) { if (r.faceLandmarks.length) break; r = F.detect(lifted(photo, g)); }
  return r.faceLandmarks.map((p, i) => {
    const x = p.map(q => q.x), y = p.map(q => q.y), box = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], m = r.facialTransformationMatrixes[i]?.data || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    const mood = Object.fromEntries((r.faceBlendshapes[i]?.categories || []).map(c => [c.categoryName, c.score]));
    return { p, box, mood, yaw: Math.atan2(m[8], m[10]) * 57.3, pitch: Math.asin(clamp(-m[9], -1, 1)) * 57.3, roll: Math.atan2(m[1], m[5]) * 57.3 };
  }).sort((a, b) => (b.box[2] - b.box[0]) - (a.box[2] - a.box[0]));
}
// What would spoil the match, in words the person can act on. stop: too poor to use.
export function check(photo, f) {
  const w = (f.box[2] - f.box[0]) * photo.width, l = Math.max(0, f.box[0] * photo.width | 0), t = Math.max(0, f.box[1] * photo.height | 0), c = canvas(96, 96), x = c.getContext('2d', { willReadFrequently: true }), out = [];
  x.drawImage(photo, l, t, w, (f.box[3] - f.box[1]) * photo.height, 0, 0, 96, 96); const d = x.getImageData(0, 0, 96, 96).data, L = []; for (let i = 0; i < d.length; i += 4) L.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]);
  const at = (a, b) => { let s = 0, n = 0; for (let j = 30; j < 70; j++) for (let i = a; i < b; i++) { s += L[j * 96 + i]; n++; } return s / n; }, mid = [...L].sort((a, b) => a - b)[L.length >> 1], a = at(12, 40), b = at(56, 84);
  if (w < 90) return { stop: 'The face is too small in this photo. Please use one taken closer, from about 1.5 metres.', notes: [] };
  if (Math.abs(f.yaw) > 32 || Math.abs(f.pitch) > 32) return { stop: 'The face is turned too far. Please use a photo looking straight at the camera.', notes: [] };
  if (w < 220) out.push('The face is small in this photo, so fine details may be missing.');
  if (Math.abs(f.yaw) > 14) out.push('The face is turned a little. Looking straight at the camera gives a closer match.');
  const all = canvas(32, 32), ax = all.getContext('2d', { willReadFrequently: true }); ax.drawImage(photo, 0, 0, 32, 32); const q = ax.getImageData(0, 0, 32, 32).data, whole = [...q.filter((_, i) => i % 4 === 1)].sort((a, b) => a - b)[512];
  if (mid < 45 && whole < 70) out.push('The photo is dark. Try facing a window.'); if (Math.max(a, b) / Math.max(12, Math.min(a, b)) > 1.7) out.push('The light comes from one side. Even light gives a better skin match.');
  if ((f.mood.jawOpen || 0) > 0.15 || ((f.mood.mouthSmileLeft || 0) + (f.mood.mouthSmileRight || 0)) / 2 > 0.45) out.push('A relaxed face with the mouth closed works better, because a smile stays on the figure.');
  return { stop: null, notes: out };
}

/* ---------- small maths ---------- */

function solve(A, b, m) { // Gaussian elimination, m right-hand sides per row
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let q = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[q][i])) q = k; [A[i], A[q]] = [A[q], A[i]]; [b[i], b[q]] = [b[q], b[i]]; const d = A[i][i] || 1e-12;
    for (let k = i + 1; k < n; k++) { const f = A[k][i] / d; if (!f) continue; const r = A[k], s = A[i]; for (let c = i; c < n; c++) r[c] -= f * s[c]; for (let c = 0; c < m; c++) b[k][c] -= f * b[i][c]; }
  }
  for (let i = n - 1; i >= 0; i--) for (let c = 0; c < m; c++) { let v = b[i][c]; for (let k = i + 1; k < n; k++) v -= A[i][k] * b[k][c]; b[i][c] = v / (A[i][i] || 1e-12); } return b;
}
// A smooth map that carries each point in `from` to its value in `to`, and everything between them along. loose: how far each may be missed.
function smooth(from, to, loose) {
  const n = from.length, m = to[0].length, r = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), A = [], b = [];
  for (let i = 0; i < n; i++) { const a = new Float64Array(n + 4); for (let j = 0; j < n; j++) a[j] = r(from[i], from[j]); a[i] -= loose[i]; a[n] = 1; for (let k = 0; k < 3; k++) a[n + 1 + k] = from[i][k]; A.push(a); b.push([...to[i]]); }
  for (let k = 0; k < 4; k++) { const a = new Float64Array(n + 4); for (let j = 0; j < n; j++) a[j] = k ? from[j][k - 1] : 1; A.push(a); b.push(new Array(m).fill(0)); }
  const w = solve(A, b, m);
  return p => { const o = new Array(m).fill(0); for (let j = 0; j < n; j++) { const d = r(p, from[j]); for (let c = 0; c < m; c++) o[c] += w[j][c] * d; } for (let c = 0; c < m; c++) o[c] += w[n][c] + w[n + 1][c] * p[0] + w[n + 2][c] * p[1] + w[n + 3][c] * p[2]; return o; };
}
// Best turn, size and place that lays `a` over `b` (Horn's method, by power iteration)
function align(a, b, w) {
  const W = w.reduce((s, v) => s + v, 0), mean = l => [0, 1, 2].map(k => l.reduce((s, p, i) => s + p[k] * w[i], 0) / W), ca = mean(a), cb = mean(b), S = Array.from({ length: 3 }, () => [0, 0, 0]); let va = 0;
  a.forEach((p, i) => { for (let j = 0; j < 3; j++) { va += w[i] * (p[j] - ca[j]) ** 2; for (let k = 0; k < 3; k++) S[j][k] += w[i] * (p[j] - ca[j]) * (b[i][k] - cb[k]); } });
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S, N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]], sh = Math.max(...N.map(r => r.reduce((s, v) => s + Math.abs(v), 0)));
  let q = [1, 0.01, 0.01, 0.01]; for (let t = 0; t < 400; t++) { const n = N.map((r, i) => r.reduce((s, v, j) => s + v * q[j], 0) + sh * q[i]), l = Math.hypot(...n); q = n.map(v => v / l); }
  const [e, x, y, z] = q, R = [[1 - 2 * (y * y + z * z), 2 * (x * y - e * z), 2 * (x * z + e * y)], [2 * (x * y + e * z), 1 - 2 * (x * x + z * z), 2 * (y * z - e * x)], [2 * (x * z - e * y), 2 * (y * z + e * x), 1 - 2 * (x * x + y * y)]];
  let c = 0; for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) c += R[k][j] * S[j][k]; const s = c / va;
  return { s, R, put: p => { const d = p.map((v, k) => v - ca[k]); return R.map((r, k) => s * (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) + cb[k]); } };
}

/* ---------- shape ---------- */

const IRIS = 11.7; // mm across, nearly the same in every adult
// The face's points as they stand in space, mm, with the stretching of a close-up taken out
export function measured(photo, f, mm35) {
  const W = photo.width, H = photo.height, P = f.p.map(q => [q.x * W, q.y * H, q.z * W]), d = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
  const iris = (Math.max(d(469, 471), d(470, 472)) + Math.max(d(474, 476), d(475, 477))) / 2, focal = Math.hypot(W, H) * (mm35 || 26) / 43.27, D = clamp(focal * IRIS / iris, 180, 6000), z0 = (P[468][2] + P[473][2]) / 2, k = IRIS / iris;
  return { mm: P.map(p => { const z = (p[2] - z0) * k, s = (D + z) / focal; return [(p[0] - W / 2) * s, -(p[1] - H / 2) * s, -z]; }), distance: D, iris };
}
const spot = (P, m, i) => [0, 1, 2].map(k => { let s = 0; for (let j = 0; j < 3; j++) s += P[m.v[i * 3 + j] * 3 + k] * m.w[i * 3 + j]; return s; });

// Where each face point should sit on this figure. P: the unposed figure in dm, dm: how many mm one of its units stands for.
export async function shapeOf(photo, f, mm35, P, dm) {
  const m = await pointMap(), got = measured(photo, f, mm35), a = m.id.map(i => got.mm[i]), b = m.id.map((_, i) => spot(P, m, i)), w = m.slack.map(s => 1 / (0.05 + s)), T = align(a, b, w);
  const raw = 1 / dm / T.s, size = clamp(1 + (raw - 1) * 0.35, 0.94, 1.06); // true size, from the irises, against the size of the figure's own face. Irises are small, so it only nudges.
  return { at: a.map(p => T.put(p).map(v => +v.toFixed(3))), size: +size.toFixed(3), raw: +raw.toFixed(3), distance: Math.round(got.distance) };
}

const SKULL = [[0, 8.45, 0.1], [0, 8.1, -0.75], [0, 7.4, -1.05], [0, 6.8, -0.9], [0.55, 8.2, 0.1], [0.75, 7.6, -0.2], [0.65, 7.4, -0.75], [0.5, 8.1, -0.5], [0.5, 8.1, 0.6]];
const NECK = [[0, 5.75, 0.35], [0.45, 5.75, 0.1], [0.5, 5.75, -0.3], [0, 5.85, -0.75], [0.9, 5.4, -0.2], [0, 5.3, 0.4], [0, 5.3, -0.8], [0, 6.05, -0.72], [0.45, 6.1, -0.45]];
// Reshapes the head, in place. shape: what shapeOf returned.
export async function reshape(B, P, shape, much = 1) {
  const m = await pointMap(), from = [], to = [], loose = [], b = m.id.map((_, i) => spot(P, m, i)), base = joint(B, P, 'head____head');
  // the points were kept where the head stood that day. Another height or starting figure puts the head elsewhere, so they are laid over this one's face first
  const put = align(shape.at, b, m.slack.map(s => 1 / (0.05 + s))).put, q = shape.at.map(put);
  const wide = l => { const x = l.map(p => p[0]).sort((p, q) => p - q); return x.at(-6) - x[5]; }, k = clamp(wide(q) / wide(b), 0.85, 1.18), S = shape.size;
  const grow = (p, t = 1) => [0, 1, 2].map(j => base[j] + (p[j] - base[j]) * (1 + (S * (j ? 1 : 1 + (k - 1) * 0.6) - 1) * t));
  m.id.forEach((_, i) => { const at = q[i], s = [0, 1, 2].map(j => base[j] + (at[j] - base[j]) * S), t = [0, 1, 2].map(j => b[i][j] + (s[j] - b[i][j]) * much * (j === 2 ? 0.75 : 1)); from.push(b[i]); to.push(t.map((v, j) => v - b[i][j])); loose.push(0.012 + m.slack[i] * 0.15); });
  const near = (x, y, z) => { const v = B.near(x, y, z); return [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; };
  for (const [l, t] of [[SKULL, 1], [NECK, 0]]) for (const [x, y, z] of l) for (const s of x ? [1, -1] : [1]) { const p = near(x * s, y, z), g = grow(p, t * much); from.push(p); to.push(g.map((v, j) => v - p[j])); loose.push(t ? 0.03 : 0.005); }
  const move = smooth(from, to, loose), y0 = near(0, 5.4, 0.4)[1], y1 = near(0, 5.9, 0.4)[1], X = B.A.pos;
  for (let v = 0; v < B.N; v++) { if (X[v * 3 + 1] < 5 || Math.abs(X[v * 3]) > 1.7) continue; const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], t = ease((p[1] - y0) / (y1 - y0)); if (!t) continue; const d = move(p); for (let j = 0; j < 3; j++) P[v * 3 + j] += d[j] * t; }
  return P;
}

/* ---------- skin ---------- */

const SIDE = 1024, toLin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toHex = c => '#' + c.map(v => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1)).toString(16).padStart(2, '0')).join('');
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const inside = (p, l) => { let k = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) k = !k; return k; };
const away = (p, l) => { let d = 1e9; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[j], b = l[i], x = b[0] - a[0], y = b[1] - a[1], t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1); d = Math.min(d, Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t)); } return inside(p, l) ? d : -d; };

function spread(a, r) { // widen, then soften
  const n = SIDE, line = (get, set, f) => { for (let j = 0; j < n; j++) { const l = new Float32Array(n); for (let i = 0; i < n; i++) l[i] = get(i, j); for (let i = 0; i < n; i++) set(i, j, f(l, i)); } }, most = (l, i) => { let v = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) v = Math.max(v, l[k]); return v; }, mean = (l, i) => { let v = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { v += l[k]; c++; } return v / c; };
  for (const f of [most, mean]) { line((i, j) => a[j * n + i], (i, j, v) => (a[j * n + i] = v), f); line((i, j) => a[i * n + j], (i, j, v) => (a[i * n + j] = v), f); }
}
// Eye colour: the ring between the pupil and the edge of the iris, leaving out reflections and lashes
function irisOf(f, src, W, H, LUT) {
  const l = []; for (const [c, e] of [[468, [469, 470, 471, 472]], [473, [474, 475, 476, 477]]]) { const x = f.p[c].x * W, y = f.p[c].y * H, r = Math.max(...e.map(i => Math.hypot(f.p[i].x * W - x, f.p[i].y * H - y))); for (let v = -r; v <= r * 0.8; v++) for (let u = -r; u <= r; u++) { const d = Math.hypot(u, v) / r; if (d < 0.45 || d > 0.85 || Math.abs(v) > r * 0.6) continue; const q = ((y + v | 0) * W + (x + u | 0)) * 4; if (q >= 0 && q < src.length) l.push([LUT[src[q]], LUT[src[q + 1]], LUT[src[q + 2]]]); } }
  l.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); const m = l.slice(l.length * 0.25 | 0, (l.length * 0.6 | 0) + 1); return m.length ? toHex([0, 1, 2].map(k => m.reduce((s, p) => s + p[k], 0) / m.length)) : '#3a2a20';
}

// Lays the photo's skin out flat, as the figure's own skin picture is. hair: how surely each photo pixel is hair, {w, h, a}.
// P: the figure already reshaped. Returns the picture, the part of the skin picture it covers, and the skin tone.
export async function skinOf(B, P, photo, f, hair, normals) {
  const m = await pointMap(), W = photo.width, H = photo.height, X = B.A.pos, px = i => [f.p[i].x * W, f.p[i].y * H], ids = m.id.map((_, i) => i).filter(i => m.slack[i] < 0.4), oval = OVAL.map(px), lips = LIPS.map(px), size = Math.hypot(px(10)[0] - px(152)[0], px(10)[1] - px(152)[1]);
  const where = smooth(ids.map(i => spot(P, m, i)), ids.map(i => px(m.id[i])), ids.map(i => 0.004 + m.slack[i] * 0.15)), N = normals(P, B.A.faces), F = B.A.faces, T = B.A.fuv, U = B.A.uv;
  const seen = new Map(), at = v => { let s = seen.get(v); if (!s) seen.set(v, s = where([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]])); return s; }, tris = []; let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
  for (let q = 0; q < F.length; q += 4) { let ok = true; for (let k = 0; k < 4; k++) { const v = F[q + k]; if (v >= 13380 || X[v * 3 + 1] < 5.9 || X[v * 3 + 2] < -0.35 || N[v * 3 + 2] < -0.05) ok = false; } if (!ok) continue; for (let k = 0; k < 4; k++) { const t = T[q + k] * 2; u0 = Math.min(u0, U[t]); u1 = Math.max(u1, U[t]); v0 = Math.min(v0, U[t + 1]); v1 = Math.max(v1, U[t + 1]); } for (const t of [[0, 1, 2], [0, 2, 3]]) tris.push(t.map(k => q + k)); }
  // the mouth's lining and the like share vertices with the face but lie elsewhere in the picture: keep to the piece that holds the nose
  const nose = tris.map(t => t[0]).reduce((b, q) => { const v = F[q], w = F[b]; return Math.hypot(X[v * 3], X[v * 3 + 1] - 7.1, X[v * 3 + 2] - 1.6) < Math.hypot(X[w * 3], X[w * 3 + 1] - 7.1, X[w * 3 + 2] - 1.6) ? q : b; }, tris[0][0]), nu = U[T[nose] * 2], nv = U[T[nose] * 2 + 1], keep = tris.filter(t => t.every(q => Math.hypot(U[T[q] * 2] - nu, U[T[q] * 2 + 1] - nv) < 0.2));
  u0 = v0 = 1; u1 = v1 = 0; for (const t of keep) for (const q of t) { const k = T[q] * 2; u0 = Math.min(u0, U[k]); u1 = Math.max(u1, U[k]); v0 = Math.min(v0, U[k + 1]); v1 = Math.max(v1, U[k + 1]); }
  const box = [u0, v0, u1 - u0, v1 - v0], n = SIDE * SIDE, col = new Float32Array(n * 3), on = new Float32Array(n), nor = new Float32Array(n * 3), xy = new Float32Array(n * 2), src = photo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, LUT = Float32Array.from({ length: 256 }, (_, i) => toLin(i));
  const pick = (x, y, o, i) => { x = clamp(x, 0, W - 1.001); y = clamp(y, 0, H - 1.001); const a = x | 0, b = y | 0, g = x - a, h = y - b, q = (b * W + a) * 4; for (let k = 0; k < 3; k++) o[i * 3 + k] = (LUT[src[q + k]] * (1 - g) + LUT[src[q + 4 + k]] * g) * (1 - h) + (LUT[src[q + W * 4 + k]] * (1 - g) + LUT[src[q + W * 4 + 4 + k]] * g) * h; };
  const hairAt = (x, y) => (hair ? hair.a[clamp(y / H * hair.h | 0, 0, hair.h - 1) * hair.w + clamp(x / W * hair.w | 0, 0, hair.w - 1)] : 0);
  for (const t of keep) {
    const s = t.map(q => { const k = T[q] * 2; return [(U[k] - u0) / box[2] * (SIDE - 1), (1 - (U[k + 1] - v0) / box[3]) * (SIDE - 1)]; }), p = t.map(q => at(F[q])), nn = t.map(q => F[q] * 3), [a, b, c] = s, D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (!D) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(SIDE - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(SIDE - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
      const w1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / D, w2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / D, w0 = 1 - w1 - w2; if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue; const i = y * SIDE + x;
      const X2 = p[0][0] * w0 + p[1][0] * w1 + p[2][0] * w2, Y2 = p[0][1] * w0 + p[1][1] * w1 + p[2][1] * w2; xy[i * 2] = X2; xy[i * 2 + 1] = Y2; on[i] = 1; pick(X2, Y2, col, i); for (let k = 0; k < 3; k++) nor[i * 3 + k] = N[nn[0] + k] * w0 + N[nn[1] + k] * w1 + N[nn[2] + k] * w2;
    }
  }
  // plain skin: what the tone and the light are read from
  const eye = (px(33)[1] + px(263)[1]) / 2, mouth = px(13)[1], lipD = i => away([xy[i * 2], xy[i * 2 + 1]], lips), some = []; let L = [];
  const depth = new Float32Array(n).fill(-1e3); for (let i = 0; i < n; i++) if (on[i]) depth[i] = away([xy[i * 2], xy[i * 2 + 1]], oval) / size;
  for (let i = 0; i < n; i += 7) if (on[i] && depth[i] > 0.05 && xy[i * 2 + 1] > eye + size * 0.07 && xy[i * 2 + 1] < px(2)[1] + size * 0.03 && hairAt(xy[i * 2], xy[i * 2 + 1]) < 0.3) { some.push(i); L.push(0.2126 * col[i * 3] + 0.7152 * col[i * 3 + 1] + 0.0722 * col[i * 3 + 2]); }
  const mid = a => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1] || 0; }, tone = [0, 1, 2].map(k => mid(some.map(i => col[i * 3 + k]))), lum = 0.2126 * tone[0] + 0.7152 * tone[1] + 0.0722 * tone[2] || 0.2;
  // the photo's own light, as a gentle slope over the face's directions, is taken out because the figure has its own
  const Y = i => [1, nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], A = Array.from({ length: 4 }, () => new Float64Array(4)), b = Array.from({ length: 4 }, () => [0]);
  some.forEach((i, j) => { const y = Y(i), l = Math.log(Math.max(0.01, L[j]) / lum); if (Math.abs(l) > 0.7) return; for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r][c] += y[r] * y[c]; b[r][0] += y[r] * l; } }); for (let r = 0; r < 4; r++) A[r][r] += some.length * (r ? 0.03 : 1e-4) + 1e-6;
  const sh = solve(A, b, 1).map(v => v[0]);
  const good = new Float32Array(n); for (let i = 0; i < n; i++) if (on[i]) {
    const y = Y(i), l = clamp(sh[0] * y[0] + sh[1] * y[1] + sh[2] * y[2] + sh[3] * y[3], -0.6, 0.6), g = Math.exp(-l * 0.75); for (let k = 0; k < 3; k++) col[i * 3 + k] *= g;
    good[i] = ease((depth[i] - 0.002) / (0.09 - 0.055 * ease((xy[i * 2 + 1] - eye) / (mouth - eye))));
  }
  // Strands of hair over the forehead would look painted on, so they give way to plain skin. A brow they cross is replaced by the other one.
  const brows = [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]].map(l => l.map(px)), dark = i => 1 - ease(((0.2126 * col[i * 3] + 0.7152 * col[i * 3 + 1] + 0.0722 * col[i * 3 + 2]) / lum - 0.5) / 0.3);
  const reach = brows.map(l => { const o = new Float32Array(n).fill(-9), x0 = Math.min(...l.map(p => p[0])) - size * 0.15, x1 = Math.max(...l.map(p => p[0])) + size * 0.15, y0 = Math.min(...l.map(p => p[1])) - size * 0.15, y1 = Math.max(...l.map(p => p[1])) + size * 0.1; for (let i = 0; i < n; i++) if (on[i] && xy[i * 2] > x0 && xy[i * 2] < x1 && xy[i * 2 + 1] > y0 && xy[i * 2 + 1] < y1) o[i] = away([xy[i * 2], xy[i * 2 + 1]], l) / size; return o; });
  const mess = reach.map((o, s) => { const top = Math.max(...brows[s].slice(0, 5).map(p => p[1])); let a = 0, c = 0; for (let i = 0; i < n; i++) if (o[i] > -0.09 && o[i] < -0.015 && xy[i * 2 + 1] < top) { a += Math.max(dark(i), hairAt(xy[i * 2], xy[i * 2 + 1])); c++; } return c ? a / c : 1; }), worse = mess[0] > mess[1] ? 0 : 1;
  const bad = new Float32Array(n); for (let i = 0; i < n; i++) if (on[i]) { const y = xy[i * 2 + 1], free = 1 - ease((Math.max(reach[0][i], reach[1][i]) + 0.045) / 0.02); if (y < eye - size * 0.05) bad[i] = dark(i) * free; if (y < px(2)[1]) bad[i] = Math.max(bad[i], ease((hairAt(xy[i * 2], y) - 0.2) / 0.3) * free); } spread(bad, 7);
  for (let i = 0; i < n; i++) good[i] *= 1 - bad[i];
  if (mess[worse] > 0.08 && mess[worse] > mess[1 - worse] * 1.3) { // the figure's skin picture is the same on both sides of the nose, so the good brow can be turned over
    const cy = Math.round((1 - (nv - v0) / box[3]) * (SIDE - 1) * 2), c0 = col.slice(), g0 = good.slice(); for (let i = 0; i < n; i++) { const t = ease((reach[worse][i] + 0.06) / 0.04); if (!t || !on[i]) continue; const y = (i / SIDE) | 0, j = (cy - y) * SIDE + i % SIDE; if (j < 0 || j >= n || !on[j]) continue; for (let k = 0; k < 3; k++) col[i * 3 + k] = c0[i * 3 + k] * (1 - t) + c0[j * 3 + k] * t; good[i] = g0[i] * (1 - t) + g0[j] * t; }
  }
  const pale = ease((lum - 0.4) / 0.25); tone.forEach((v, k) => (tone[k] = v * (0.88 + 0.08 * pale))); // cheeks catch the most light, so the rest of the body is a little deeper
  // towards the edge of the picture the broad colour settles into the plain tone, so no ring shows where it meets the rest of the head
  { const S = SIDE / 32, sum = new Float32Array(32 * 32 * 4), cell = i => ((i / SIDE / S) | 0) * 32 + ((i % SIDE) / S | 0);
    for (let i = 0; i < n; i++) if (good[i] > 0.02 && dark(i) < 0.4) { const c = cell(i) * 4; for (let k = 0; k < 3; k++) sum[c + k] += col[i * 3 + k]; sum[c + 3]++; }
    const wide = (x, y) => { const o = [0, 0, 0, 0]; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X > 31 || Y > 31) continue; const w = Math.exp(-(a * a + b * b) / 2.5), c = (Y * 32 + X) * 4; for (let k = 0; k < 4; k++) o[k] += sum[c + k] * w; } return o[3] > 40 ? o.slice(0, 3).map((v, k) => clamp(tone[k] / (v / o[3]), 0.6, 1.7)) : [1, 1, 1]; }, G = []; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) G.push(wide(x, y));
    for (let i = 0; i < n; i++) if (on[i]) { const t = 1 - 0.75 * ease((depth[i] - 0.03) / 0.16); const x = clamp((i % SIDE) / S - 0.5, 0, 30.999), y = clamp((i / SIDE | 0) / S - 0.5, 0, 30.999), a = x | 0, b = y | 0, g = x - a, h = y - b; for (let k = 0; k < 3; k++) { const q = (G[b * 32 + a][k] * (1 - g) + G[b * 32 + a + 1][k] * g) * (1 - h) + (G[b * 32 + 32 + a][k] * (1 - g) + G[b * 32 + 33 + a][k] * g) * h; col[i * 3 + k] *= q ** t; } } }
  // the figure's studio light is warmer and stronger than a room, so the skin is laid on cooler and a little deeper
  const cool = [0.84, 0.97, 1.12].map((v, k) => v + ([1, 1.03, 1.05][k] - v) * pale); // which matters less on pale skin
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) col[i * 3 + k] *= cool[k]; tone.forEach((v, k) => (tone[k] = v * cool[k]));
  return { col, good, on, box, tone, light: sh, mess, side: SIDE, hex: toHex(tone), iris: irisOf(f, src, W, H, LUT) };
}
// The picture itself. Where the photo could not be trusted it is see-through, and the figure's own skin shows.
export function picture(s) {
  const c = canvas(s.side, s.side), x = c.getContext('2d'), im = x.createImageData(s.side, s.side), e = v => 255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1);
  for (let i = 0; i < s.side * s.side; i++) { for (let k = 0; k < 3; k++) im.data[i * 4 + k] = e(s.col[i * 3 + k]); im.data[i * 4 + 3] = 255 * s.good[i]; } x.putImageData(im, 0, 0); return c;
}
