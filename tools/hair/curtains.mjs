// Builds the two "Middle-part curtains" hairstyles, long and short: overlapping ribbons of strands that start along a parting, lift off the head
// and fall to each side. Run with: node tools/hair/curtains.mjs, then python3 tools/hair/strands.py for its picture.
// Lengths are decimetres on the unmorphed body, whose head is centred near C. +z is the front, +x the figure's left.
import fs from 'fs'; import zlib from 'zlib';
import { readPack, openBody } from '../../public/body.js';
const data = new URL('../../public/data/', import.meta.url), body = openBody(await readPack({ json: async () => JSON.parse(fs.readFileSync(new URL('body.json', data))) })), P = body.A.pos, F = body.A.faces;
const C = [0, 7.5, 0.5], D2R = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), wob = k => (rnd() * 2 - 1) * k;

/* the head as a surface seen from its middle */
const tris = []; for (let f = 0; f < F.length; f += 4) { const q = [...F.slice(f, f + 4)]; if (q.some(v => v >= 13380 || P[v * 3 + 1] < 5.9)) continue; tris.push([q[0], q[1], q[2]]); if (q[3] !== q[0]) tris.push([q[0], q[2], q[3]]); }
const T = tris.map(t => t.map(v => [P[v * 3] - C[0], P[v * 3 + 1] - C[1], P[v * 3 + 2] - C[2]]));
function hit(d) { let best = null; for (let i = 0; i < T.length; i++) { const [a, b, c] = T[i], e = add(b, a, -1), f = add(c, a, -1), p = cross(d, f), det = dot(e, p); if (Math.abs(det) < 1e-9) continue; const s = a.map(v => -v), u = dot(s, p) / det; if (u < -1e-4 || u > 1.0001) continue; const q = cross(s, e), v = dot(d, q) / det; if (v < -1e-4 || u + v > 1.0001) continue; const t = dot(f, q) / det; if (t > 0 && (!best || t > best.t)) best = { t, i, w: [1 - u - v, u, v] }; } return best; }
const near = d => { for (let k = 1; k < 30; k++) { const h = hit(unit(add(d, [0, k * 0.01, 0]))); if (h) return h; } return null; }; // a strand's tip can point below the neck
const dirOf = (az, el) => [Math.sin(az * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), Math.cos(az * D2R) * Math.cos(el * D2R)];
// a smooth radius table: the widest nearby, so ribbons ride over the ears instead of through them
const A = 5, tab = []; for (let el = -70; el <= 90; el += A) { const r = []; for (let az = 0; az < 360; az += A) r.push(hit(dirOf(az, el))?.t ?? 0.8); tab.push(r); }
const R = d => { const el = clamp(Math.asin(clamp(d[1], -1, 1)) / D2R, -70, 90), az = (Math.atan2(d[0], d[2]) / D2R + 360) % 360, y = Math.min(tab.length - 1.001, (el + 70) / A), x = az / A, i = y | 0, j = x | 0, f = y - i, g = x - j, n = 360 / A, at = (a, b) => tab[a][b % n]; return mix(mix(at(i, j), at(i, j + 1), g), mix(at(i + 1, j), at(i + 1, j + 1), g), f); };

