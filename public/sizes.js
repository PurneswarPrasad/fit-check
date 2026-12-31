// Sizes and cuts. Turns "M, relaxed" into a garment's own measurements, then reshapes the ready-made pattern to them
// before it is put on the figure. Body rows: chest from EN 13402-3 letter codes (middle of each range), waist and hips
// from the same standard's drop between them; men's hips, lengths and ease are our own typical values.
export const LETTERS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
export const CHARTS = {
  women: { name: "Women's", height: 168, chest: [78, 86, 94, 102.5, 113, 125], waist: [62, 70, 78, 86.5, 99, 112], hips: [86, 94, 102, 109, 117, 127] },
  men: { name: "Men's", height: 178, chest: [82, 90, 98, 106, 114, 123.5], waist: [70, 78, 86, 94, 104, 115], hips: [86, 92, 98, 104, 111, 119] },
};
// ease: cloth beyond the body, cm around. box: how straight the sides hang. long: extra length, cm. leg: width of the leg against the hip.
export const CUTS = {
  slim: { name: 'Slim', ease: { tops: 5, outerwear: 10, dresses: 4, bottoms: 2 }, box: 0, long: -1, leg: 0.9 },
  regular: { name: 'Regular', ease: { tops: 11, outerwear: 16, dresses: 9, bottoms: 6 }, box: 0.35, long: 0, leg: 1 },
  relaxed: { name: 'Relaxed', ease: { tops: 19, outerwear: 24, dresses: 16, bottoms: 13 }, box: 0.7, long: 2, leg: 1.12 },
  oversized: { name: 'Oversized', ease: { tops: 32, outerwear: 36, dresses: 28, bottoms: 24 }, box: 1, long: 5, leg: 1.25 },
};
export const sizable = shape => ['tops', 'bottoms', 'dresses', 'outerwear'].includes(shape.cat);
export const sizeKey = i => (i.fit || i.cut ? `${i.fit || ''}/${i.cut || 'regular'}/${i.chart || ''}` : '');

// cloth to spare at the hips, cm: arms hang further out over a very wide top
export const spare = (i, m) => { const C = CHARTS[i.chart || 'women'], n = LETTERS.indexOf(i.fit), E = CUTS[i.cut || 'regular']; return n < 0 ? 0 : Math.max(0, mix(C.hips[n], Math.max(C.hips[n], C.chest[n]), E.box) + E.ease.tops * 0.8 - m.hips - 8); };

const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t)), ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// girth of a loop of cloth at height y, bridging openings as a buttoned-up garment would
export function around(pos, link, kind, use, y) {
  const pts = [];
  for (let i = 0; i < kind.length; i++) { if (kind[i]) continue; const a = link[i * 2], b = link[i * 2 + 1]; if (!use(a) || !use(b)) continue; const u = pos[a * 3 + 1] - y, v = pos[b * 3 + 1] - y; if (u * v > 0 || u === v) continue; const t = u / (u - v); pts.push([mix(pos[a * 3], pos[b * 3], t), mix(pos[a * 3 + 2], pos[b * 3 + 2], t)]); }
  if (pts.length < 8) return 0; pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = l => { const h = []; for (const p of l) { while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop(); } h.push(p); } return h.slice(0, -1); };
  const h = half(pts).concat(half(pts.reverse())); return h.reduce((s, p, i) => { const q = h[(i + 1) % h.length]; return s + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0);
}

// How the pattern must change for this item on this figure. `flat`: the garment as modelled on the figure, dm, before posing.
export function plan(it, S, m, height, flat, g) {
  const cut = CUTS[it.cut || 'regular'], reg = CUTS.regular, C = CHARTS[it.chart || 'women'], n = LETTERS.indexOf(it.fit), low = S.cat === 'bottoms', cm = m.scale;
  const torso = v => g.main[v] !== 1 && g.main[v] !== 2, now = {}; for (const k of ['chest', 'waist', 'hips']) now[k] = around(flat, g.link, g.kind, torso, m.levels[k]) * cm;
  const E = cut.ease[S.cat], want = {}, body = n < 0 ? { chest: m.chest, waist: m.waist, hips: m.hips } : { chest: C.chest[n], waist: C.waist[n], hips: C.hips[n] };
  if (n < 0) { const d = E - reg.ease[S.cat]; for (const k in now) want[k] = Math.max(now[k] + d * (low && k === 'waist' ? 0.1 : 1), body[k] + 1.5); if (!low) want.waist = mix(want.waist, Math.max(want.waist, want.chest), (cut.box - reg.box) / 0.65); }
  else { want.chest = body.chest + E; want.hips = body.hips + (low ? E : E * 0.7); want.waist = low ? body.waist + 2 : mix(body.waist + E, Math.max(want.chest, body.waist + E), cut.box); if (S.cat !== 'bottoms') want.hips = Math.max(want.hips, mix(want.hips, want.chest, cut.box)); }
  const k = {}; for (const q in now) k[q] = now[q] ? want[q] / now[q] : 0; const any = k.hips || k.waist || k.chest || 1; for (const q in k) k[q] ||= any;
  if (S.hold) k.chest = Math.min(k.chest, S.hold); const step = n < 0 ? 0 : (n - 2) * 1.6, stretch = n < 0 ? 1 : C.height / height;
  return { k, cut, low, stretch, more: (low ? step * 0.6 + cut.long * 0.4 : step + cut.long) / cm, leg: cut.leg, now, want, room: Object.fromEntries(Object.keys(now).filter(q => now[q] && !(low && q === 'chest')).map(q => [q, Math.round(want[q] - m[q])])), extra: Math.max(0, (low ? k.hips : k.chest) - 1) };
}

