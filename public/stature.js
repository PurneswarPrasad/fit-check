// Reads body proportions from a full-length photo. All of it runs in this browser: the photo is never sent anywhere.
// Lengths found in a photo are shares of the person's height in it, so the height they typed gives them their size.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mid = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const here = f => new URL(f, import.meta.url).href;
let finder;
const find = () => (finder ??= import('./lib/vision/vision_bundle.mjs').then(V => V.PoseLandmarker.createFromOptions({ wasmLoaderPath: here('./lib/vision/vision_wasm_internal.js'), wasmBinaryPath: here('./lib/vision/vision_wasm_internal.wasm') }, { baseOptions: { modelAssetPath: here('./data/pose.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 3 })).catch(e => { finder = null; throw e; }));

// A square part of the photo, with what is background, hair, skin and clothes in it. parts: photo.js's `parts`.
async function look(photo, parts, x, y, S) {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = '#ccc'; g.fillRect(0, 0, n, n); g.imageSmoothingQuality = 'high'; g.drawImage(photo, x, y, S, S, 0, 0, n, n);
  const m = await parts(c), at = (k, u, v) => { const i = Math.floor((u - x) / S * m.w), j = Math.floor((v - y) / S * m.h); return i < 0 || j < 0 || i >= m.w || j >= m.h ? (k ? 0 : 1) : m.a[k][j * m.w + i]; };
  return { x, y, S, step: S / m.w, at, on: (u, v) => at(0, u, v) < 0.5 };
}
// How far the person reaches from a point in one direction, up to a limit
const reach = (q, x, y, dx, dy, most, is = q.on, gap = 0) => { let d = 0, far = 0; while (d < most && d - far <= gap) { if (is(x + dx * d, y + dy * d)) far = d + q.step; d += q.step; } return Math.min(far, most); }; // gap: a hole this small is stepped over

// photo: a canvas. Returns { stop } when it cannot be used, or what was found.
export async function stance(photo, parts) {
  const W = photo.width, H = photo.height, r = (await find()).detect(photo), all = r.landmarks.map(l => l.map(q => ({ x: q.x * W, y: q.y * H, v: q.visibility ?? 1 }))).sort((a, b) => Math.abs(b[28].y - b[0].y) - Math.abs(a[28].y - a[0].y)), p = all[0];
  if (!p) return { stop: 'Nobody could be found in this photo. Please use one that shows you from head to toe.' };
  const feet = [27, 28, 29, 30, 31, 32].map(i => p[i]); if (feet.some(q => q.y > H * 1.005) || mid(feet.map(q => q.v)) < 0.35 || Math.min(p[0].y, p[2].y, p[5].y) < 0) return { stop: 'The whole body has to be in the photo, from the top of the head to the feet.' };
  const D = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y), y0 = p[0].y, y1 = Math.max(...feet.map(q => q.y)), rough = y1 - y0, xs = p.map(q => q.x), cx = (Math.min(...xs) + Math.max(...xs)) / 2, S = rough * 1.35, q = await look(photo, parts, cx - S / 2, (y0 + y1) / 2 - S / 2 - rough * 0.04, S);
  const wide = y => { let n = 0; for (let x = cx - S * 0.35; x < cx + S * 0.35; x += q.step) if (q.on(x, y)) n += q.step; return n; }; let top = y0, bot = p[29].y, miss = 0;
  while (top > q.y && miss < 3) { top -= q.step; miss = wide(top) > rough * 0.02 ? 0 : miss + 1; } top += q.step * miss; miss = 0; while (bot < Math.min(H, q.y + S) && miss < 3) { bot += q.step; miss = wide(bot) > rough * 0.02 ? 0 : miss + 1; } bot -= q.step * miss;
  const tall = bot - top, side = D(11, 12) / tall < 0.1; if (tall < 250) return { stop: 'You are too small in this photo. Please use a larger one, or stand closer with your feet still in view.' };
  if (Math.abs(p[25].y - p[23].y) < 0.12 * tall || Math.abs(p[27].y - p[25].y) < 0.12 * tall) return { stop: 'Please use a photo where you stand up straight.' };
  // the crown is under the hair: the forehead's top is easier to find than the skull's
  const avg = (a, b, k) => (p[a][k] + p[b][k]) / 2, heel = bot, out = { side, tall, top, bot, p, several: all.length > 1, share: {}, wide: {} }, A = out.share, B = out.wide;
  const near = (a, b, i) => (side ? (p[a].v > p[b].v ? p[a] : p[b])[i] : avg(a, b, i));
  A.shoulder = D(11, 12) / tall; A.neck = (near(11, 12, 'y') - top) / tall; A.hip = (heel - near(23, 24, 'y')) / tall; A.knee = (heel - near(25, 26, 'y')) / tall;
  const arm = (a, b, c) => (D(a, b) + D(b, c)) / tall; A.arm = side ? (p[13].v > p[14].v ? arm(11, 13, 15) : arm(12, 14, 16)) : (arm(11, 13, 15) + arm(12, 14, 16)) / 2;
  // bare arms and the neck are the only places where the body itself shows, whatever is worn
  const bare = []; for (const [e, w] of [[13, 15], [14, 16]]) { if (side && p[e].v < Math.max(p[13].v, p[14].v)) continue; const L = D(e, w); if (p[w].v < 0.5 || L < tall * 0.06) continue; const mx = (p[e].x + p[w].x) / 2, my = (p[e].y + p[w].y) / 2, z = await look(photo, parts, mx - L * 0.8, my - L * 0.8, L * 1.6), dx = (p[w].x - p[e].x) / L, dy = (p[w].y - p[e].y) / L, skin = (u, v) => z.at(2, u, v) > 0.5;
    for (const [k, t] of [['fore', 0.3], ['fore', 0.38], ['wrist', 0.8], ['wrist', 0.86]]) { const x = p[e].x + dx * L * t, y = p[e].y + dy * L * t, a = reach(z, x, y, dy, -dx, L * 0.4, skin), b = reach(z, x, y, -dy, dx, L * 0.4, skin); if (a + b > tall * 0.012 && a < L * 0.39 && b < L * 0.39) bare.push([k, (a + b) / tall]); } }
  for (const k of ['fore', 'wrist']) B[k] = mid(bare.filter(b => b[0] === k).map(b => b[1]));
  // outline of the trunk, clothes included. Arms are kept out by stopping at them.
  const sh = near(11, 12, 'y'), hp = near(23, 24, 'y'), T = (hp - sh) * 1.5, body = await look(photo, parts, avg(11, 23, 'x') / 2 + avg(12, 24, 'x') / 2 - T / 2, sh - T * 0.12, T), armAt = (e, w, s, y) => { const [a, b] = y < p[e].y ? [p[s], p[e]] : [p[e], p[w]], t = clamp((y - a.y) / (b.y - a.y || 1), 0, 1); return a.x + (b.x - a.x) * t; };
  for (const [k, t] of [['chest', 0.32], ['waist', 0.68], ['hips', 0.95]]) {
    const l = []; for (const d of [-0.04, -0.02, 0, 0.02, 0.04]) {
      const y = sh + (hp - sh) * (t + d), c = avg(11, 12, 'x') * (1 - t) + avg(23, 24, 'x') * t, stop = side ? [tall * 0.2, tall * 0.2] : [[13, 15, 11], [14, 16, 12]].map(([e, w, a]) => Math.abs(armAt(e, w, a, y) - c) - tall * 0.018), first = p[11].x > p[12].x ? 0 : 1;
      l.push((reach(body, c, y, 1, 0, stop[first], body.on, tall * 0.006) + reach(body, c, y, -1, 0, stop[1 - first], body.on, tall * 0.006)) / tall); }
    B[k] = mid(l); }
  return out;
}

/* ---------- from shares to sizes ---------- */

// What each share is on the figure itself, found by running `stance` on pictures of it. [man, woman]
const FIG = { shoulder: [0.190, 0.1735], hip: [0.538, 0.538], hipSide: [0.537, 0.533], knee: [0.311, 0.307], kneeSide: [0.311, 0.299], arm: [0.305, 0.287], armSide: [0.323, 0.305], fore: [0.0425, 0.0395], wrist: [0.0285, 0.0245], face: [0.0905, 0.0888], facew: [0.0811, 0.082] };
// The figure's own usual sizes, as shares of height
const USUAL = { shoulder: [0.254, 0.233], inseam: [0.492, 0.473], arm: [0.298, 0.280] };
// Usual girths at a body mass index of 22, and how much each grows with every point of it, from body surveys of adults. [man, woman]
const GIRTH = { chest: [0.530, 0.0135, 0.540, 0.0115], waist: [0.445, 0.0140, 0.424, 0.0130], hips: [0.533, 0.0088, 0.586, 0.0110] }, HAIR = 0.988;
const girth = (k, b, female) => { const [a, da, c, dc] = GIRTH[k]; return (a + da * (b - 22)) * (1 - female) + (c + dc * (b - 22)) * female; };
// Usual chest, waist and hips in cm for a height and weight. known: sizes already given, which say whether this person is broader or slimmer than their weight suggests.
export function usualGirths({ height, weight, female }, known = {}) {
  const b = weight / (height / 100) ** 2, l = Object.keys(GIRTH).filter(k => known[k]).map(k => 22 + (known[k] / height - girth(k, 22, female)) / (girth(k, 23, female) - girth(k, 22, female)));
  const like = clamp(l.length ? (b + l.reduce((p, q) => p + q, 0) / l.length) / 2 : b, 14, 55); return Object.fromEntries(Object.keys(GIRTH).map(k => [k, girth(k, like, female) * height]));
}
const round = (a, b) => { const p = a / 2, q = b / 2; return Math.PI * (3 * (p + q) - Math.sqrt((3 * p + q) * (p + 3 * q))) * 1.02; };

// front, side: what `stance` returned, either may be missing. person: { height (cm), female 0..1 }. loose: the clothes stand away from the body.
// Returns sizes in cm and kg, and how each was found: 'seen' was measured in the photo, 'part' leans partly on what is usual.
export function sizes(front, side, { height, female }, loose = true, guess = 22.5) {
  const g = k => FIG[k][0] * (1 - female) + FIG[k][1] * female, u = k => USUAL[k][0] * (1 - female) + USUAL[k][1] * female, S = (o, k, w = 'share') => (o?.[w]?.[k] ? o[w][k] / HAIR : null), out = {}, how = {}, mean = l => { const v = l.filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const put = (k, v, h) => { out[k] = Math.round(v * height * 10) / 10; how[k] = h; }, pull = (r, t, lo, hi) => clamp(1 + (r - 1) * t, lo, hi);
  if (S(front, 'shoulder')) put('shoulder', u('shoulder') * pull(S(front, 'shoulder') / g('shoulder'), 0.75, 0.86, 1.16), 'seen');
  const arm = mean([S(front, 'arm') && S(front, 'arm') / g('arm'), S(side, 'arm') && S(side, 'arm') / g('armSide')]); if (arm) put('arm', u('arm') * pull(arm, 0.8, 0.9, 1.12), 'seen');
  // hips are hidden under clothes, so the knees, which show better, count as well
  const leg = mean([S(front, 'hip') && 1 + (S(front, 'hip') / g('hip') - 1) * 2, S(front, 'knee') && 1 + (S(front, 'knee') / g('knee') - 1) * 1.4, S(side, 'hip') && 1 + (S(side, 'hip') / g('hipSide') - 1) * 2, S(side, 'knee') && 1 + (S(side, 'knee') / g('kneeSide') - 1) * 1.4]); if (leg) put('inseam', u('inseam') * pull(leg, 0.6, 0.9, 1.08), loose ? 'part' : 'seen');
  // the outline: the body itself in close clothes, only the most it could be in loose ones
  const lay = {}; for (const [k, t] of [['chest', 0.7], ['waist', 0.76], ['hips', 0.74]]) { const w = S(front, k, 'wide'), d = S(side, k, 'wide'); if (w && w < 0.36) lay[k] = round(w, d && d < 0.36 && d > w * 0.45 ? d : w * t); }
  const usual = (k, b) => girth(k, b, female), all = lay.chest && lay.waist && lay.hips, total = b => usual('chest', b) + usual('waist', b) + usual('hips', b), bmiOf = v => 22 + (v - total(22)) / (total(23) - total(22)); let b;
  if (all && !loose) { const k = 0.96; b = clamp(bmiOf((lay.chest + lay.waist + lay.hips) * k), 15, 45); for (const q in lay) put(q, lay[q] * k, 'seen'); how.weight = 'seen'; }
  else {
    const skin = mean([S(front, 'fore', 'wide') && 22.5 + (S(front, 'fore', 'wide') / g('fore') - 1) * 60, S(front, 'wrist', 'wide') && 22.5 + (S(front, 'wrist', 'wide') / g('wrist') - 1) * 35]); b = guess + (skin ? clamp((skin - 22.5) * 0.5, -3.5, 6) : 0);
    if (all) { const most = bmiOf((lay.chest + lay.waist + lay.hips) * 0.95), wide = most - 6; b = Math.min(Math.max(b, wide), most); } for (const q in GIRTH) put(q, Math.min(usual(q, b), lay[q] ? lay[q] * 0.95 : 9), 'part'); how.weight = 'part';
  }
  out.weight = Math.round(b * (height / 100) ** 2 * 2) / 2; return { sizes: out, how };
}
// How large the head is against the figure's. face: { h, w } as shares of height, seen from the front.
export const headOf = (face, female) => { const g = k => FIG[k][0] * (1 - female) + FIG[k][1] * female; return clamp(Math.sqrt(face.h / HAIR / g('face') * (face.w / HAIR / g('facew'))), 0.92, 1.1); };
