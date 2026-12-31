// From a photo and the named points on it to everything the figure needs to wear that very garment.
import * as photo from './photo.js';
import { complete, trace, proportions, pointsFor, kindOf } from './fit.js';
import { SHAPES, sleeveOf } from './garments.js';

const r4 = v => Math.round(v * 1e4) / 1e4, r2 = v => Math.round(v * 100) / 100, SIZE = 1000;
export const NAKED = /sleeveless|strap|halter|tank|no sleeve/i;
export const bare = i => NAKED.test(i.info?.sleeves || '') && !/cap/i.test(i.info?.sleeves || '');

// where the garment is: only the clothes when it is being worn, the whole object when it is not
export async function outline(c, view, flatMask) {
  const s = photo.small(c, SIZE); if (view === 'worn') try { const m = await photo.clothes(s); let n = 0; for (const v of m.a) if (v > 0.5) n++; if (n > 0.015 * m.a.length) return { s, m, worn: true }; } catch (e) { console.error(e); }
  const f = flatMask === undefined ? await photo.mask(c) : flatMask; return { s, m: f ? photo.grown(f, s.width, s.height) : { w: s.width, h: s.height, a: new Float32Array(s.width * s.height).fill(1) }, worn: false, whole: !f };
}
const scaled = (P, w, h) => Object.fromEntries(Object.entries(P || {}).map(([k, p]) => [k, [p[0] * w, p[1] * h]]));

// places: fractions of the photo. view: worn, hanging or flat. seen: what outline() gave. Null when this kind of thing is not mapped.
export function fitted(c, seen, places, shape, view, box, sleeveless) {
  const kind = kindOf(shape); if (!kind) return null; const { s, m } = seen, w = s.width, h = s.height, given = scaled(places, w, h), names = pointsFor(shape, sleeveless), known = names.filter(n => given[n]);
  const b0 = photo.boundsOf(m) || [0.05, 0.05, 0.95, 0.95], frame = known.length < 4 && box ? box : b0, { pts, guess } = complete(given, shape, [frame[0] * w, frame[1] * h, frame[2] * w, frame[3] * h], sleeveless);
  const xs = names.map(n => pts[n][0]), ys = names.map(n => pts[n][1]), around = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; if (box && known.length) for (const k of [0, 1, 2, 3]) around[k] = (k < 2 ? Math.min : Math.max)(around[k], box[k] * (k % 2 ? h : w));
  let own = photo.alone(s, m, pts, kind, around, seen.worn); if (!photo.boundsOf(own)) own = m;
  const M = trace(own, pts, shape, sleeveless), P = M.pts, plate = photo.plate(c, own), [L, T, W, H] = plate.at, at = p => [r4((p[0] / w - L) / W), r4((p[1] / h - T) / H)], tail = a => (a.length === 2 && typeof a[0] === 'number' ? at(a) : [...a.slice(0, -2).map(v => (typeof v === 'number' ? r4(v) : v)), ...at(a.slice(-2))]);
  const marks = { view, pts: Object.fromEntries(Object.entries(P).map(([k, p]) => [k, at(p)])) }; for (const k in M) if (Array.isArray(M[k])) marks[k] = Array.isArray(M[k][0]) ? M[k].map(tail) : at(M[k]);
  return { marks, plate: plate.image, own, pts: P, places: Object.fromEntries(names.map(n => [n, [r4(pts[n][0] / w), r4(pts[n][1] / h)]])), guess };
}
// how the ready-made shape is changed to match: longer, wider, sleeves ended where the photo's end
export function shaped(g, i, F, view, sleeveless) {
  const f = proportions(g, i.shape, F.pts, view, { sleeveless }), form = {}; for (const k of ['long', 'flare', 'leg']) if (f[k] && isFinite(f[k]) && Math.abs(f[k] - 1) > 0.025) form[k] = r2(f[k]);
  // worn loose, a garment looks short for its width; only a cropped one is let end above the waist
  if (kindOf(i.shape) === 'top' && form.long < 0.94 && !SHAPES[i.shape].cat.startsWith('dress') && !/crop|waist|short/i.test(`${i.info?.length || ''} ${i.name || ''}`)) form.long = 0.94;
  if (f.neck) { form.neck = f.neck.map(r2); if (/\bv\b|v-?neck|wrap/i.test(i.info?.neckline || '')) form.vee = true; }
  let sleeve = 0; const said = sleeveOf(i.shape, i.info?.sleeves), r = f.sleeve; if (r && !sleeveless) { if (/roll|push/i.test(i.info?.sleeves || '')) sleeve = Math.min(0.84, Math.max(0.4, r)); else if (said) sleeve = Math.min(said + 0.12, Math.max(said - 0.12, r)); else if (r < 0.86 && !/long|full/i.test(i.info?.sleeves || '')) sleeve = Math.max(0.2, r); } else if (sleeveless && pointsFor(i.shape, false).includes('elbowL')) sleeve = 0.05; else if (said) sleeve = said;
  if (['cuffLo', 'cuffRo'].every(n => F.guess.includes(n))) f.thin = 'LR';
  if (f.thin && i.pattern === 'photo') F.marks.thin = f.thin;
  return { form, sleeve: r2(sleeve) };
}