// Reshape. Returns the garment's true shape (`flat`) and the shape it starts to drape from (`start`), both in dm on the unposed figure.
export function tailor(T, S, pos, limb, base, axes, levels, floor, fv, shod) {
  const n = pos.length / 3, flat = pos.slice(), start = pos.slice(), { k, low, stretch, more, form } = T, legs = low && S.crotch;
  let top = -99, bot = 99; for (let v = 0; v < n; v++) if (limb[v * 5 + 1] + limb[v * 5 + 2] < 0.5) { top = Math.max(top, pos[v * 3 + 1]); bot = Math.min(bot, pos[v * 3 + 1]); }
  if (!low) top = Math.min(top, axes.shoulderY); const len = (top - bot), lr = Math.max(0.5, (stretch + more / len) * (form?.long || 1)), slack = q => 1 + (q - 1) * (q > 1 ? (low ? 0.92 : 0.8) : 1);
  const from = low ? levels.waist : levels.chest, spread = y => (form?.flare && !legs ? 1 + (form.flare - 1) * ease((from - y) / Math.max(1, from - bot)) : 1);
  const girth0 = y => { const { chest, waist, hips } = levels; return y > chest ? mix(k.chest, 1, ease((y - chest) / (axes.neckY - chest))) : y > waist ? mix(k.waist, k.chest, ease((y - waist) / (chest - waist))) : y > hips ? mix(k.hips, k.waist, ease((y - hips) / (waist - hips))) : k.hips; }, girth = y => girth0(y) * spread(y);
  for (let v = 0; v < n; v++) {
    const a = v * 3, x = pos[a], y = pos[a + 1], z = pos[a + 2], w = [0, 1, 2, 3, 4].map(q => limb[v * 5 + q]); if (!legs) { w[0] += w[3] + w[4]; w[3] = w[4] = 0; }
    for (const [out, soft] of [[flat, false], [start, true]]) {
      let X = 0, Y = 0, Z = 0; const put = (g, p) => { X += w[g] * p[0]; Y += w[g] * p[1]; Z += w[g] * p[2]; };
      let y2 = y < top ? top - (top - y) * lr : y; if (low && k.waist > 1.05) y2 -= Math.min(0.35, (k.waist - 1.05) * 1.6); if (low && (soft || shod)) y2 = Math.max(y2, floor + (shod ? soft ? 0.62 : 0.5 : 0.32) + 0.12 * (y - bot)); // rests on the shoe, or on the foot
      if (w[0]) { let q = girth(y); if (soft) { const e = Math.max(0, q - 1), fall = low && legs ? 0 : ease((levels.chest + 0.3 - y) / 3.5), an = Math.atan2(x, z - axes.mid(y)); q = slack(q) + e * 0.42 * fall * Math.sin(an * 9 + 1.3 * Math.sin(an * 2 + 1) + 0.25 * y); } const c = axes.mid(y); put(0, [x * q, y2, axes.mid(y2) + (z - c) * q]); }
      for (const g of [1, 2]) if (w[g]) { const A = axes.arm(g, [x, y, z]), q = 1 + (k.chest - 1) * 0.85, r = soft ? slack(q) : q, to = [x, y, z];
        for (const [t, off, part] of A.sides) { if (!part) continue; const s = t > 0 ? t * (stretch + more * 0.55 / A.len) : t, a0 = A.at(t), a1 = A.at(soft ? Math.min(s, Math.max(t, A.len + 0.75)) : s), h = (r - 1) * ease(t / 1.2); for (let i = 0; i < 3; i++) to[i] += part * (a1[i] - a0[i] + off[i] * h); } put(g, to); }
      for (const g of [3, 4]) if (w[g]) { const o = axes.leg(g, y), p = axes.leg(g, y2), q = k.hips * mix(1, T.leg * (form?.leg || 1), ease((levels.hips - y) / 3)), r = soft ? slack(q) : q; put(g, [p[0] + (x - o[0]) * r, y2, p[2] + (z - o[2]) * r]); }
      const W = w[0] + w[1] + w[2] + w[3] + w[4] || 1; out[a] = X / W; out[a + 1] = Y / W; out[a + 2] = Z / W;
    }
  }
  // under the arm the sleeve grows down and the side grows out: share the change between them, or the cloth folds through itself
  if (!low) { const nb = Array.from({ length: n }, () => new Set()), W = new Float32Array(n), up = (a, b, t) => ease((t - a) / (b - a)); for (let f = 0; f < fv.length; f += 4) for (let q = 0; q < 4; q++) { const a = fv[f + q], b = fv[f + (q + 1) % 4]; if (a !== b) { nb[a].add(b); nb[b].add(a); } }
    for (let v = 0; v < n; v++) { const X = Math.abs(base[v * 3]), Y = base[v * 3 + 1]; W[v] = up(0.9, 1.4, X) * up(3, 2.3, X) * up(2.6, 3.4, Y) * up(5.3, 4.7, Y); }
    for (const o of [flat, start]) { let d = o.map((q, i) => q - pos[i]); for (let r = 0; r < 24; r++) { const c = d.slice(); for (let v = 0; v < n; v++) if (W[v] && nb[v].size) for (let i = 0; i < 3; i++) { let t = 0; for (const j of nb[v]) t += c[j * 3 + i]; d[v * 3 + i] += (t / nb[v].size - c[v * 3 + i]) * 0.7 * W[v]; } } for (let i = 0; i < d.length; i++) o[i] = pos[i] + d[i]; } }
  return { flat, start };
}

