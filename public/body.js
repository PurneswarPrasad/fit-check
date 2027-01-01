// The figure's geometry: morphs a CC0 MakeHuman body until it matches a person's measurements,
// then puts it in a relaxed pose. No drawing and no page code in here. Units: decimetres until `scale`.
import { usualParts, PARTS } from './build.js';

const TYPES = { u2: Uint16Array, i2: Int16Array, u1: Uint8Array, f4: Float32Array };
const N_BODY = 13380; // vertices below this are skin; the rest are helpers and joint markers

export async function readPack(response) {
  const text = atob((await response.json()).gz), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const at = (type, off, len) => new TYPES[type](buf, 4 + n + off, len);
  return { head, at };
}

export function openProxy({ head, at }) {
  const p = { n: head.n, scale: head.scale };
  for (const k in head.a) p[k] = at(...head.a[k]);
  return p;
}

// Two more shape controls, worked out from the mesh. At full strength one takes 3 cm off the front of the belly, the other draws the sides of the waist in by a tenth.
function bell(pos, mid, half, move) {
  const idx = [], d = [];
  for (let v = 0; v < N_BODY; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; if (Math.abs(y - mid) > half || Math.abs(x) > 2.4) continue;
    const m = move(x, z, Math.cos((y - mid) / half * Math.PI / 2) ** 2); if (Math.abs(m[0]) + Math.abs(m[1]) > 0.0005) { idx.push(v); d.push([m[0], 0, m[1]]); }
  }
  return { idx: Uint16Array.from(idx), n: idx.length, v: Int16Array.from([0, 1, 2].flatMap(k => d.map(p => Math.round(p[k] * 1000)))) };
}

// A fuller jaw and the soft part under the chin, which the mesh's own weight controls leave slim. At full strength the jaw is about 2 cm wider.
function jawFull(pos) {
  const idx = [], d = [], hill = (v, mid, half) => Math.max(0, 1 - ((v - mid) / half) ** 2) ** 2;
  for (let v = 0; v < N_BODY; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; if (y < 5.7 || y > 7.5 || Math.abs(x) > 1.1 || z < -0.1) continue;
    const side = hill(y, 6.6, 0.75) * step01(0.15, 0.5, Math.abs(x)) * step01(-0.1, 0.35, z), chin = hill(y, 6.15, 0.45) * hill(x, 0, 0.75) * step01(0.35, 0.8, z);
    const m = [Math.sign(x) * 0.1 * side, -0.14 * chin, 0.03 * side + 0.05 * chin]; if (Math.max(...m.map(Math.abs)) > 0.0005) { idx.push(v); d.push(m); }
  }
  return { idx: Uint16Array.from(idx), n: idx.length, v: Int16Array.from([0, 1, 2].flatMap(k => d.map(p => Math.round(p[k] * 1000)))) };
}