/* ribbons */
const COLS = 8, SEG = 14; let V = [], UV = [], Q = [];
function ribbon(dirs, lift, w, o = {}) { // dirs: directions along the strand; lift(t), w(t): height above the head and width
  const pts = [], n = SEG; let wide = 0; const at = t => { const k = t * (dirs.length - 1), i = Math.min(dirs.length - 2, k | 0), f = k - i, p = [dirs[Math.max(0, i - 1)], dirs[i], dirs[i + 1], dirs[Math.min(dirs.length - 1, i + 2)]]; return unit([0, 1, 2].map(q => { const [a, b, c, d] = p.map(v => v[q]); return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f); })); };
  for (let i = 0; i <= n; i++) { const t = i / n, d = at(t), r = R(d) + lift(t); let p = d.map(v => v * r); const h = Math.hypot(p[0], p[2]); // below its widest point hair hangs rather than follows the jaw in
    if (p[1] < 0.15) { const keep = (o.hang ?? 0.9) * wide; if (h < keep && h > 0.01) { p = [p[0] * keep / h, p[1], p[2] * keep / h]; } } wide = Math.max(wide * 0.985, Math.hypot(p[0], p[2])); pts.push(p); }
  if (o.bend) for (let i = 0; i <= n; i++) pts[i] = add(pts[i], o.bend(i / n, pts[i]));
  const col = Math.floor(rnd() * COLS), flip = rnd() < 0.5, base = V.length, roll = wob(0.18), crown = 0.02;
  for (let i = 0; i <= n; i++) { const t = i / n, tan = unit(add(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)], -1)), out = unit(pts[i]), side = unit(cross(tan, out)), up = unit(cross(side, tan)), W = w(t) / 2;
    for (const k of [-1, 0, 1]) { const p = add(add(pts[i], add(side, up, roll), k * W), up, k ? 0 : crown * Math.min(1, W * 8)); V.push(add(p, C)); UV.push([(col + 0.04 + 0.92 * (flip ? 1 - k : k + 1) / 2) / COLS, 1 - (0.01 + 0.98 * t)]); }
    if (i) for (const k of [0, 1]) { const a = base + (i - 1) * 3 + k; Q.push([a, a + 1, a + 4, a + 3]); } }
}
const from = (list, s) => { let i = 0; while (i < list.length - 2 && s > list[i + 1][0]) i++; const [a, p] = list[i], [b, q] = list[i + 1], f = ease((s - a) / (b - a)); return p.map((v, k) => mix(v, q[k], f)); };
// neighbours bend together, which reads as soft locks rather than separate threads
const wave = (s, side, k) => Math.sin(s * 23 + side * 1.7 + k * 2.1) * 0.6 + Math.sin(s * 51 + side * 0.6 + k) * 0.4;
const STYLES = {
  // cheek-length in front, over the tops of the ears, flicked layers down to the nape
  curtains: { part: 0.07, high: 1, flick: 1.15, hang: [0.92, 0.6], curl: 0.085, lengths: [1, 0.72, 0.88, 0.56], loose: 34,
    // for places along the parting, front to back: [azimuth, elevation] a third of the way down, half way, near the end, and at the tip
    fall: [[0, [13, 51, 26, 30, 36, -2, 49, -32]], [0.14, [26, 56, 42, 30, 54, -4, 70, -28]], [0.34, [52, 60, 72, 30, 90, 4, 110, -13]], [0.54, [88, 62, 108, 30, 122, -4, 134, -38]], [0.76, [124, 60, 140, 26, 149, -20, 155, -56]], [1, [160, 52, 166, 18, 170, -28, 172, -62]]],
    under: [[70, 10, 12, 100, 0, 0.055], [46, -4, 14, 72, 0.02, 0.055], [28, -22, 15, 78, 0.05, 0.06], [8, -46, 14, 112, 0.1, 0.07], [-8, -58, 12, 124, 0.14, 0.07], [-22, -64, 11, 134, 0.16, 0.06]] },
  // brow-length and swept to one side in front, clear of the ears, tapering close to the head at the back
  curtains_short: { part: 0.16, high: 0.95, flick: 0.55, hang: [0.93, 0.3], curl: 0.035, lengths: [1, 0.86, 0.95, 0.76], loose: 30,
    fall: [[0, [12, 54, 25, 38, 38, 20, 54, 7]], [0.14, [26, 58, 42, 38, 57, 18, 74, 4]], [0.34, [54, 60, 72, 32, 86, 8, 102, -7]], [0.54, [90, 62, 108, 32, 121, 5, 131, -16]], [0.76, [126, 60, 141, 30, 149, 6, 154, -18]], [1, [160, 52, 166, 24, 170, 0, 172, -22]]],
    under: [[70, 16, 12, 100, 0, 0.055], [46, 0, 14, 70, 0.01, 0.05], [30, -8, 16, 74, 0.01, 0.045], [12, -24, 15, 108, 0.01, 0.045], [-4, -36, 13, 120, 0.01, 0.03], [-16, -44, 12, 128, 0.01, 0.02]] },
};
for (const [key, Y] of Object.entries(STYLES)) {
V = []; UV = []; Q = []; seed = 7;
const partDir = (s, x) => { const a = mix(38, 148, s) * D2R; return unit([x, Math.sin(a), Math.cos(a)]); };
const sideways = p => unit([p[2], 0, -p[0]]);
for (const [layer, count, off, high] of [[3, 18, 0.2, 0.07], [2, 22, 0.12, 0.1], [1, 25, 0.05, 0.13], [0, 28, 0.015, 0.155]]) for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
  const s = clamp((i + 0.5 * (layer % 2)) / (count - 0.5) + wob(0.012), 0, 1), front = 1 - ease(s / 0.34), rear = ease((s - 0.4) / 0.3), W = wave(s, side, layer), len = mix(layer < 2 ? 1 - 0.1 * (i % 3 === 1) : 0.94, Y.lengths[(layer + i) % 4], rear), sweep = side < 0 ? 1 : 0.8;
  const f = from(Y.fall, s), D = [0, 2, 4, 6].map((k, q) => [f[k] + (q ? W * [0, 3, 5, 7][q] : 0) + wob(1.5) + (side > 0 ? 3 * front * (q > 0) : 0), f[k + 1] + wob(1.5)]); for (let q = 2; q < 4; q++) D[q][1] = mix(D[1][1], D[q][1], len);
  const puff = Y.high * high * (1 + 0.45 * front * sweep + 0.25 * Math.sin(s * Math.PI)) * (1 + 0.14 * W) + wob(0.012), flick = Y.flick * (0.1 + 0.08 * rnd() + 0.05 * front + 0.07 * rear * rnd()), root = 0.014 + (3 - layer) * 0.012, ph = s * 19 + layer;
  ribbon([partDir(s, Y.part * (1 - 0.6 * s) + side * off * (1 - rear) + wob(0.13) * rear), ...D.map(([az, el]) => dirOf(side * az, el))], t => root + puff * (t < 0.3 ? Math.sin(t / 0.3 * Math.PI / 2) : mix(1, 0.42, ease((t - 0.3) / 0.6))) + 0.014 * Math.sin(t * 9 + W * 3), t => mix(0.08, 0.29, ease(t / 0.28)) * (1 - 0.74 * ease((t - 0.45) / 0.55)),
    { hang: mix(...Y.hang, rear), bend: (t, p) => { const u = ease((t - 0.68) / 0.32) ** 1.3, h = unit([p[0], 0, p[2]]), e = sideways(p), q = Y.curl * Math.sin(t * 7.5 + ph) * ease((t - 0.25) / 0.5); return [h[0] * flick * u + e[0] * q, (0.3 + 0.3 * rear) * flick * u, h[2] * flick * u + e[2] * q]; } });
}
// the hairline: pieces that grow up from the forehead, turn over and fall to their side, so the front edge is soft
for (const side of [-1, 1]) for (let i = 0; i < 22; i++) { const k = (i + 0.5) / 22, az = side * mix(0, 36, k) + Y.part * 30 * (1 - k) + wob(1.5), el = mix(38, 34, k) + wob(2), f = from(Y.fall, 0.16 * k), W = wave(k * 0.3, side, 5); ribbon([dirOf(az, el), dirOf(az + side * 5, el + mix(13, 9, k)), dirOf(az + side * mix(17, 15, k), el + mix(8, 6, k)), dirOf(side * (f[2] + 5 + W * 3), f[3] + 2), dirOf(side * (f[4] + 5 + W * 4), f[5] + wob(4))], t => 0.006 + (0.1 + 0.02 * W) * Math.sin(Math.min(1, t * 2) * Math.PI / 2), t => mix(0.1, 0.2, ease(t / 0.3)) * (1 - 0.7 * ease((t - 0.5) / 0.5)), { hang: 0.92 }); }
// the crown: pieces falling straight back over the end of the parting
for (let i = 0; i < 26; i++) { const k = i / 25, x = mix(-1, 1, (i * 0.618) % 1), s = mix(0.5, 0.88, k), W = wave(x, 1, 3), end = Y.fall[5][1]; ribbon([partDir(s, x * 0.12), dirOf(180 - x * 24, mix(66, 46, k)), dirOf(180 - x * 24 + W * 3, end[3] + 8), dirOf(180 - x * 22 + W * 5, mix(end[3], end[5], 0.8) + wob(6))], t => (0.12 + Y.high * 0.13 * Math.sin(Math.min(1, t * 3) * Math.PI / 2)) * mix(1, 0.55, t), t => mix(0.08, 0.28, ease(t / 0.35)) * (1 - 0.7 * ease((t - 0.45) / 0.55)), { hang: Y.hang[1] }); }
// under-hair growing from the sides and the back of the head, so no skin shows between the longer pieces
for (const [el0, el1, n, start, flick, lift] of Y.under) for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
  const az = side * mix(start, 180, i / (n - 1)) + wob(2.5), a = Math.abs(az), low = a < 114 ? Math.max(el1, -2) : el1, W = wave(a / 40, side, el0);
  ribbon([dirOf(az, el0), dirOf(az + side * 2, mix(el0, low, 0.5)), dirOf(az + side * (4 + 4 * W), low + wob(5))], t => 0.012 + lift * Math.sin(Math.min(1, t * 2.2) * Math.PI / 2), t => 0.28 * (1 - 0.68 * ease((t - 0.35) / 0.65)), { hang: Y.hang[1] * 0.7, bend: (t, p) => { const u = ease((t - 0.6) / 0.4), h = unit([p[0], 0, p[2]]), e = sideways(p), k = flick * (0.7 + 0.6 * W * W) * u, q = flick * 0.4 * Math.sin(t * 7 + a / 9); return [h[0] * k + e[0] * q, k * 0.5, h[2] * k + e[2] * q]; } });
}
// sideburns, close to the skin in front of each ear
for (const side of [-1, 1]) for (let i = 0; i < 7; i++) { const az = 71 + i * 2.6 + wob(0.6); ribbon([dirOf(side * az, 16), dirOf(side * (az + 1), 4), dirOf(side * (az + 3), -13 - 5 * rnd())], t => 0.012 + 0.012 * Math.sin(t * Math.PI), t => 0.1 * (1 - 0.6 * t), { hang: 0 }); }
// a few loose strands
for (let i = 0; i < Y.loose; i++) { const side = i % 2 ? 1 : -1, s = rnd() * 0.95, f = from(Y.fall, s), j = wob(6), up = 0.15 + 0.04 * rnd(); ribbon([partDir(s, Y.part + side * 0.03), ...[0, 2, 4, 6].map(k => dirOf(side * (f[k] + j), f[k + 1] + wob(4)))], t => 0.03 + up * Math.sin(Math.min(1, t * 2.4) * Math.PI / 2) * mix(1, 0.6, t), t => 0.05 * (1 - 0.6 * t), { hang: 0.9 * mix(1, Y.hang[1], ease((s - 0.4) / 0.3)), bend: (t, p) => { const u = ease((t - 0.65) / 0.35), h = unit([p[0], 0, p[2]]), k = 0.12 * Y.flick * u; return [h[0] * k, k * 0.4, h[2] * k]; } }); }