// The figure's own centre lines, in its unposed shape
export function axesOf(P, joint, isArm, count) {
  const lo = -8, st = 0.4, bins = Array.from({ length: 48 }, () => [9, -9]); for (let v = 0; v < count; v++) { if (isArm[v]) continue; const b = bins[Math.floor((P[v * 3 + 1] - lo) / st)]; if (b) { b[0] = Math.min(b[0], P[v * 3 + 2]); b[1] = Math.max(b[1], P[v * 3 + 2]); } }
  const c = bins.map(b => (b[1] > b[0] ? (b[0] + b[1]) / 2 : null)), mid = y => { const f = Math.min(46.99, Math.max(0, (y - lo) / st - 0.5)), i = Math.floor(f); return mix(c[i] ?? 0, c[i + 1] ?? c[i] ?? 0, f - i); };
  const J = {}; for (const [g, s] of [[1, '.L'], [2, '.R']]) J[g] = ['upperarm01', 'lowerarm01', 'wrist'].map(b => joint(b + s + '____head')); for (const [g, s] of [[3, '.L'], [4, '.R']]) J[g] = ['upperleg01', 'lowerleg01', 'foot'].map(b => joint(b + s + '____head'));
  const leg = (g, y) => { const [h, k, f] = J[g], [a, b] = y > k[1] ? [h, k] : [k, f], t = (y - a[1]) / (b[1] - a[1]); return [mix2(a[0], b[0], Math.max(0, t)), y, mix2(a[2], b[2], Math.max(0, t))]; };
  const arm = (g, p) => { const [s, e, w] = J[g], sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], L1 = Math.hypot(...sub(e, s)), L2 = Math.hypot(...sub(w, e)), u = sub(e, s).map(v => v / L1), q = sub(w, e).map(v => v / L2);
    const at = t => (t < L1 ? s.map((v, i) => v + u[i] * t) : e.map((v, i) => v + q[i] * (t - L1))), t1 = dot(sub(p, s), u), t2 = L1 + dot(sub(p, e), q);
    // measured along the upper arm and along the forearm, and blended across the elbow so a sleeve never splits there
    const low = ease(((t1 + t2) / 2 - L1) / 1.2 + 0.5); return { len: L1 + L2, at, sides: [[t1, sub(p, s.map((v, i) => v + u[i] * t1)), 1 - low], [t2, sub(p, e.map((v, i) => v + q[i] * (t2 - L1))), low]] }; };
  return { mid, leg, arm, shoulderY: J[1][0][1] + 0.35, neckY: joint('neck01____head')[1] };
}
const mix2 = (a, b, t) => a + (b - a) * t;