export function openBody({ head, at }) {
  const A = {};
  for (const k in head.arrays) A[k] = at(...head.arrays[k]);
  const T = {};
  for (const k in head.targets) {
    const [io, vo, n] = head.targets[k];
    const d = at('u2', io, n), idx = new Uint16Array(n);
    for (let i = 0, s = 0; i < n; i++) idx[i] = s += d[i];
    T[k] = { idx, v: at('i2', vo, n * 3), n };
  }
  T['belly-flat'] = bell(A.pos, 1.5, 2.2, (x, z, q) => [0, -0.3 * q * step01(-0.2, 0.8, z)]); T['waist-in'] = bell(A.pos, 2.1, 1.7, (x, z, q) => [-0.1 * x * q, 0]);
  T['jaw-full'] = jawFull(A.pos);
  const N = A.pos.length / 3;
  const bones = head.bones, bi = {};
  bones.forEach((b, i) => (bi[b.name] = i));
  bones.forEach(b => (b.p = b.parent == null ? -1 : bi[b.parent] ?? -1));
  const order = [], seen = new Set();
  const visit = i => { if (i < 0 || seen.has(i)) return; visit(bones[i].p); seen.add(i); order.push(i); };
  bones.forEach((_, i) => visit(i));

  // torso vertices: everything not driven by arms, hands or the head
  const limb = bones.map(b => /arm|wrist|finger|metacarpal|shoulder/.test(b.name));
  const isArm = new Uint8Array(N);
  for (let v = 0; v < N_BODY; v++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (limb[A.wi[v * 4 + k]]) w += A.wv[v * 4 + k];
    isArm[v] = w > 0.5 ? 1 : 0;
  }
  const edges = new Map();
  for (let f = 0; f < A.faces.length; f += 4)
    for (let k = 0; k < 4; k++) {
      const a = A.faces[f + k], b = A.faces[f + (k + 1) % 4];
      if (isArm[a] || isArm[b]) continue;
      const lo = Math.min(a, b), hi = Math.max(a, b), y = (A.pos[a * 3 + 1] + A.pos[b * 3 + 1]) / 2;
      if (y > -1.6 && y < 5) edges.set(lo * 65536 + hi, [lo, hi]);
    }
  const tape = [...edges.values()].flat();
  // reference vertex nearest a point of the unmorphed body, used to follow a level as the body changes
  const near = (x, y, z) => {
    let best = 0, bd = 1e9;
    for (let v = 0; v < N_BODY; v++) {
      const d = (A.pos[v * 3] - x) ** 2 + (A.pos[v * 3 + 1] - y) ** 2 + (A.pos[v * 3 + 2] - z) ** 2;
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  };
  return { A, T, N, bones, bi, order, tape, joints: head.joints, near, isArm };
}

/* ---------- shape ---------- */

const tri = x => [Math.max(0, 1 - 2 * x), 1 - Math.abs(2 * x - 1), Math.max(0, 2 * x - 1)];

// s: {female 0..1, muscle 0..1, weight 0..1+, height -1..1, face:[a,b,c], tweaks:{name: -1..1}}
export function morphWeights(s) {
  const w = {}, add = (k, x) => { if (x) w[k] = (w[k] || 0) + x; };
  const M = tri(s.muscle), W = tri(s.weight), L = ['min', 'average', 'max'];
  for (const [g, gx] of [['female', s.female], ['male', 1 - s.female]]) {
    if (!gx) continue;
    ['african', 'asian', 'caucasian'].forEach((r, i) => add(`${r}-${g}-young`, gx * s.face[i]));
    for (let m = 0; m < 3; m++) for (let i = 0; i < 3; i++)
      add(`universal-${g}-young-${L[m]}muscle-${L[i]}weight`, gx * M[m] * W[i]);
    for (let i = 0; i < 3; i++)
      add(`${g}-young-averagemuscle-${L[i]}weight-${s.height < 0 ? 'min' : 'max'}height`, gx * W[i] * Math.abs(s.height));
    add(`${g}-young-averagemuscle-averageweight-idealproportions`, gx * (s.ideal ?? 0.6));
  }
  add('female-young-averagecup-maxfirmness', s.female * 0.5);
  add('mouth-angles-up', 0.35); add('head-age-decr', 0.35);
  for (const k in s.tweaks) {
    const x = s.tweaks[k]; if (!x) continue;
    if (k === 'waist-in') { add(k, x); continue; } // works both ways
    const [dn, up] = PAIRS[k] || [k + '-decr', k + '-incr'];
    if (x < 0) add(dn, -x); else add(up, x);
  }
  return w;
}
const PAIRS = { 'jaw-full': ['jaw-full', 'jaw-full'], 'belly-flat': ['belly-flat', 'belly-flat'], cup: ['female-young-mincup-averagefirmness', 'female-young-maxcup-averagefirmness'] };

export function morph(B, weights, out = new Float32Array(B.A.pos.length)) {
  out.set(B.A.pos);
  for (const k in weights) {
    const t = B.T[k]; if (!t) { if (k.endsWith('averagemuscle-averageweight')) continue; throw new Error('no shape ' + k); }
    const s = weights[k] * 0.001, { idx, v, n } = t;
    for (let i = 0; i < n; i++) {
      const o = idx[i] * 3;
      out[o] += v[i] * s; out[o + 1] += v[i + n] * s; out[o + 2] += v[i + 2 * n] * s;
    }
  }
  return out;
}

export const joint = (B, P, name) => {
  const j = B.joints[name], c = [0, 0, 0];
  for (const v of j) for (let k = 0; k < 3; k++) c[k] += P[v * 3 + k] / j.length;
  return c;
};

/* ---------- measuring, the way a tape does: around the outside, bridging hollows ---------- */

function girth(B, P, y) {
  const E = B.tape, pts = [];
  for (let i = 0; i < E.length; i += 2) {
    const a = E[i] * 3, b = E[i + 1] * 3, ya = P[a + 1] - y, yb = P[b + 1] - y;
    if (ya * yb > 0 || ya === yb) continue;
    const t = ya / (ya - yb);
    pts.push([P[a] + (P[b] - P[a]) * t, P[a + 2] + (P[b + 2] - P[a + 2]) * t]);
  }
  return around(pts);
}

// length of a tape pulled round these points
function around(pts) {
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = list => {
    const h = [];
    for (const p of list) {
      while (h.length > 1) {
        const [a, b] = [h[h.length - 2], h[h.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(p);
    }
    return h.slice(0, -1);
  };
  const h = half(pts).concat(half(pts.reverse()));
  let len = 0;
  for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; len += Math.hypot(a[0] - b[0], a[1] - b[1]); }
  return len;
}

function volume(B, P) {
  const F = B.A.faces; let v = 0;
  for (let f = 0; f < F.length; f += 4) {
    const a = F[f] * 3, b = F[f + 1] * 3, c = F[f + 2] * 3, d = F[f + 3] * 3;
    for (const [q, r] of [[b, c], [c, d]])
      v += P[a] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) - P[a + 1] * (P[q] * P[r + 2] - P[q + 2] * P[r]) + P[a + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r]);
  }
  return v / 6;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/* ---------- limbs and neck: each has its own size, whatever the weight controls do ---------- */

const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], times = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Where the tape goes: a share of the way along a bone. arm: shoulder to elbow, fore: elbow to wrist, leg: hip to knee, shin: knee to ankle.
const TAPE = { arm: ['arm', 0.52], forearm: ['fore', 0.2], wrist: ['fore', 0.94], thigh: ['leg', 0.2], knee: ['leg', 0.86], calf: ['shin', 0.27], ankle: ['shin', 0.87], neck: ['neck', 0.45] };

// Which vertices belong to which part, and the edges a tape there can cross. Worked out once.
function partsOf(B) {
  if (B.parts) return B.parts;
  const share = re => { const on = B.bones.map(b => re.test(b.name)), w = new Float32Array(N_BODY); for (let v = 0; v < N_BODY; v++) for (let k = 0; k < 4; k++) if (on[B.A.wi[v * 4 + k]]) w[v] += B.A.wv[v * 4 + k]; return w; };
  const side = (w, s) => w.map((q, v) => (B.A.pos[v * 3] * s > 0 ? q : 0)), list = w => Uint16Array.from([...w.keys()].filter(v => w[v] > 0.004));
  const arm = share(/upperarm|lowerarm|wrist|finger|metacarpal/), leg = share(/upperleg|lowerleg|foot|toe/), throatOnly = share(/^neck/), near = share(/pelvis|upperleg|lowerleg|foot|toe/), throat = share(/^neck|head|jaw|clavicle|shoulder|spine01|spine02/);
  const edges = keep => { const seen = new Map(), F = B.A.faces; for (let f = 0; f < F.length; f += 4) for (let k = 0; k < 4; k++) { const a = F[f + k], b = F[f + (k + 1) % 4]; if (a < N_BODY && b < N_BODY && keep(a) && keep(b)) seen.set(Math.min(a, b) * 65536 + Math.max(a, b), [a, b]); } return [...seen.values()].flat(); };
  const left = v => B.A.pos[v * 3] > 0, limbs = [['.L', 1], ['.R', -1]].map(([s, x]) => { const a = side(arm, x), l = side(leg, x); return { s, arm: a, armList: list(a), leg: l, legList: list(l) }; });
  // the neck's edge is softened, so that a thicker neck runs into the head and shoulders without a crease
  let neck = throatOnly.map(q => smooth(q * 1.6)); const nb = Array.from({ length: N_BODY }, () => []); for (let f = 0; f < B.A.faces.length; f += 4) for (let k = 0; k < 4; k++) { const a = B.A.faces[f + k], b = B.A.faces[f + (k + 1) % 4]; if (a < N_BODY && b < N_BODY && a !== b) nb[a].push(b); }
  for (let it = 0; it < 14; it++) neck = neck.map((q, v) => (nb[v].length ? q * 0.4 + 0.6 * nb[v].reduce((t, j) => t + neck[j], 0) / nb[v].length : q));
  return (B.parts = { limbs, neck, neckList: list(neck), tapes: { arm: edges(v => left(v) && B.isArm[v]), leg: edges(v => left(v) && near[v] > 0.5), neck: edges(v => throat[v] > 0.5 && !B.isArm[v]) } });
}

const bonesOf = (B, P, S) => { const J = n => joint(B, P, n + '____head'); return { shoulder: J('upperarm01' + S), elbow: J('lowerarm01' + S), wrist: J('wrist' + S), hip: J('upperleg01' + S), knee: J('lowerleg01' + S), foot: J('foot' + S), neck: J('neck01'), head: J('head') }; };

// Girth of one part, in shape units, as the survey measures it: arms and neck square to the bone, legs level with the floor.
function girthOf(B, P, k, J = bonesOf(B, P, '.L')) {
  const [bone, t] = TAPE[k], [a, b] = { arm: [J.shoulder, J.elbow], fore: [J.elbow, J.wrist], leg: [J.hip, J.knee], shin: [J.knee, J.foot], neck: [J.neck, J.head] }[bone], legs = bone === 'leg' || bone === 'shin';
  const d = minus(b, a), l = Math.hypot(...d), n = legs ? [0, 1, 0] : d.map(v => v / l), o = a.map((v, i) => v + d[i] * t), E = partsOf(B).tapes[legs ? 'leg' : bone === 'neck' ? 'neck' : 'arm'];
  const u0 = Math.abs(n[1]) > 0.8 ? [0, -n[2], n[1]] : [n[2], 0, -n[0]], ul = Math.hypot(...u0), u = u0.map(v => v / ul), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], c = times(o, n), pts = [];
  for (let i = 0; i < E.length; i += 2) {
    const p = E[i] * 3, q = E[i + 1] * 3, x = P[p] * n[0] + P[p + 1] * n[1] + P[p + 2] * n[2] - c, y = P[q] * n[0] + P[q + 1] * n[1] + P[q + 2] * n[2] - c; if (x * y > 0 || x === y) continue;
    const f = x / (x - y), z = [0, 1, 2].map(j => P[p + j] + (P[q + j] - P[p + j]) * f - o[j]); pts.push([times(z, u), times(z, w)]);
  }
  return pts.length > 5 ? around(pts) : 0;
}

