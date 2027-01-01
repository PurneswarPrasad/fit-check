// Turns what someone typed, and what was read from their photo, into one body that could exist. No drawing and no page code in here.
import { usualGirths } from './stature.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mean = l => l.reduce((a, b) => a + b, 0) / l.length;

export const GIRTHS = ['chest', 'waist', 'hips'];
// Height in cm and weight in kg for someone who has given neither
export const TYPICAL = { woman: [163, 58], man: [176, 73], neutral: [170, 66] };
// The thinnest and heaviest figure that is drawn, as a body mass index, and how far each size may lie below and above what is usual on that body.
// Nobody among the 6,068 people of the ANSUR II survey is outside these. A waist gets more room above, as some measure it at the navel.
const THIN = 13, HEAVY = 48, ROOM = { weight: [0.18, 0.12], chest: [0.14, 0.13], waist: [0.16, 0.24], hips: [0.145, 0.11] };

// A usual size at a body mass index, and how much one more point of it adds, in cm
const usual = (k, b, height, female) => { const at = q => usualGirths({ height, weight: q * (height / 100) ** 2, female })[k], a = at(20), each = at(21) - a; return [a + (b - 20) * each, each]; };

// typed: sizes the person gave. guess: { sizes, height } from their full-length photo, or nothing.
// Returns every size the figure should have. soft: the sizes that are only estimates. eased: typed sizes that no body could have together with the others, and what is drawn instead.
export function figureOf({ gender, female, typed, guess }) {
  const [h0, w0] = TYPICAL[gender], height = typed.height || h0, m2 = (height / 100) ** 2, q = guess ? height / guess.height : 1;
  const read = k => (guess?.sizes[k] ? guess.sizes[k] * (k === 'weight' ? q * q : q) : 0);
  // the body the photo shows, or a typical one. Typed sizes then move it: someone heavier than they look has bigger hips too
  const b0 = (read('weight') || w0 * (height / h0) ** 2) / m2, from = k => read(k) || usual(k, b0, height, female)[0], given = GIRTHS.filter(k => typed[k]);
  const shift = given.length ? mean(given.map(k => (typed[k] - from(k)) / usual(k, b0, height, female)[1])) : 0, heavier = typed.weight ? typed.weight / m2 - b0 : 0;
  const move = typed.weight ? (given.length ? (heavier + shift) / 2 : heavier) : shift * [0, 0.6, 0.8, 0.95][given.length];
  const p = { weight: typed.weight || Math.max(THIN, b0 + move) * m2 };
  for (const k of GIRTHS) p[k] = typed[k] || Math.max(from(k) * 0.6, from(k) + move * usual(k, b0, height, female)[1]);
  for (const k of ['shoulder', 'inseam', 'arm']) if (typed[k] || read(k)) p[k] = typed[k] || read(k);

  // one body that all the sizes are near to, and no size further from it than people are
  const points = [[p.weight / m2, typed.weight ? 1.5 : 0.4], ...GIRTHS.map(k => { const [a, each] = usual(k, 20, height, female); return [20 + (p[k] - a) / each, typed[k] ? 1 : 0.3]; })].map(([b, w]) => [clamp(b, 8, 75), w]);
  const b = clamp(points.reduce((s, [v, w]) => s + v * w, 0) / points.reduce((s, [, w]) => s + w, 0), THIN, HEAVY), within = (k, v, u) => { const r = typed[k] || read(k) ? 1 : 0.5; return clamp(v, u * (1 - ROOM[k][0] * r), u * (1 + ROOM[k][1] * r)); };
  p.weight = clamp(within('weight', p.weight / m2, b), THIN, HEAVY) * m2;
  for (const k of GIRTHS) p[k] = within(k, p[k], usual(k, b, height, female)[0]);
  const own = { shoulder: 0.254 - 0.021 * female, inseam: 0.492 - 0.019 * female, arm: 0.298 - 0.018 * female };
  for (const [k, r] of [['shoulder', 0.2], ['inseam', 0.14], ['arm', 0.22]]) if (p[k]) p[k] = clamp(p[k], own[k] * height * (1 - r), own[k] * height * (1 + r));
  const eased = Object.keys(p).filter(k => typed[k] && Math.abs(p[k] / typed[k] - 1) > 0.005);
  return { ...p, height, soft: Object.keys(p).filter(k => !typed[k]), eased };
}

// The typed sizes that the finished figure (its measurements are `m`) does not have
export const missed = (typed, m) => ['weight', ...GIRTHS, 'shoulder', 'inseam', 'arm'].filter(k => typed[k] && Math.abs(m[k] - typed[k]) > (k === 'weight' ? Math.max(4, typed[k] * 0.12) : 2));