/* tie each point to the skin beneath it, so the hair follows any head */
const n = V.length, refs = new Uint16Array(n * 3), w = new Float32Array(n * 3), off = new Float32Array(n * 3);
V.forEach((p, v) => { const d = unit(add(p, C, -1)), h = hit(d) ?? near(d); if (!h) throw new Error('no skin under point ' + v + ' at ' + p); const t = tris[h.i]; for (let j = 0; j < 3; j++) { refs[v * 3 + j] = t[j]; w[v * 3 + j] = h.w[j]; } for (let k = 0; k < 3; k++) off[v * 3 + k] = p[k] - t.reduce((s, q, j) => s + P[q * 3 + k] * h.w[j], 0); });
const arrays = { refs: ['u2', refs], w: ['f4', w], off: ['f4', off], fv: ['u2', Uint16Array.from(Q.flat())], fuv: ['u2', Uint16Array.from(Q.flat())], uv: ['f4', Float32Array.from(UV.flat())] };
const head = { n, scale: [[5399, 11998, 1.398], [791, 881, 2.2048], [962, 5320, 1.8461]], a: {} }, blobs = []; let at = 0;
for (const k in arrays) { const [t, a] = arrays[k], b = Buffer.from(a.buffer), pad = (4 - (b.length % 4)) % 4; head.a[k] = [t, at, a.length]; blobs.push(b, Buffer.alloc(pad)); at += b.length + pad; }
let text = JSON.stringify(head); while ((Buffer.byteLength(text)) % 4) text += ' '; const size = Buffer.alloc(4); size.writeUInt32LE(Buffer.byteLength(text));
fs.writeFileSync(new URL(`hair_${key}.json`, data), JSON.stringify({ note: 'gzip data as base64, read by readPack in body.js', gz: zlib.gzipSync(Buffer.concat([size, Buffer.from(text), ...blobs]), { level: 9 }).toString('base64') })); console.log(key, n, 'points', Q.length, 'faces');
}