// a smooth line through [place, value] points
const through = pts => t => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return p + (q - p) * smooth((t - a) / (b - a)); } return pts[pts.length - 1][1]; };

// Makes each limb and the neck thicker or thinner around its own bone until it has the girth asked for. want: cm. s: cm per shape unit.
function shapeParts(B, P, want, s) {
  const Q = partsOf(B), J0 = bonesOf(B, P, '.L'), k = {}; for (const p of PARTS) { const g = girthOf(B, P, p, J0) * s; k[p] = want[p] && g ? clamp(want[p] / g, 0.6, 1.7) : 1; }
  // the top of the thigh is partly the hips', and the edges of the neck partly the head's and shoulders', which stay as they are
  k.thigh = 1 + (k.thigh - 1) * 1.25; k.neck = 1 + (k.neck - 1) * 1.3;
  for (const L of Q.limbs) {
    const J = L.s === '.L' ? J0 : bonesOf(B, P, L.s), along = (a, b) => { const d = minus(b, a), l = Math.hypot(...d); return { a, d: d.map(v => v / l), l }; };
    const up = along(J.shoulder, J.elbow), low = along(J.elbow, J.wrist), at = (b, t) => t * b.l, hand = 1 + (k.wrist - 1) * 0.35;
    const armK = through([[at(up, -0.1), 1 + (k.arm - 1) * 0.35], [at(up, 0.42), k.arm], [at(up, 0.62), k.arm], [up.l, (k.arm + k.forearm) / 2], [up.l + at(low, 0.16), k.forearm], [up.l + at(low, 0.3), k.forearm], [up.l + at(low, 0.88), k.wrist], [up.l + at(low, 1), k.wrist], [up.l + at(low, 1.35), hand]]);
    if (want.arm) for (const v of L.armList) {
      const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], a = minus(p, up.a), b = minus(p, low.a), t1 = times(a, up.d), t2 = times(b, low.d), m = smooth((t1 - up.l + t2) / 2 / 0.8 + 0.5), f = (armK((1 - m) * t1 + m * (up.l + t2)) - 1) * L.arm[v];
      for (let i = 0; i < 3; i++) P[v * 3 + i] += f * ((a[i] - up.d[i] * t1) * (1 - m) + (b[i] - low.d[i] * t2) * m);
    }
    const { hip, knee, foot } = J, y = (a, b, t) => -(a[1] + (b[1] - a[1]) * t), legK = through([[y(hip, knee, -0.12), 1], [y(hip, knee, 0.17), k.thigh], [y(hip, knee, 0.4), k.thigh], [y(hip, knee, 0.86), k.knee], [y(knee, foot, 0), (k.knee + k.calf) / 2], [y(knee, foot, 0.22), k.calf], [y(knee, foot, 0.36), k.calf], [y(knee, foot, 0.85), k.ankle], [y(knee, foot, 0.92), k.ankle], [y(knee, foot, 1.1), 1]]);
    for (const v of L.legList) {
      const Y = P[v * 3 + 1], [a, b] = Y > knee[1] ? [hip, knee] : [knee, foot], t = clamp((Y - a[1]) / (b[1] - a[1]), 0, 1), f = (legK(-Y) - 1) * L.leg[v];
      P[v * 3] += f * (P[v * 3] - a[0] - (b[0] - a[0]) * t); P[v * 3 + 2] += f * (P[v * 3 + 2] - a[2] - (b[2] - a[2]) * t) - Math.max(0, f) * (Y > knee[1] ? 0.45 * (1 - t) : 0);
    }
  }
  if (want.neck) { P.neck = k.neck; roundNeck(B, P, J0, k.neck); } return P;
}
/* ---------- soft parts: how fat hangs between the places a tape goes ---------- */

