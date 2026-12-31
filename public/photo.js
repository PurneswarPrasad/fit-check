// Works on a garment photo in the browser: shrinks it, cuts the garment out, and lifts its cloth and print.
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const ctx = c => c.getContext('2d', { willReadFrequently: true });
const drawn = (src, w, h) => { const c = canvas(w, h), x = ctx(c); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c; };
export const toBlob = async (c, clear, q = 0.84) => { const go = t => new Promise(r => c.toBlob(r, t, q)); let b = await go('image/webp'); if (b?.type !== 'image/webp') b = await go(clear ? 'image/png' : 'image/jpeg'); return b; };
export const toJpeg = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
// Redrawing also drops the hidden data in a photo, such as where it was taken.
export async function open(file, most = 1400, clear = false) {
  let b; try { b = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('This browser cannot open that photo. Try a JPEG or PNG, or take a screenshot of it.'); }
  const k = Math.min(1, most / Math.max(b.width, b.height)), c = canvas(b.width * k, b.height * k), x = ctx(c); if (!clear) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); } x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close(); return c;
}
export const small = (c, most) => { const k = Math.min(1, most / Math.max(c.width, c.height)); return drawn(c, c.width * k, c.height * k); };

/* the cut-out */
let model; const N = 320;
const load = () => (model ??= import('./lib/ort.wasm.min.mjs').then(async o => { o.env.wasm.numThreads = 1; o.env.wasm.wasmPaths = new URL('./lib/', import.meta.url).href; return { o, s: await o.InferenceSession.create(new URL('./data/cutout.onnx', import.meta.url).href, { executionProviders: ['wasm'] }) }; }).catch(e => { model = null; throw e; }));
export async function mask(photo) {
  const { o, s } = await load(), d = ctx(drawn(photo, N, N)).getImageData(0, 0, N, N).data, a = new Float32Array(3 * N * N); let top = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > top) top = d[i];
  const mean = [0.485, 0.456, 0.406], dev = [0.229, 0.224, 0.225]; for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) a[c * N * N + i] = (d[i * 4 + c] / top - mean[c]) / dev[c];
  const r = (await s.run({ [s.inputNames[0]]: new o.Tensor('float32', a, [1, 3, N, N]) }))[s.outputNames[0]].data; let lo = 1, hi = 0; for (const v of r) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const m = new Float32Array(N * N); for (let i = 0; i < m.length; i++) m[i] = Math.min(1, Math.max(0, ((r[i] - lo) / (hi - lo || 1) - 0.2) / 0.6)); return m;
}
export function bounds(m) { let l = N, t = N, r = 0, b = 0, n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x] > 0.5) { n++; l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); } return n > 400 ? [l / N, t / N, r / N, b / N] : null; }
// box: where the garment is; a hanger outside it is dropped
export function cut(photo, m, box) {
  const mc = canvas(N, N), mx = ctx(mc), im = mx.createImageData(N, N), g = box && [box[0] - 0.015, box[1] - 0.01, box[2] + 0.015, box[3] + 0.015].map(v => v * N);
  for (let i = 0; i < N * N; i++) { const x = i % N, y = (i / N) | 0; im.data[i * 4 + 3] = g && (x < g[0] || x > g[2] || y < g[1] || y > g[3]) ? 0 : m[i] * 255; } mx.putImageData(im, 0, 0);
  const c = drawn(photo, photo.width, photo.height), x = ctx(c); x.globalCompositeOperation = 'destination-in'; x.imageSmoothingQuality = 'high'; x.drawImage(mc, 0, 0, c.width, c.height); return c;
}
export function trim(c, box, most = 640) { const [l, t, r, b] = box, w = (r - l) * c.width, h = (b - t) * c.height, p = Math.max(w, h) * 0.04, S = Math.max(w, h) + 2 * p, k = Math.min(1, most / S), o = canvas(S * k, S * k), x = ctx(o); x.imageSmoothingQuality = 'high'; x.drawImage(c, l * c.width - (S - w) / 2, t * c.height - (S - h) / 2, S, S, 0, 0, o.width, o.height); return o; }

