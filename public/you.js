// Turns a selfie into the figure's face, and a full-length photo into its proportions.
// Everything here runs on this device. The photos are never sent or kept: only the finished face and the sizes are.
import * as face from './likeness.js';
import { stance, sizes, headOf } from './stature.js';
import { open, small, parts } from './photo.js';
import { fit, normals } from './body.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const lum = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const flip = c => { const o = canvas(c.width, c.height), x = o.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); return o; };
const crop = (c, b, n = 160) => { const w = (b[2] - b[0]) * c.width, h = (b[3] - b[1]) * c.height, S = Math.max(w, h) * 1.35, o = canvas(n, n); o.getContext('2d').drawImage(c, (b[0] + b[2]) / 2 * c.width - S / 2, (b[1] + b[3]) / 2 * c.height - S / 2, S, S, 0, 0, n, n); return o; };

// Opens a selfie and finds who is in it
export async function read(file) {
  const [photo, mm] = await Promise.all([open(file, 2400), face.lens(file)]), all = await face.faces(photo); if (!all.length) throw new Error('No face could be found in this photo. Please use one that looks straight at the camera, in good light.');
  const width = f => f.box[2] - f.box[0], who = all.filter(f => width(f) > width(all[0]) * 0.45); return { photo, mm, who: who.map(f => ({ f, pic: who.length > 1 ? crop(photo, f.box) : null })) };
}

// The hair in the photo: its colour, and the closest style there is. A first guess that the person can change.
function hairOf(photo, f, m, female, colours) {
  const { w, h } = m, a = m.a[1], at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[(y | 0) * w + (x | 0)]), P = i => [f.p[i].x * w, f.p[i].y * h], top = P(10), chin = P(152), size = Math.hypot(top[0] - chin[0], top[1] - chin[1]), wide = Math.abs(P(454)[0] - P(234)[0]);
  const d = small(photo, Math.max(w, h)).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, some = []; for (let y = Math.max(0, top[1] - size * 0.5 | 0); y < Math.min(h, chin[1]); y += 2) for (let x = Math.max(0, top[0] - wide | 0); x < Math.min(w, top[0] + wide); x += 2) if (at(x, y) > 0.85) { const i = (y * w + x) * 4; some.push([d[i], d[i + 1], d[i + 2]]); }
  if (some.length < 60) return { hair: 'none', hairColor: null };
  // cameras brighten dark hair, so its colour is read from the darker strands and taken down a little
  some.sort((p, q) => lum(p) - lum(q)); const c = some[some.length * 0.3 | 0].map(v => v * 0.72), near = colours.map(([k]) => { const q = rgb(k); return [k, Math.abs(lum(q) - lum(c)) + 0.8 * Math.abs((q[0] - q[2]) - (c[0] - c[2]))]; }).sort((p, q) => p[1] - q[1])[0][0];
  // how far down the hair comes at a place across the forehead, as a share of the face's height
  const low = u => { const x = top[0] + wide * u; let y = top[1] - size * 0.12, last = 0; for (; y < top[1] + size * 0.42; y++) if (at(x, y) > 0.5) last = (y - top[1]) / size; return last; }, L = (low(-0.3) + low(-0.36)) / 2, M = low(0), R = (low(0.3) + low(0.36)) / 2;
  const side = [-0.62, 0.62].map(u => { let n = 0; for (let y = chin[1] - size * 0.15; y < chin[1] + size * 0.25; y++) for (let k = -0.1; k <= 0.1; k += 0.05) if (at(top[0] + wide * (u + k), y) > 0.5) n++; return n / (size * 0.4 * 5); }), long = Math.max(...side) > 0.35, above = (() => { let y = 0; while (y < top[1] && !(at(top[0], y) > 0.5 && at(top[0], y + size * 0.03) > 0.5)) y++; return (top[1] - y) / size; })();
  const parted = L - M > 0.05 && R - M > 0.05, slant = Math.abs(L - R) > 0.09, fringe = M > 0.12;
  return { hairColor: near, hair: long ? (parted ? 'long01' : fringe ? 'toigo_blunt_bob_with_bangs' : 'long01') : female > 0.7 ? null : above < 0.07 && !fringe ? 'buzz' : parted ? 'curtains_short' : slant || fringe ? 'short03' : 'short02' };
}

// got: what `read` gave. n: which of the faces. Returns the new face for the figure.
export async function make(got, n, turned, fig, person, colours) {
  let photo = got.photo, f = got.who[n].f; if (turned) { photo = flip(photo); const all = await face.faces(photo), x = 1 - (f.box[0] + f.box[2]) / 2; f = all.sort((a, b) => Math.abs((a.box[0] + a.box[2]) / 2 - x) - Math.abs((b.box[0] + b.box[2]) / 2 - x))[0]; if (!f) throw new Error('The face could not be found in the turned photo.'); }
  const { stop, notes } = face.check(photo, f); if (stop) throw new Error(stop);
  const m = await parts(small(photo, 1024)), B = fig.body, t = fit(B, person), shape = await face.shapeOf(photo, f, got.mm, t.rest, t.m.scale * 10); await face.reshape(B, t.rest, shape);
  const s = await face.skinOf(B, t.rest, photo, f, { w: m.w, h: m.h, a: m.a[1] }, normals); return { notes, ...hairOf(photo, f, m, person.female, colours), like: { shape, box: s.box.map(v => +v.toFixed(5)), tone: s.hex, iris: s.iris }, image: face.picture(s) };
}

// Opens a full-length photo and reads the body's proportions. from: 'front' or 'side'.
export async function stand(file, from) {
  const photo = await open(file, 2400), s = await stance(photo, parts); if (s.stop) throw new Error(s.stop);
  if (s.side !== (from === 'side')) throw new Error(from === 'side' ? 'This one seems to be from the front. For this place, stand sideways to the camera.' : 'This one seems to be from the side. For this place, face the camera.');
  if (from === 'front') { // the head's size against the body
    const S = s.tall * 0.24, n = s.p[0], c = canvas(640, 640), x = c.getContext('2d'); x.fillStyle = '#ccc'; x.fillRect(0, 0, 640, 640); x.imageSmoothingQuality = 'high'; x.drawImage(photo, n.x - S / 2, n.y - S / 2, S, S, 0, 0, 640, 640); const f = (await face.faces(c))[0], d = (a, b) => Math.hypot(f.p[a].x - f.p[b].x, f.p[a].y - f.p[b].y) * S / s.tall;
    if (f && Math.abs(f.yaw) < 20 && Math.abs(f.pitch) < 20) s.face = { h: d(10, 152), w: d(234, 454) };
  }
  delete s.p; return s;
}
export const body = (front, side, person, loose) => { const r = sizes(front, side, person, loose); if (front?.face) r.head = +headOf(front.face, person.female).toFixed(3); return r; };