// How much of the body is soft, 0..1: from the weight for the height, or from the waist for the height when that says more
const softness = p => { const b = p.weight / (p.height / 100) ** 2; return Math.max(step01(19, 34, b), p.waist ? step01(0.44, 0.64, p.waist / p.height) : 0); };

// The size controls each swell a band: the waist, the hips, the thigh. Between the bands the body stayed as slim as it was, so a heavy figure was cut in under the belly and above the seat.
// Here the front runs on from the belly to the thighs, and the back from the back's width to the seat.
const FRONT = [1.9, 1.5, 1.1, 0.7, 0.3, -0.1, -0.5, -1, -1.6], BACK = [3, 2.6, 2.2, 1.8, 1.4, 1, 0.6];
function softOf(B) {
  if (B.soft) return B.soft;
  const X = B.A.pos, arms = B.bones.map(b => /arm|wrist|finger|metacarpal|shoulder|clavicle/.test(b.name)), list = [], at = (y, x, dir) => { let best = 0, far = -9; for (let v = 0; v < N_BODY; v++) { if (B.isArm[v] || Math.abs(X[v * 3 + 1] - y) > 0.16 || Math.abs(X[v * 3] - x) > 0.2) continue; const z = X[v * 3 + 2] * dir; if (z > far) { far = z; best = v; } } return best; };
  for (let v = 0; v < N_BODY; v++) {
    const x = Math.abs(X[v * 3]), y = X[v * 3 + 1], z = X[v * 3 + 2]; if (y < -1.8 || y > 5.4) continue;
    let free = 1; for (let k = 0; k < 4; k++) if (arms[B.A.wi[v * 4 + k]]) free -= B.A.wv[v * 4 + k]; if (free < 0.01) continue;
    const mid = 0.1, side = 1 - step01(0.8, 2, x), legs = 1 - step01(-0.25, -0.7, y) * (1 - step01(0.1, 0.5, x)); // between the legs nothing moves
    list.push([v, y, side * legs * (1 - 0.75 * step01(-0.1, -0.9, y)) * step01(mid - 0.3, mid + 0.6, z), side * step01(mid + 0.2, mid - 0.6, z), clamp(free, 0, 1)]);
  }
  return (B.soft = { list, front: FRONT.map(y => [0.5, 0.8, 1.1, 1.4].map(x => at(y, x, 1))), back: BACK.map(y => [0.5, 0.8, 1.1].map(x => at(y, x, -1))) });
}
function settle(B, P, soft) {
  const S = softOf(B), z = (vs, dir) => dir * Math.max(...vs.map(v => dir * P[v * 3 + 2]));
  // what each level lacks to reach the straight line between the first and the last
  const lack = (ys, vs, dir) => { const n = ys.length - 1, a = z(vs[0], dir), b = z(vs[n], dir); return through(ys.map((y, i) => [-y, dir * Math.max(0, dir * (a + (b - a) * (ys[0] - y) / (ys[0] - ys[n]) - z(vs[i], dir)))])); };
  const front = lack(FRONT, S.front, 1), back = lack(BACK, S.back, -1), full = y => Math.max(0, 1 - ((y - 0.9) / 1.5) ** 2) ** 2;
  // a heavy back is carried over the seat, not behind it
  const lean = Math.max(0, z(S.back[6], -1) - z(S.back[0], -1)) * 0.8 * soft, up = y => step01(1.2, 2.6, y) * (1 - step01(3.9, 5.3, y));
  for (const [v, y, f, b, free] of S.list)
    P[v * 3 + 2] += free * ((0.3 + 0.7 * soft) * front(-y) * f + HANG * soft * full(y) * f + 0.8 * soft * back(-y) * b + lean * up(y));
  return P;
}
const HANG = 0.12;

// A thicker or thinner neck. It still narrows towards the head.
const taper = through([[0, 1.1], [0.45, 1], [1, 0.5]]);
function roundNeck(B, P, { neck, head }, k, back) {
  const Q = partsOf(B), d = minus(head, neck), l = Math.hypot(...d), n = d.map(v => v / l);
  for (const v of Q.neckList) { const a = [P[v * 3] - neck[0], P[v * 3 + 1] - neck[1], P[v * 3 + 2] - neck[2]], t = times(a, n), q = (k - 1) * Q.neck[v] * taper(t / l), f = back ? -q / (1 + q) : q; for (let i = 0; i < 3; i++) P[v * 3 + i] += f * (a[i] - n[i] * t); }
  return P;
}
// The same body with its neck as the mesh has it: hair hangs from the head, so a thicker neck must not spread it
export const plainNeck = (B, P, k) => roundNeck(B, P.slice(), bonesOf(B, P, '.L'), k, true);
// The girths of the parts nobody types in, cm
export const partSizes = (B, P, m) => { const J = bonesOf(B, P, '.L'); return Object.fromEntries(PARTS.map(k => [k, girthOf(B, P, k, J) * m.scale])); };

// All results in cm and kg for a body scaled to `height` cm.
export function measure(B, P, height) {
  const R = B.ref ??= { waist: B.near(1.2, 2.35, 0.3), hipHi: B.near(1.6, 0.75, 0), hipLo: B.near(1.7, -0.45, 0), acr: B.near(1.95, 5.35, 0), nip: B.joints['breast.L____tail'][0], crotch: B.near(0, -0.55, 0.1) };
  let top = -1e9, bot = 1e9;
  for (let v = 0; v < N_BODY; v++) { const y = P[v * 3 + 1]; if (y > top) top = y; if (y < bot) bot = y; }
  const s = height / (top - bot), y = v => P[v * 3 + 1];
  let hips = 0;
  for (let i = 0; i < 6; i++) hips = Math.max(hips, girth(B, P, y(R.hipLo) + (y(R.hipHi) - y(R.hipLo)) * i / 5));
  const J = n => joint(B, P, n);
  return {
    scale: s, floor: bot,
    weight: volume(B, P) * (s / 10) ** 3 * 1.08, // body density, set so that figures of the people in the ANSUR II survey come out at their own weight on average
    chest: girth(B, P, y(R.nip)) * s,
    waist: girth(B, P, y(R.waist)) * s,
    hips: hips * s,
    shoulder: 2 * P[R.acr * 3] * s,
    inseam: (y(R.crotch) - bot) * s,
    arm: (dist(J('upperarm01.L____head'), J('lowerarm01.L____head')) + dist(J('lowerarm01.L____head'), J('wrist.L____head'))) * s,
    levels: { chest: y(R.nip), waist: y(R.waist), hips: (y(R.hipLo) + y(R.hipHi)) / 2 },
  };
}