/* the cloth */
const crop = (c, b, most = 512) => { const w = (b[2] - b[0]) * c.width, h = (b[3] - b[1]) * c.height, k = Math.min(1, most / Math.max(w, h)), o = canvas(w * k, h * k), x = ctx(o); x.imageSmoothingQuality = 'high'; x.drawImage(c, b[0] * c.width, b[1] * c.height, w, h, 0, 0, o.width, o.height); return o; };
const hex = a => '#' + a.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
export function colour(photo, b) { const c = crop(photo, b, 60), d = ctx(c).getImageData(0, 0, c.width, c.height).data, s = [[], [], []]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k].push(d[i + k]); return hex(s.map(l => l.sort((p, q) => p - q)[l.length >> 1])); }
export function rough(m) { // a patch from the middle, when nothing better is known
  const b = bounds(m); if (!b) return null; const w = b[2] - b[0], h = b[3] - b[1], x = (b[0] + b[2]) / 2, y = b[1] + h * 0.52; return [x - w * 0.16, y - h * 0.14, x + w * 0.16, y + h * 0.14]; }
// One repeat of the cloth. The size is chosen where the far edge best matches the near one, then the join is blended.
// How far the cloth's stripes or checks lean from straight, in radians. 0 when it has no clear lines, or when they are meant to be diagonal.
function lean(c) {
  const w = c.width, h = c.height, d = ctx(c).getImageData(0, 0, w, h).data, l = i => d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]; let x = 0, y = 0, t = 0;
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i, a = l(p + 1) - l(p - 1), b = l(p + w) - l(p - w), m = a * a + b * b, q = 4 * Math.atan2(b, a); x += m * Math.cos(q); y += m * Math.sin(q); t += m; }
  const a = Math.atan2(y, x) / 4; return Math.hypot(x, y) > 0.3 * t && Math.abs(a) < 0.3 ? a : 0;
}
// The part of a cloth patch that is certainly on the garment
export function solid(m, b) {
  const full = q => { let n = 0, g = 0; for (let y = Math.floor(q[1] * N); y < q[3] * N; y++) for (let x = Math.floor(q[0] * N); x < q[2] * N; x++) { n++; if (m[y * N + x] > 0.6) g++; } return n && g / n > 0.985; }; if (full(b)) return b;
  const w = b[2] - b[0], h = b[3] - b[1]; for (let k = 0.95; k > 0.3; k -= 0.05) for (const v of [0.5, 0.3, 0.7, 0, 1]) for (const u of [0.5, 0.3, 0.7, 0, 1]) { const x = b[0] + (w - w * k) * u, y = b[1] + (h - h * k) * v, q = [x, y, x + w * k, y + h * k]; if (full(q)) return q; } return b;
}
export function repeat(photo, b) {
  let c = crop(photo, b, 420); const turn = lean(c); if (turn) { const o = canvas(c.width, c.height), x = ctx(o), k = c.width / ((b[2] - b[0]) * photo.width); x.imageSmoothingQuality = 'high'; x.translate(o.width / 2, o.height / 2); x.rotate(-turn); x.scale(k, k); x.drawImage(photo, -(b[0] + b[2]) / 2 * photo.width, -(b[1] + b[3]) / 2 * photo.height); c = o; }
  const w = c.width, h = c.height, x = ctx(c), im = x.getImageData(0, 0, w, h), d = im.data;
  // take out the broad light and shade, which would show up as blotches when repeated
  const lo = drawn(drawn(c, 5, 5), w, h), l = ctx(lo).getImageData(0, 0, w, h).data; let all = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) all[i % 4] += d[i]; all = all.map(v => v / (w * h)); const A = all[0] + all[1] + all[2]; for (let i = 0; i < d.length; i += 4) { const q = Math.min(1.6, Math.max(0.6, A / (l[i] + l[i + 1] + l[i + 2] || 1))) * 0.7 + 0.3; for (let k = 0; k < 3; k++) d[i + k] *= q; }
  // p: length of one repeat along a side of length n; q: how far the pattern slips sideways over it, as cloth is rarely quite straight in a photo
  const err = (n, o, at, s, p, q, si, sj) => { let e = 0, c = 0; for (let i = 0; i < s; i += si) for (let j = Math.max(0, -q); j < Math.min(o, o - q); j += sj) { const u = at(i, j), v = at(p + i, j + q); for (let k = 0; k < 3; k++) e += (d[u + k] - d[v + k]) ** 2; c++; } return e / c * (1 + 0.3 * (1 - p / n)) + q * q * 0.02; };
  const best = (n, o, at) => { const s = Math.max(4, Math.round(n * 0.1)), m = Math.round(o * 0.03); let g = [n - s, 0], gs = 1e18; for (let p = Math.round(n * 0.4); p <= n - s; p += 2) for (let q = -m; q <= m; q += 2) { const e = err(n, o, at, s, p, q, 5, 7); if (e < gs) { gs = e; g = [p, q]; } } const [P, Q] = g; gs = 1e18; for (let p = P - 2; p <= Math.min(n - s, P + 2); p++) for (let q = Q - 2; q <= Q + 2; q++) { const e = err(n, o, at, s, p, q, 1, 2); if (e < gs) { gs = e; g = [p, q]; } } return [...g, s]; };
  const [W, qx, sx] = best(w, h, (i, j) => (j * w + i) * 4), [H, qy, sy] = best(h, w, (i, j) => (i * w + j) * 4), o = canvas(W, H), ox = ctx(o), r = ox.createImageData(W, H), fade = (i, s) => (i < s ? i / s : 1);
  const lim = (v, m) => (v < 0 ? -v : v > m ? 2 * m - v : v), px = (x, y, k) => { x = lim(x, w - 1.001); y = lim(y, h - 1.001); const X = x | 0, Y = y | 0, f = x - X, g = y - Y, q = (Y * w + X) * 4 + k; return (d[q] * (1 - f) + d[q + 4] * f) * (1 - g) + (d[q + w * 4] * (1 - f) + d[q + w * 4 + 4] * f) * g; };
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) { const fx = fade(X, sx), fy = fade(y, sy), P = [[X, y, fx * fy], [X + W, y, (1 - fx) * fy], [X, y + H, fx * (1 - fy)], [X + W, y + H, (1 - fx) * (1 - fy)]], q = (y * W + X) * 4; for (let k = 0; k < 3; k++) { let v = 0; for (const [a, b2, f] of P) if (f) v += f * px(a + qy * b2 / H, b2 + qx * a / W, k); r.data[q + k] = v; } r.data[q + 3] = 255; }
  ox.putImageData(r, 0, 0); return { image: o, w: (b[2] - b[0]) * W / w, h: (b[3] - b[1]) * H / h };
}
// The single print, with the plain cloth round it made clear
export function print(photo, b, base) {
  const c = crop(photo, b, 512), x = ctx(c), im = x.getImageData(0, 0, c.width, c.height), d = im.data, B = [1, 3, 5].map(i => parseInt(base.slice(i, i + 2), 16)), w = c.width, h = c.height, s = (B[0] + B[1] + B[2]) || 1;
  for (let i = 0; i < d.length; i += 4) { const t = d[i] + d[i + 1] + d[i + 2], q = Math.min(3, Math.max(0.3, t / s)), hue = Math.hypot(d[i] - B[0] * q, d[i + 1] - B[1] * q, d[i + 2] - B[2] * q), lum = Math.abs(t - s) / 3, e = Math.max((hue * 1.6 - 24) / 26, (lum - 55) / 35), X = (i / 4) % w, Y = (i / 4 / w) | 0, rim = Math.min(1, Math.min(X, w - 1 - X, Y, h - 1 - Y) / 6); d[i + 3] = 255 * rim * Math.min(1, Math.max(0, e)); }
  x.putImageData(im, 0, 0); return c;
}
