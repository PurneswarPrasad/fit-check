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

/* the garment on its own, also when someone is wearing it */
let parser; const people = () => (parser ??= import('./lib/vision/vision_bundle.mjs').then(V => V.ImageSegmenter.createFromOptions({ wasmLoaderPath: new URL('./lib/vision/vision_wasm_internal.js', import.meta.url).href, wasmBinaryPath: new URL('./lib/vision/vision_wasm_internal.wasm', import.meta.url).href }, { baseOptions: { modelAssetPath: new URL('./data/clothes.tflite', import.meta.url).href, delegate: 'CPU' }, outputCategoryMask: false, outputConfidenceMasks: true, runningMode: 'IMAGE' })).catch(e => { parser = null; throw e; }));
// Clothes only: no skin, hair, bags or background. Same size as the canvas it is given.
export async function clothes(c) {
  const s = await people(), r = s.segment(c), m = r.confidenceMasks[4], a = new Float32Array(m.getAsFloat32Array()), k = [1, 2, 3].map(i => r.confidenceMasks[i].getAsFloat32Array()); let skin = 0; for (let i = 0; i < a.length; i += 7) if (k[0][i] + k[1][i] + k[2][i] > 0.5) skin++; const o = { w: m.width, h: m.height, a, skin: skin * 7 / a.length }; r.close?.(); return o;
}
// Everything the parser sees, each as how surely a pixel is it: background, hair, body skin, face skin, clothes, other
export async function parts(c) { const r = (await people()).segment(c), m = r.confidenceMasks, o = { w: m[0].width, h: m[0].height, a: m.map(q => new Float32Array(q.getAsFloat32Array())) }; r.close?.(); return o; }
// The outline finder's small answer, at the size of the photo
export function grown(m, w, h) { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) { const fy = Math.min(N - 1.001, Math.max(0, (y + 0.5) / h * N - 0.5)), Y = fy | 0, g = fy - Y; for (let x = 0; x < w; x++) { const fx = Math.min(N - 1.001, Math.max(0, (x + 0.5) / w * N - 0.5)), X = fx | 0, f = fx - X, q = Y * N + X; a[y * w + x] = (m[q] * (1 - f) + m[q + 1] * f) * (1 - g) + (m[q + N] * (1 - f) + m[q + N + 1] * f) * g; } } return { w, h, a }; }