/* ---------- fitting ---------- */

// Which shape controls the solver may move, how far, and how strongly it prefers to leave them alone.
const KNOBS = [
  ['weight', 0.02, -0.25, 1.6, 0.03],
  ['bust-circ', 0, -2.2, 2.2, 0.018],
  ['waist-circ', 0, -2.6, 3, 0.018],
  ['hips-circ', 0, -1.6, 1.6, 0.018],
  ['shoulder-dist', 0, -2, 2, 0.03],
  ['legs', 0, -1.6, 1.6, 0.03],
  ['arms', 0, -1.6, 1.6, 0.03],
];
const WANT = [['weight', 0.6], ['chest', 1.6], ['waist', 1.6], ['hips', 1.6], ['shoulder', 1.2], ['inseam', 1.2], ['arm', 1.2]];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Where men's and women's bodies differ beyond their tape sizes, so that the same sizes still give two different figures. [man, woman]
// muscle: how much of the muscular shape is used, as the limbs get their size from `shapeParts` and only need its form.
const SEX = { shoulder: [-0.15, -0.3], vshape: [0.3, 0], seat: [0, 0.3], cup: [0, 0.9], belly: [1.2, 0.8], waist: [0, 0.6], muscle: [0.8, 0.45], fat: [0.9, 0.3], wide: [0, 1.3], even: [0, 1.2] };

function spec(p, x) {
  const [w, bust, waist, hips, sh, legs, arms] = x, f = p.female, own = k => SEX[k][0] * (1 - f) + SEX[k][1] * f;
  const flat = clamp(w, -0.25, 1.6);
  return {
    female: f, muscle: 0.5 + (p.muscle - 0.5) * (p.muscle > 0.5 ? own('muscle') : 1), weight: flat, face: p.face,
    height: clamp((p.height - (f * 163 + (1 - f) * 176)) / 28, -1, 1),
    tweaks: {
      'bust-circ': bust, 'underbust-circ': bust * (1 - 0.75 * f), 'waist-circ': waist, 'hips-circ': hips,
      'shoulder-dist': sh + own('shoulder'), 'upperleg-height': legs, 'lowerleg-height': legs, 'upperarm-length': arms, 'lowerarm-length': arms,
      'stomach-tone': clamp(p.muscle * 1.4 - 0.1, -0.3, 1) * 0.8, cup: f * clamp(own('cup') + bust * 0.45, -0.6, 1.4),
      'jaw-full': step01(23, 45, p.weight / (p.height / 100) ** 2), 'torso-vshape': own('vshape'), 'buttocks-volume': own('seat') + own('fat') * softness(p),
      'waist-in': own('waist') - own('wide') * softness(p) - 0.9 * Math.max(0, waist - 1.3), 'belly-flat': Math.max(own('belly') * clamp(1.6 - flat, 0, 1) * clamp(p.muscle * 2, 0, 1), own('even') * (1 - softness(p))), // softer and heavier bodies keep their belly
    },
  };
}

// least squares: minimise |J d + r|
function solve(J, r) {
  const n = J.length, A = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) + (i === j ? 1e-6 : 0)), -a.reduce((s, v, k) => s + v * r[k], 0)]);
  for (let i = 0; i < n; i++) {
    let q = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[q][i])) q = k;
    [A[i], A[q]] = [A[q], A[i]];
    for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let c = i; c <= n; c++) A[k][c] -= f * A[i][c]; }
  }
  return A.map((row, i) => row[n] / row[i]);
}

