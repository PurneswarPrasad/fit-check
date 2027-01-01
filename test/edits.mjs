// Checks that a finished figure stays whole when it is edited: another starting figure, height or size, with a saved face and with long hair.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { readPack, openBody, openProxy, fit, measure, joint, attach, relax, growUnder, underFaces, attachWeights, plainNeck } from '../public/body.js';
import { figureOf, missed } from '../public/person.js';
import { reshape } from '../public/likeness.js';
import { hang } from '../public/hair.js';

const file = n => new URL('../public/data/' + n, import.meta.url), FEMALE = { woman: 1, man: 0, neutral: 0.5 }, face = [0.34, 0.33, 0.33];
globalThis.fetch = async u => new Response(fs.readFileSync(new URL(u))); // the face's points are read as the page reads them
const B = openBody(await readPack(new Response(fs.readFileSync(file('body.json'))))), points = JSON.parse(fs.readFileSync(file('face_points.json')));
const figure = (gender, typed, guess) => { const p = { female: FEMALE[gender], muscle: 0.5, face, ...figureOf({ gender, female: FEMALE[gender], typed, guess }) }, f = fit(B, p); return { p, ...f }; };

/* ---------- a saved face stays on the head ---------- */

const spots = P => points.id.map((_, i) => [0, 1, 2].map(k => [0, 1, 2].reduce((s, j) => s + P[points.v[i * 3 + j] * 3 + k] * points.w[i * 3 + j], 0)));
// a made-up face, a little wider and longer than the figure's own, kept while the figure was a man of 175 cm
const then = figure('man', { height: 175 }), own = spots(then.rest), c = [0, 1, 2].map(k => own.reduce((s, q) => s + q[k], 0) / own.length), shape = { at: own.map(q => q.map((v, k) => c[k] + (v - c[k]) * [1.05, 1.03, 1.02][k])), size: 1 };
const chin = B.near(0, 6.35, 1.2), crown = B.near(0, 8.45, 0.1), nape = B.near(0, 5.3, 0.4), look = (P, s) => ({ neck: (P[chin * 3 + 1] - P[nape * 3 + 1]) * s, head: (P[crown * 3 + 1] - P[chin * 3 + 1]) * s });
for (const [g, t] of [['man', { height: 175 }], ['woman', { height: 175 }], ['neutral', { height: 175 }], ['woman', { height: 150 }], ['man', { height: 195 }], ['man', { height: 100 }], ['man', { height: 230 }], ['woman', { height: 165, weight: 110 }]]) {
  const f = figure(g, t), a = look(f.rest, f.m.scale), P = await reshape(B, f.rest.slice(), shape), m = measure(B, P, t.height), b = look(P, m.scale);
  for (const k of ['neck', 'head']) assert.ok(Math.abs(a[k] - b[k]) < 1.5, `${g} ${JSON.stringify(t)}: with a saved face the ${k} is ${b[k].toFixed(1)} cm, not ${a[k].toFixed(1)}`);
  for (const k of ['chest', 'waist', 'hips']) assert.ok(Math.abs(m[k] - f.m[k]) < 2, `${g} ${JSON.stringify(t)}: a saved face changes the ${k} from ${f.m[k].toFixed(1)} to ${m[k].toFixed(1)}`);
}

/* ---------- sizes move together, and impossible ones are drawn as the nearest body ---------- */

const guess = { height: 175, sizes: { shoulder: 44.7, arm: 54.4, inseam: 83.6, chest: 94.7, waist: 79.8, hips: 94.6, weight: 70 } }, plain = figureOf({ gender: 'man', female: 0, typed: { height: 175 }, guess });
for (const k in guess.sizes) assert.ok(Math.abs(plain[k] - guess.sizes[k]) < 0.5, `with nothing typed, the ${k} is the photo's`);
for (const [t, more] of [[{ weight: 90 }, 1], [{ weight: 58 }, -1], [{ chest: 112 }, 1], [{ waist: 100 }, 1]]) { const p = figureOf({ gender: 'man', female: 0, typed: { height: 175, ...t }, guess }); for (const k of ['weight', 'chest', 'waist', 'hips']) assert.ok((p[k] - plain[k]) * more > 1, `${JSON.stringify(t)} should move the ${k}`); }
const ends = { weight: [25, 250], chest: [45, 200], waist: [40, 200], hips: [45, 210], shoulder: [26, 70], inseam: [40, 120], arm: [35, 90] }, steps = []; let n = 0;
for (const g in FEMALE) { for (const k in ends) for (const v of ends[k]) steps.push([g, { height: 172, [k]: v }]); steps.push([g, Object.fromEntries([['height', 100], ...Object.entries(ends).map(([k, v]) => [k, v[0]])])], [g, Object.fromEntries([['height', 230], ...Object.entries(ends).map(([k, v]) => [k, v[1]])])]); }
steps.push(['woman', { height: 150, weight: 99.8, chest: 114.3, waist: 83.8, hips: 102.9 }], ['woman', { height: 175, weight: 74, chest: 98, waist: 84, hips: 85 }], ['man', { height: 195, weight: 74, chest: 98, waist: 84, hips: 97 }]);
for (const [g, t] of steps) {
  const { p, m, rest } = figure(g, t), name = `${g} ${JSON.stringify(t)}`; n++;
  assert.ok(rest.every(Number.isFinite), name); assert.ok(m.hips < m.chest * 1.6 && m.chest < m.hips * 1.5 && m.waist < m.chest * 1.3 && m.waist > m.hips * 0.5, `${name}: chest ${m.chest.toFixed()}, waist ${m.waist.toFixed()}, hips ${m.hips.toFixed()} is no body`);
  for (const k of p.eased) if (Math.abs(p[k] / t[k] - 1) > 0.15) assert.ok(missed(t, m).includes(k), `${name}: the page should say that the ${k} is not as typed`);
}