const near = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
// Leaves only this garment: cuts what else is worn above or below it. P: points in the pixels of the mask.
export function alone(c, m, P, kind, box, worn) {
  const { w, h, a } = m, pad = [(box[2] - box[0]) * 0.05, (box[3] - box[1]) * 0.05], out = a.slice(), d = worn ? ctx(c).getImageData(0, 0, w, h).data : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < box[0] - pad[0] || x > box[2] + pad[0] || y < box[1] - (worn ? pad[1] : 2) || y > box[3] + pad[1]) out[y * w + x] = 0;
  if (worn) {
    const line = kind === 'top' ? [P.hemL, P.hemM, P.hemR] : [P.waistL, P.waistR], sgn = kind === 'top' ? 1 : -1, tall = kind === 'top' ? P.hemM[1] - (P.pitL[1] + P.pitR[1]) / 2 : (P.hemM || P.hemLo)[1] - P.waistL[1], band = Math.max(4, Math.abs(tall) * (kind === 'top' ? 0.09 : 0.05));
    line.sort((p, q) => p[0] - q[0]); const at = x => { if (x <= line[0][0]) return line[0][1]; for (let i = 1; i < line.length; i++) if (x <= line[i][0]) return line[i - 1][1] + (line[i][1] - line[i - 1][1]) * (x - line[i - 1][0]) / (line[i][0] - line[i - 1][0] || 1); return line.at(-1)[1]; };
    const arms = kind === 'top' && P.cuffLo ? ['L', 'R'].flatMap(s => { const c0 = [(P['tip' + s][0] + P['pit' + s][0]) / 2, (P['tip' + s][1] + P['pit' + s][1]) / 2], up = Math.hypot(P['tip' + s][0] - P['pit' + s][0], P['tip' + s][1] - P['pit' + s][1]) * 0.55, c2 = [(P[`cuff${s}o`][0] + P[`cuff${s}i`][0]) / 2, (P[`cuff${s}o`][1] + P[`cuff${s}i`][1]) / 2]; const end = Math.hypot(P[`cuff${s}o`][0] - P[`cuff${s}i`][0], P[`cuff${s}o`][1] - P[`cuff${s}i`][1]) * 0.7; return [[P['elbow' + s], c2, end], [c0, P['elbow' + s], Math.max(up, end)]]; }) : [], onArm = (x, y) => arms.some(([e, q, r]) => near([x, y], e, q) < r);
    // the colours either side of the line, so the real edge can be found near it
    const mean = (lo, hi) => { const t = [0, 0, 0]; let n = 0; for (let x = Math.max(0, line[0][0] | 0); x < Math.min(w, line.at(-1)[0]); x += 2) for (let o = lo; o < hi; o += 2) { const y = Math.round(at(x) + sgn * o); if (y < 0 || y >= h || a[y * w + x] < 0.6 || onArm(x, y)) continue; const q = (y * w + x) * 4; n++; for (let k = 0; k < 3; k++) t[k] += d[q + k]; } return n > 30 ? t.map(v => v / n) : null; };
    const mine = mean(-3 * band, -band), other = mean(band, 3 * band), clear = mine && other && Math.hypot(...mine.map((v, i) => v - other[i])) > 38, cutAt = new Float32Array(w);
    for (let x = 0; x < w; x++) { cutAt[x] = at(x) + (clear ? 0 : sgn * band * 0.15); if (!clear) continue; let best = 1e9, e = 0; for (let o = -band; o <= band; o++) { const y = Math.round(at(x) + sgn * o); if (y < 0 || y >= h) continue; const q = (y * w + x) * 4; let p = 0, r = 0; for (let k = 0; k < 3; k++) { p += (d[q + k] - mine[k]) ** 2; r += (d[q + k] - other[k]) ** 2; } e += a[y * w + x] < 0.5 ? 0 : p > r ? 1 : -1; const cost = e + Math.abs(o) / band * 1.5; if (cost < best) { best = cost; cutAt[x] = at(x) + sgn * (o + 1); } } }
    // nothing well outside the lines between the points: shadows, other people's clothes, what stands behind
    if (kind === 'top') { const wide = Math.abs(P.pitR[0] - P.pitL[0]) * 0.13; for (const [a0, b0, sg] of [[P.pitL, P.hemL, -1], [P.pitR, P.hemR, 1]]) for (let y = Math.max(0, a0[1] | 0); y < h; y++) { const X = a0[0] + (b0[0] - a0[0]) * Math.min(1, (y - a0[1]) / (b0[1] - a0[1] || 1)) + sg * wide; for (let x = sg < 0 ? 0 : Math.max(0, Math.ceil(X)); sg < 0 ? x < Math.min(w, X) : x < w; x++) if (!onArm(x, y)) out[y * w + x] = 0; }
      for (const [a0, b0] of [[P.tipL, P.neckL], [P.neckR, P.tipR]]) for (let x = Math.max(0, a0[0] | 0); x < Math.min(w, b0[0]); x++) { const Y = a0[1] + (b0[1] - a0[1]) * (x - a0[0]) / (b0[0] - a0[0] || 1) - wide * 0.6; for (let y = 0; y < Math.min(h, Y); y++) out[y * w + x] = 0; } }
    const r = Math.max(2, Math.round((line.at(-1)[0] - line[0][0]) * 0.035)), smooth = cutAt.map((_, x) => { const l = Array.from(cutAt.slice(Math.max(0, x - r), x + r + 1)).sort((p, q) => p - q); return l[l.length >> 1]; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sgn * (y - smooth[x]) > 0 && !(kind === 'top' && onArm(x, y))) out[y * w + x] = 0;
  }
  // a garment lying on its own has no holes: pale stripes that look like the sheet beneath still belong to it
  if (!worn) {
    const poly = kind === 'top' ? [P.neckL, P.tipL, P.pitL, P.hemL, P.hemM, P.hemR, P.pitR, P.tipR, P.neckR, P.neckF] : kind === 'legs' ? [P.waistL, P.hemLo, P.hemLi, P.crotch, P.hemRi, P.hemRo, P.waistR] : [P.waistL, P.hemL, P.hemM, P.hemR, P.waistR];
    const f = canvas(w, h), q = ctx(f); q.beginPath(); poly.forEach((p, i) => (i ? q.lineTo(...p) : q.moveTo(...p))); q.closePath(); q.fill(); q.globalCompositeOperation = 'destination-out'; q.lineWidth = Math.max(3, (box[2] - box[0]) * 0.045); q.lineJoin = 'round'; q.stroke(); const F = q.getImageData(0, 0, w, h).data; for (let i = 0; i < out.length; i++) if (F[i * 4 + 3] > 128) out[i] = 1;
    const seen = new Uint8Array(w * h), go = []; for (let x = 0; x < w; x++) go.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) go.push(y * w, y * w + w - 1); while (go.length) { const p = go.pop(); if (seen[p] || out[p] >= 0.5) continue; seen[p] = 1; const x = p % w; if (x) go.push(p - 1); if (x < w - 1) go.push(p + 1); if (p >= w) go.push(p - w); if (p + w < w * h) go.push(p + w); } for (let i = 0; i < out.length; i++) if (!seen[i] && out[i] < 0.5) out[i] = 1;
  }
  // what shows inside an open neck (skin, a vest, the lining, a mannequin) is not the front of the garment
  if (kind === 'top' && P.neckF) {
    const D = d || ctx(c).getImageData(0, 0, w, h).data, [A, B, C] = [P.neckL, P.neckR, P.neckF], area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]), inside = (x, y, k) => { const u = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / area, v = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / area; return u > k && v > k && u + v < 1 - k; };
    if (Math.abs(area) > 60) {
      const tone = (x0, x1, y0, y1, use) => { const t = [[], [], []]; for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1); y += 2) for (let x = Math.max(0, x0 | 0); x < Math.min(w, x1); x += 2) if (out[y * w + x] > 0.6 && use(x, y)) for (let k = 0; k < 3; k++) t[k].push(D[(y * w + x) * 4 + k]); return t[0].length > 12 ? t.map(l => l.sort((p, q) => p - q)[l.length >> 1]) : null; };
      const hole = tone(Math.min(A[0], C[0]), Math.max(B[0], C[0]), Math.min(A[1], B[1]), C[1], (x, y) => inside(x, y, 0.16)), cloth = tone(P.pitL[0], P.pitR[0], Math.min(P.tipL[1], P.tipR[1]), P.hemM[1], (x, y) => !inside(x, y, -0.25)), far = (q, t) => Math.hypot(D[q] - t[0], D[q + 1] - t[1], D[q + 2] - t[2]);
      // a colour the cloth itself has, such as one of its stripes, says nothing about what is inside the neck
      let like = 0, all = 0; if (hole) for (let y = Math.max(0, C[1] | 0); y < Math.min(h, P.hemM[1]); y += 3) for (let x = Math.max(0, P.pitL[0] | 0); x < Math.min(w, P.pitR[0]); x += 3) if (out[y * w + x] > 0.6) { all++; if (far((y * w + x) * 4, hole) < 38) like++; }
      if (hole && cloth && like < all * 0.08 && Math.hypot(...hole.map((v, i) => v - cloth[i])) > 40) {
        const L = A[0] - (B[0] - A[0]) * 0.3, R = B[0] + (B[0] - A[0]) * 0.3, T = Math.min(A[1], B[1]) - 12, Z = C[1] + 8, got = new Uint8Array(w * h), go = []; for (let y = Math.max(0, T | 0); y < Math.min(h, Z); y++) for (let x = Math.max(0, L | 0); x < Math.min(w, R); x++) if (inside(x, y, 0.05)) go.push(y * w + x);
        while (go.length) { const p = go.pop(), x = p % w, y = (p - x) / w; if (got[p] || x < L || x > R || y < T || y > Z || far(p * 4, hole) >= far(p * 4, cloth) * 0.9) continue; got[p] = 1; out[p] = 0; if (x) go.push(p - 1); if (x < w - 1) go.push(p + 1); if (y) go.push(p - w); if (y < h - 1) go.push(p + w); }
      }
    }
  }
  // drop stray scraps
  const id = new Int32Array(w * h), sizes = [0], st = []; for (let i = 0; i < out.length; i++) { if (id[i] || out[i] < 0.5) continue; const n = sizes.length; let k = 0; st.push(i); id[i] = n; while (st.length) { const p = st.pop(), x = p % w; k++; for (const q of [x && p - 1, x < w - 1 && p + 1, p - w, p + w]) if (q !== false && q !== 0 && q >= 0 && q < out.length && !id[q] && out[q] >= 0.5) { id[q] = n; st.push(q); } } sizes.push(k); }
  const most = Math.max(...sizes); for (let i = 0; i < out.length; i++) if (id[i] && sizes[id[i]] < most * 0.04) out[i] = 0; return { w, h, a: out };
}
export function boundsOf(m) { let l = m.w, t = m.h, r = 0, b = 0; for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] > 0.5) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); } return r ? [l / m.w, t / m.h, r / m.w, b / m.h] : null; }
const maskCanvas = m => { const c = canvas(m.w, m.h), x = ctx(c), im = x.createImageData(m.w, m.h); for (let i = 0; i < m.a.length; i++) im.data[i * 4 + 3] = Math.max(0, Math.min(1, (m.a[i] - 0.35) / 0.3)) * 255; x.putImageData(im, 0, 0); return c; };
export function cutOut(photo, m) { const c = drawn(photo, photo.width, photo.height), x = ctx(c); x.globalCompositeOperation = 'destination-in'; x.imageSmoothingQuality = 'high'; x.drawImage(maskCanvas(m), 0, 0, c.width, c.height); return c; }