// p: {female, muscle, face, height, weight, chest, waist, hips, shoulder?, inseam?, arm?} in cm and kg. soft: which of the sizes are only estimates, and give way to the others
export function fit(B, p) {
  const w = clamp(0.5 + (p.weight / (p.height / 100) ** 2 - 22) / 26, 0, 1.3), far = f => Math.max(...['chest', 'waist', 'hips'].map(k => (p[k] ? Math.abs(f.m[k] - p[k]) * (p.soft?.includes(k) ? 0.4 : 1) : 0)));
  // the search can stop at a poor answer. When sizes are still off it starts again from other bodies, and the nearest one is kept
  let best = search(B, p, [w, 0, 0, 0, 0, 0, 0]); for (const s of [[w * 0.6, 0, 0.8, 0, 0, 0, 0], [Math.min(1.4, w + 0.35), 0, 0.8, -0.8, 0, 0, 0]]) { if (far(best) < 1.2) break; const f = search(B, p, s); if (f.cost < best.cost) best = f; }
  return best;
}
function search(B, p, x) {
  const P = new Float32Array(B.A.pos.length);
  const parts = usualParts(p), soft = softness(p), tall = P => { let a = -1e9, b = 1e9; for (let v = 0; v < N_BODY; v++) { const y = P[v * 3 + 1]; if (y > a) a = y; if (y < b) b = y; } return a - b; };
  const run = x => { morph(B, morphWeights(spec(p, x)), P); const s = p.height / tall(P); settle(B, shapeParts(B, P, parts, s), soft); shapeParts(B, P, { thigh: parts.thigh }, s); /* the belly above it also swells the thigh a little */ return measure(B, P, p.height); };
  const active = [0, 1, 2, 3], goals = WANT.filter(([k]) => p[k]).map(([k, w]) => [k, p.soft?.includes(k) ? w * 0.4 : w]);
  if (p.shoulder) active.push(4); if (p.inseam) active.push(5); if (p.arm) active.push(6);
  const residual = (m, x) => [
    ...goals.map(([k, w]) => w * (m[k] / p[k] - 1)),
    ...active.map(i => KNOBS[i][4] * (i ? x[i] : 0)),
  ];
  let m = run(x), r = residual(m, x);
  const cost = r => r.reduce((s, v) => s + v * v, 0);
  for (let it = 0; it < 8; it++) {
    const J = active.map(i => {
      const y = [...x], h = (i ? 0.1 : 0.03) * (x[i] > 0.6 ? -1 : 1); y[i] += h;
      return residual(run(y), y).map((v, k) => (v - r[k]) / h);
    });
    // Gauss-Newton step; a knob already at its stop is left out so the others can take over
    let free = active.map((_, k) => k), d = active.map(() => 0);
    for (let pass = 0; pass < 4; pass++) {
      const step = solve(free.map(k => J[k]), r);
      d = active.map(() => 0); free.forEach((k, q) => (d[k] = step[q]));
      const next = free.filter(k => { const [, , lo, hi] = KNOBS[active[k]], v = x[active[k]]; return !((v >= hi && d[k] > 0) || (v <= lo && d[k] < 0)); });
      if (next.length === free.length) break; free = next; free.length || (pass = 9);
    }
    let step = 1, ok = false;
    for (let t = 0; t < 5; t++, step /= 2) {
      const y = [...x];
      active.forEach((i, k) => (y[i] = clamp(x[i] + step * d[k], KNOBS[i][2], KNOBS[i][3])));
      const my = run(y), ry = residual(my, y);
      if (cost(ry) < cost(r)) { const gain = cost(r) - cost(ry); y.forEach((v, i) => (x[i] = v)); m = my; r = ry; ok = gain > 1e-7; break; }
    }
    if (!ok) break;
  }
  m = run(x);
  return { x, rest: P, m, cost: cost(r), neck: P.neck };
}

/* ---------- pose ---------- */

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const mul = (A, B) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return r; };
const app = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const axisRot = (u, a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = norm(u); return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
const turn = (from, to, part = 1) => { const a = norm(from), b = norm(to), c = cross(a, b); return Math.hypot(...c) < 1e-6 ? axisRot([1, 0, 0], 0) : axisRot(c, Math.atan2(Math.hypot(...c), dot(a, b)) * part); };
const deg = Math.PI / 180, TW = 8, // forearm twist that turns the palms to the thighs
  IN = 0.35; // how far the top of the arm slides in under the shoulder as it hangs, dm

// Returns a function that moves points by their bone weights into a relaxed standing pose.
export function relax(B, P, m, wide = 0) {
  const G = B.bones.map(() => [1, 0, 0, 0, 1, 0, 0, 0, 1]), O = [], H = B.bones.map(b => joint(B, P, b.head));
  const own = B.bones.map(() => null);
  // half width of the hips and thighs where the hands hang
  let hipX = 0;
  for (let v = 0; v < N_BODY; v++) if (!B.isArm[v]) { const y = P[v * 3 + 1]; if (y > -1.8 && y < 2.6) hipX = Math.max(hipX, Math.abs(P[v * 3])); }
  for (const [S, sx] of [['.L', 1], ['.R', -1]]) {
    const sh = joint(B, P, 'upperarm01' + S + '____head'), el = joint(B, P, 'lowerarm01' + S + '____head'), wr = joint(B, P, 'wrist' + S + '____head');
    const L1 = dist(sh, el), L2 = dist(el, wr);
    // the arm opens until the hand clears the hips, longer arms having larger hands; the forearm opens about half as much as the upper arm
    const need = hipX + 0.25 * ((L1 + L2) / 4.5) ** 2 + wide - Math.abs(sh[0]) + IN; let out = 8 * deg; while (out < 40 * deg && L1 * Math.sin(out) + L2 * Math.sin(out * 0.55) < need) out += 0.5 * deg;
    const v1 = [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]], v2 = [wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]];
    const d1 = [sx * Math.sin(out), -Math.cos(out), -0.03], d2 = [sx * Math.sin(out * 0.55), -Math.cos(out * 0.55), 0.2];
    const full = [
      // the collarbone and the shoulder's top stay where they are as the arms come down, so the shoulder keeps its height
      ['upperarm01', turn(v1, d1, 1)], ['upperarm02', turn(v1, d1, 1)],
    ];
    for (const [n, R] of full) own[B.bi[n + S]] = R;
    const U = turn(v1, d1, 1), v2u = app(U, v2), bend = turn(v2u, d2, 1), F = mul(bend, U);
    const twist = a => axisRot(d2, sx * a * deg);
    own[B.bi['lowerarm01' + S]] = mul(twist(TW * 0.25), F); own[B.bi['lowerarm02' + S]] = mul(twist(TW * 0.7), F);
    own[B.bi['wrist' + S]] = mul(twist(TW), F);
  }
  // bring the wide modelling stance in to a natural one
  for (const [S, sx] of [['.L', 1], ['.R', -1]]) {
    const a = joint(B, P, 'upperleg01' + S + '____head'), k = joint(B, P, 'foot' + S + '____head'), v = [k[0] - a[0], k[1] - a[1], k[2] - a[2]];
    const want = Math.min(Math.abs(k[0]), Math.max(1.05, Math.abs(a[0]) * 0.95)), R = turn(v, [sx * want - a[0], v[1], v[2]]);
    own[B.bi['upperleg01' + S]] = R; own[B.bi['upperleg02' + S]] = R; own[B.bi['foot' + S]] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  // `own` holds world rotations; other bones follow their parent
  for (const i of B.order) {
    const p = B.bones[i].p;
    G[i] = own[i] || (p < 0 ? G[i] : G[p]);
    if (p < 0) O[i] = [0, 0, 0];
    else { const h = app(G[p], H[i]).map((v, k) => v + O[p][k]), g = app(G[i], H[i]); O[i] = h.map((v, k) => v - g[k]); if (B.bones[i].name.startsWith('upperarm01')) O[i][0] -= Math.sign(H[i][0]) * IN; }
  }
  const M = new Float32Array(B.bones.length * 12);
  G.forEach((g, i) => { for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) M[i * 12 + r * 4 + c] = g[r * 3 + c]; M[i * 12 + r * 4 + 3] = O[i][r]; } });
  const s = m.scale / 100, fl = m.floor;
  // lowering the arms pushes the shoulder's cap up and out; ease it back into a rounded slope
  const caps = [['.L', 1], ['.R', -1]].map(([S, sx]) => { const b = B.bi['upperarm01' + S], h = app(G[b], H[b]); return [(h[0] + O[b][0] + sx * 0.5), h[1] + O[b][1] + 0.35, h[2] + O[b][2], sx]; });
  return (src, wi, wv, dst = new Float32Array(src.length)) => {
    for (let v = 0, n = src.length / 3; v < n; v++) {
      const x = src[v * 3], y = src[v * 3 + 1], z = src[v * 3 + 2]; let X = 0, Y = 0, Z = 0, S = 0;
      for (let k = 0; k < 4; k++) {
        const w = wv[v * 4 + k]; if (!w) continue; const o = wi[v * 4 + k] * 12; S += w;
        X += w * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]);
        Y += w * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]);
        Z += w * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]);
      }
      if (!S) { X = x; Y = y; Z = z; S = 1; }
      X /= S; Y /= S; Z /= S; S = 1;
      for (const [a, b, c, sx] of caps) { const r = (X - a) ** 2 + (Y - b) ** 2 + (Z - c) ** 2 * 0.5; if (r < 4) { const q = Math.exp(-r / 0.7) * 0.16; X -= sx * q * 0.8; Y -= q * 0.6; } }
      dst[v * 3] = X / S * s; dst[v * 3 + 1] = (Y / S - fl) * s; dst[v * 3 + 2] = Z / S * s;
    }
    return dst;
  };
}