/* ---------- the body runs on between the belly and the thighs, and between the back and the seat ---------- */

const ring = y => { const l = []; for (let v = 0; v < 13380; v++) if (!B.isArm[v] && Math.abs(B.A.pos[v * 3 + 1] - y) < 0.16) l.push(v); return l; }, FRONT = [1.9, 1.4, 1, 0.6, 0.2, -0.2, -0.6, -1, -1.5], BACK = [3, 2.6, 2.2, 1.8, 1.4, 1, 0.6], rings = new Map([...FRONT, ...BACK].map(y => [y, ring(y)]));
// how far, in cm, the outline falls behind a straight line from the first level to the last
const hollow = (P, s, ys, dir) => { const z = ys.map(y => Math.max(...rings.get(y).map(v => dir * P[v * 3 + 2])) * s), e = ys.length - 1; return Math.max(...z.map((q, i) => z[0] + (z[e] - z[0]) * (ys[0] - ys[i]) / (ys[0] - ys[e]) - q)); };
let shapes = 0;
for (const [g, height] of [['woman', 163], ['man', 176], ['neutral', 170]]) for (const t of [...[18, 22, 27, 34, 41, 48].map(b => ({ height, weight: b * (height / 100) ** 2 })), { height, weight: 85, waist: 112 }, { height, weight: 85, hips: 125 }, { height, weight: 100, waist: 84 }, { height: 150, weight: 99.8, chest: 114.3, waist: 83.8, hips: 102.9 }]) {
  const { m, rest } = figure(g, t), name = `${g} ${JSON.stringify(t)}`, a = hollow(rest, m.scale, FRONT, 1), b = hollow(rest, m.scale, BACK, -1); shapes++;
  assert.ok(a < 2.2, `${name}: the front is cut in by ${a.toFixed(1)} cm between the belly and the thighs`); assert.ok(b < 2.8, `${name}: the back is cut in by ${b.toFixed(1)} cm above the seat`);
}

/* ---------- long hair stays outside the back ---------- */

const U = underFaces(B); let strands = 0;
for (const style of ['long01', 'braid01']) for (const t of [{ height: 163 }, { height: 168, weight: 100 }, { height: 150, weight: 99.8, chest: 114.3, waist: 83.8, hips: 102.9 }]) {
  const f = figure('woman', t), put = relax(B, f.rest, f.m, 0), px = openProxy(await readPack(new Response(fs.readFileSync(file(`hair_${style}.json`))))), q = attachWeights(B, px), hair = put(attach(B, plainNeck(B, f.rest, f.neck), q), q.wi, q.wv), back = put(growUnder(B, f.rest, 0.045, 1), U.wi, U.wv), s = f.m.scale / 100, j = joint(B, f.rest, 'neck01____head'), top = (j[1] - f.m.floor) * s;
  hang(hair, [{ p: back, faces: U.faces, side: 4 }], { top, middle: j[2] * s });
  for (let v = 0; v < hair.length; v += 3) { if (hair[v + 1] > top - 0.05 || hair[v + 2] > 0) continue; let near = null, d = 0.02; for (let w = 0; w < back.length; w += 3) { const e = Math.hypot(back[w] - hair[v], back[w + 1] - hair[v + 1]); if (back[w + 2] < 0 && e < d) { d = e; near = back[w + 2]; } } if (near != null) { strands++; assert.ok(hair[v + 2] < near + 0.01, `${style} ${JSON.stringify(t)}: hair is ${((hair[v + 2] - near) * 100).toFixed(1)} cm inside the back`); } }
}
console.log(`Edited figures: a saved face stays in place, ${n} odd sets of sizes give whole bodies, ${shapes} thin to heavy bodies have no gap under the belly or above the seat, ${strands} points of long hair lie outside the back.`);