// The picture that goes on the figure: the garment's own pixels, with the cloth carried on past its edges and across anything
// that was in the way, and the broadest light and shade softened because the figure has its own.
export function plate(photo, m, most = 1280) {
  const b = boundsOf(m), px = 0.03, L = Math.max(0, b[0] - px), T = Math.max(0, b[1] - px), R = Math.min(1, b[2] + px), B = Math.min(1, b[3] + px), w0 = (R - L) * photo.width, h0 = (B - T) * photo.height, k = Math.min(1, most / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
  const part = (src, sw, sh) => { const c = canvas(w, h), x = ctx(c); x.imageSmoothingQuality = 'high'; x.drawImage(src, L * sw, T * sh, (R - L) * sw, (B - T) * sh, 0, 0, w, h); return ctx(c).getImageData(0, 0, w, h); };
  const im = part(photo, photo.width, photo.height), al = part(maskCanvas(m), m.w, m.h).data, d = im.data, A = new Float32Array(w * h), lum = i => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  // the edge is where hair, skin and background creep in, so the cloth is taken from a little inside it and carried back out
  const inset = Math.max(2, Math.round(Math.max(w, h) / 160)), run = (src, dx, dy) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let k = -inset; k <= inset; k++) { const p = x + k * dx, q = y + k * dy; v = Math.min(v, p < 0 || q < 0 || p >= w || q >= h ? 0 : src[q * w + p]); if (!v) break; } o[y * w + x] = v; } return o; };
  const a0 = new Float32Array(w * h); for (let i = 0; i < a0.length; i++) a0[i] = al[i * 4 + 3] / 255; A.set(run(run(a0, 1, 0), 0, 1));
  // averages at ever coarser sizes; each gap is filled from the finest one that knows it
  const lev = [{ w, h, c: new Float32Array(w * h * 3), a: A }]; for (let i = 0; i < w * h; i++) for (let q = 0; q < 3; q++) lev[0].c[i * 3 + q] = d[i * 4 + q] * A[i];
  while (lev.at(-1).w > 1 || lev.at(-1).h > 1) { const p = lev.at(-1), W = (p.w + 1) >> 1, H = (p.h + 1) >> 1, c = new Float32Array(W * H * 3), a = new Float32Array(W * H); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x, j = (y >> 1) * W + (x >> 1); a[j] += p.a[i] / 4; for (let q = 0; q < 3; q++) c[j * 3 + q] += p.c[i * 3 + q] / 4; } lev.push({ w: W, h: H, c, a }); }
  const near2 = (x, y) => { let r = [0, 0, 0], left = 1; for (let l = 1; l < lev.length && left > 0.02; l++) { const p = lev[l], fx = Math.min(p.w - 1.001, Math.max(0, (x + 0.5) / 2 ** l - 0.5)), fy = Math.min(p.h - 1.001, Math.max(0, (y + 0.5) / 2 ** l - 0.5)), X = Math.max(0, fx | 0), Y = Math.max(0, fy | 0), f = fx - X, g = fy - Y; let a = 0; const c = [0, 0, 0]; for (const [i, j, t] of [[0, 0, (1 - f) * (1 - g)], [1, 0, f * (1 - g)], [0, 1, (1 - f) * g], [1, 1, f * g]]) { const q = Math.min(p.h - 1, Y + j) * p.w + Math.min(p.w - 1, X + i); a += p.a[q] * t; for (let s = 0; s < 3; s++) c[s] += p.c[q * 3 + s] * t; } if (a < 0.004) continue; const t = Math.min(left, a * 3); for (let s = 0; s < 3; s++) r[s] += c[s] / a * t; left -= t; } return r.map(v => v / (1 - left || 1)); };
  const soft = Math.max(1, Math.round(Math.log2(Math.max(w, h) / 7))), P = lev[Math.min(soft, lev.length - 1)], Lm = new Float32Array(P.w * P.h); let all = 0, n = 0; for (let i = 0; i < Lm.length; i++) { const l = 0.3 * P.c[i * 3] + 0.59 * P.c[i * 3 + 1] + 0.11 * P.c[i * 3 + 2]; Lm[i] = P.a[i] > 0.08 ? l / P.a[i] : -1; all += l; n += P.a[i]; } all /= n || 1; for (let i = 0; i < Lm.length; i++) if (Lm[i] < 0) Lm[i] = all;
  const light = (x, y) => { const fx = Math.min(P.w - 1.001, Math.max(0, x / w * P.w - 0.5)), fy = Math.min(P.h - 1.001, Math.max(0, y / h * P.h - 0.5)), X = fx | 0, Y = fy | 0, f = fx - X, g = fy - Y, q = Y * P.w + X, X1 = P.w > 1 ? 1 : 0, Y1 = P.h > 1 ? P.w : 0; return (Lm[q] * (1 - f) + Lm[q + X1] * f) * (1 - g) + (Lm[q + Y1] * (1 - f) + Lm[q + X1 + Y1] * f) * g; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = A[i], g = Math.min(1.35, Math.max(0.75, all / (light(x, y) || 1))) ** 0.4, f = a < 1 ? near2(x, y) : null; for (let q = 0; q < 3; q++) d[i * 4 + q] = (f ? d[i * 4 + q] * a + f[q] * (1 - a) : d[i * 4 + q]) * g; d[i * 4 + 3] = 255; }
  const c = canvas(w, h); ctx(c).putImageData(im, 0, 0); return { image: c, at: [L, T, R - L, B - T] };
}