/* ---------- things attached to the body: hair, eyes, brows, and later garments ---------- */

export function attach(B, P, px) {
  const out = new Float32Array(px.n * 3), sc = (px.scale || [0, 0, 0]).map((q, k) => { if (!q) return 1; const [a, b, d] = q; return Math.abs(P[a * 3 + k] - P[b * 3 + k]) / d; });
  for (let v = 0; v < px.n; v++) for (let k = 0; k < 3; k++) {
    let s = px.off[v * 3 + k] * sc[k];
    for (let j = 0; j < 3; j++) s += px.w[v * 3 + j] * P[px.refs[v * 3 + j] * 3 + k];
    out[v * 3 + k] = s;
  }
  return out;
}
export function attachWeights(B, px) {
  if (px.wi) return px;
  px.wi = new Uint8Array(px.n * 4); px.wv = new Float32Array(px.n * 4);
  for (let v = 0; v < px.n; v++) {
    const acc = new Map();
    for (let j = 0; j < 3; j++) { const r = px.refs[v * 3 + j], w = Math.max(0, px.w[v * 3 + j]); for (let k = 0; k < 4; k++) { const b = B.A.wi[r * 4 + k]; acc.set(b, (acc.get(b) || 0) + w * B.A.wv[r * 4 + k]); } }
    [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([b, w], k) => { px.wi[v * 4 + k] = b; px.wv[v * 4 + k] = w; });
  }
  return px;
}

export function normals(pos, faces, count = pos.length / 3) {
  const n = new Float32Array(count * 3);
  for (let f = 0; f < faces.length; f += 4) {
    const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3, d = faces[f + 3] * 3;
    const ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[d] - pos[b], vy = pos[d + 1] - pos[b + 1], vz = pos[d + 2] - pos[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const o of [a, b, c, d]) { n[o] += x; n[o + 1] += y; n[o + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/* ---------- plain fitted base layer, grown from the body itself so it always fits ---------- */

const step01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function under(px, y, z) {
  const x = Math.abs(px), s = (x - 1.68) * 0.636 - (y - 5.25) * 0.772;
  const neck = Math.max(Math.hypot(x, z + 0.08) - 0.98, 5.3 - 0.3 * z - y);
  return Math.min(Math.max(1.2 - s, 2.02 - x), neck, 6.0 - y);
}
// Positive inside the garment, in unmorphed body coordinates. Hems are cut per pixel from this.
export function underFaces(B) {
  if (B.under) return B.under;
  const p = B.A.pos, F = B.A.faces, keep = [];
  for (let f = 0; f < F.length; f += 4) {
    let any = false;
    for (let k = 0; k < 4; k++) { const v = F[f + k] * 3, x = Math.abs(p[v]), y = p[v + 1]; if (y > -2.75 && y < 6.05 && x < 3 && !(x > 2.1 && y < 3.4 && y > 1)) any = true; }
    if (any) keep.push(F[f], F[f + 1], F[f + 2], F[f + 3]);
  }
  const map = new Map(), verts = [], faces = keep.map(v => { if (!map.has(v)) { map.set(v, verts.length); verts.push(v); } return map.get(v); });
  const nb = verts.map(() => new Set());
  for (let f = 0; f < faces.length; f += 4) for (let k = 0; k < 4; k++) { const a = faces[f + k], b = faces[f + (k + 1) % 4]; nb[a].add(b); nb[b].add(a); }
  const wi = new Uint8Array(verts.length * 4), wv = new Float32Array(verts.length * 4), base = new Float32Array(verts.length * 3);
  verts.forEach((v, i) => { for (let k = 0; k < 4; k++) { wi[i * 4 + k] = B.A.wi[v * 4 + k]; wv[i * 4 + k] = B.A.wv[v * 4 + k]; } for (let k = 0; k < 3; k++) base[i * 3 + k] = p[v * 3 + k]; });
  // the outline as one smooth number per vertex, shared by the cloth and the skin beneath it
  let cut = Float32Array.from(verts, v => clamp(under(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]), -0.6, 0.6));
  for (let it = 0; it < 12; it++) { const c = cut.slice(); nb.forEach((a, i) => { if (a.size > 3) { let t = 0; for (const j of a) t += c[j]; cut[i] = c[i] * 0.4 + t / a.size * 0.6; } }); }
  verts.forEach((v, i) => (cut[i] = Math.min(cut[i], p[v * 3 + 1] + 2.35)));
  const bodyCut = new Float32Array(B.N).fill(-0.6); verts.forEach((v, i) => (bodyCut[v] = cut[i]));
  return (B.under = { cut, bodyCut, verts, faces: Uint16Array.from(faces), nb: nb.map(s => [...s]), wi, wv, base, soft: verts.map(v => {
    const x = Math.abs(p[v * 3]), y = p[v * 3 + 1], z = p[v * 3 + 2], mid = (lo, hi, e) => clamp(Math.min((y - lo) / e, (hi - y) / e), 0, 1);
    const front = step01(0.15, 0.5, z) * Math.max(mid(2.7, 4.6, 0.45), mid(-0.9, 1.6, 0.5)) * clamp((1.55 - x) / 0.25, 0, 1);
    return step01(0.12, 0.4, bodyCut[v]) * Math.max(front, 0.7 * step01(4.3, 4.9, y) * step01(2.2, 1.6, x));
  }) });
}
const DOMES = [[0.5, 0.1, 0.14, 1], [0.95, 0.14, 0.17, 1.6]]; // how far from the middle each reaches, how wide its rim is, how far it stands out as a share of its radius, and how softly it runs into what is around it
export function growUnder(B, P, thick, female = 0) {
  const U = underFaces(B), n = normals(P, B.A.faces), m = U.verts.length, body = new Float32Array(m * 3), nn = new Float32Array(m * 3), q = new Float32Array(m * 3);
  U.verts.forEach((v, i) => { for (let k = 0; k < 3; k++) { body[i * 3 + k] = P[v * 3 + k]; nn[i * 3 + k] = n[v * 3 + k]; } });
  // small details that fabric hides: replace them with the smooth surface stretched across their rim
  U.zone ??= (() => { const c = [0, 1, 2].map(k => B.A.pos[B.joints['breast.L____tail'][0] * 3 + k]), out = []; U.verts.forEach((_, i) => { const x = Math.abs(U.base[i * 3]), y = U.base[i * 3 + 1], z = U.base[i * 3 + 2]; if (Math.hypot(x - c[0], y - c[1], z - c[2]) < 0.45 || (z > 0.3 && Math.hypot(x, (y - 1.75) * 0.7) < 0.34)) out.push(i); }); return out; })();
  for (let it = 0; it < 260; it++) for (const i of U.zone) for (let k = 0; k < 3; k++) { let t = 0; const a = U.nb[i]; for (const j of a) t += body[j * 3 + k]; body[i * 3 + k] += (t / a.length - body[i * 3 + k]) * 1.5; }
  // that leaves the front of the bust flat. It is rounded out again twice: the patch itself, and more gently the whole area around it
  if (female) for (const side of U.domes ??= [1, -1].map(x => { const c = [0, 1, 2].map(k => B.A.pos[B.joints['breast.L____tail'][0] * 3 + k]), d = i => Math.hypot(U.base[i * 3] * x - c[0], U.base[i * 3 + 1] - c[1], U.base[i * 3 + 2] - c[2]), all = [...U.verts.keys()]; return DOMES.map(([r, wide, high, curve]) => ({ inside: all.filter(i => d(i) < r + wide), rim: all.filter(i => Math.abs(d(i) - r) < wide), high, curve })); })) for (const { inside, rim, high, curve } of side) {
    const c = [0, 1, 2].map(k => rim.reduce((t, i) => t + body[i * 3 + k], 0) / rim.length), ax = [0, 1, 2].map(k => rim.reduce((t, i) => t + nn[i * 3 + k], 0)), l = Math.hypot(...ax);
    const from = i => { const a = [0, 1, 2].map(k => body[i * 3 + k] - c[k]), h = (a[0] * ax[0] + a[1] * ax[1] + a[2] * ax[2]) / l; return Math.sqrt(Math.max(0, a[0] ** 2 + a[1] ** 2 + a[2] ** 2 - h * h)); }, R = rim.reduce((t, i) => t + from(i), 0) / rim.length * 1.08;
    for (const i of inside) { const r = from(i) / R; if (r < 1) for (let k = 0; k < 3; k++) body[i * 3 + k] += ax[k] / l * high * R * (1 - r * r) ** curve * female; }
  }
  // the cloth rests on a softened version of the body, so it bridges small dips and points as fabric does.
  // Every other pass gives back most of what a woman's bust would lose, so its shape stays while the points go.
  for (let it = 0; it < 30; it++) {
    const s = body.slice();
    for (let i = 0; i < m; i++) { const a = U.nb[i]; if (a.length < 4) continue; for (let k = 0; k < 3; k++) { let t = 0; for (const j of a) t += s[j * 3 + k]; body[i * 3 + k] += (t / a.length - s[i * 3 + k]) * (it % 2 ? 0.6 - 1.05 * female : 0.6) * U.soft[i]; } }
  }
  const sn = normals(body, U.faces);
  U.free ??= U.verts.map((_, i) => step01(0.12, 0.45, U.cut[i]));
  U.thick ??= U.verts.map((_, i) => 0.028 + (thick - 0.028) * step01(0, 0.45, U.cut[i]));
  for (let i = 0; i < m; i++) if (U.soft[i]) for (let k = 0; k < 3; k++) nn[i * 3 + k] = sn[i * 3 + k];
  for (let i = 0; i < m * 3; i++) q[i] = body[i] + nn[i] * U.thick[(i / 3) | 0];
  for (let it = 0; it < 24; it++) {
    const s = q.slice();
    for (let i = 0; i < m; i++) {
      const a = U.nb[i], free = U.free[i]; if (a.length < 4 || !free) continue;
      let d = 0; const o = i * 3, t = [0, 0, 0];
      for (const j of a) for (let k = 0; k < 3; k++) t[k] += s[j * 3 + k] / a.length;
      for (let k = 0; k < 3; k++) { t[k] = s[o + k] + (t[k] - s[o + k]) * 0.6 * free; d += (t[k] - body[o + k]) * nn[o + k]; }
      const lift = Math.max(0, U.thick[i] - d);
      for (let k = 0; k < 3; k++) q[o + k] = t[k] + nn[o + k] * lift;
    }
  }
  return q;
}
