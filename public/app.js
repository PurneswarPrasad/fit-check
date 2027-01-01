// Steps, questions and saving. Everything is kept in cm and kg; inches and pounds are only for display.
import { createFigure } from './view.js';
import { SLEEVED, SLEEVES, sleeveOf, SHAPES, CATS, PATTERNS, SAMPLES, clash } from './garments.js';
import { api, keyFrom } from './api.js';
import * as photo from './photo.js';
import * as you from './you.js';
import { figureOf, missed } from './person.js';
import { outline, fitted, shaped, bare } from './real.js';
import { POINTS, kindOf, pointsFor } from './fit.js';
import { LETTERS, CHARTS, CUTS, sizable } from './sizes.js';

const $ = id => document.getElementById(id);
const GENDERS = { woman: ['Woman', 1], man: ['Man', 0], neutral: ['Gender-neutral', 0.5] };
const ASK = {
  height: { t: 'How tall are you?', how: 'Stand barefoot against a wall and mark the top of your head.', min: 100, max: 230, usual: [135, 208] },
  weight: { t: 'What do you weigh?', how: 'Your usual weight is fine. It shapes the arms, legs and face.', min: 25, max: 250, usual: [35, 180] },
  chest: { t: 'Chest or bust', how: 'Wrap the tape around the fullest part, under your arms, keeping it level.', min: 45, max: 200, usual: [66, 160] },
  waist: { t: 'Waist', how: 'Measure around the narrowest part, just above your belly button, without pulling tight.', min: 40, max: 200, usual: [50, 160] },
  hips: { t: 'Hips', how: 'Feet together, measure around the widest part of your seat.', min: 45, max: 210, usual: [68, 165] },
};
const EXTRA = {
  shoulder: { t: 'Shoulder width', how: 'Across the back, from one shoulder edge to the other.', min: 26, max: 70 },
  inseam: { t: 'Inseam', how: 'From the crotch down the inside of the leg to the floor.', min: 40, max: 120 },
  arm: { t: 'Arm length', how: 'From the shoulder edge to the wrist bone.', min: 35, max: 90 },
};
const BUILDS = { soft: ['Softer', 0.28], average: ['Average', 0.5], toned: ['Toned', 0.7], muscular: ['Muscular', 0.92] };
const FACES = [['Face A', [0.34, 0.33, 0.33]], ['Face B', [0.1, 0.1, 0.8]], ['Face C', [0.1, 0.8, 0.1]], ['Face D', [0.8, 0.1, 0.1]]];
const TONES = ['#f0cdb4', '#e4b795', '#d6a27d', '#c48c66', '#ad7550', '#925d3d', '#784a30', '#5f3a27', '#48291c', '#341d15'];
const HAIRS = [['short01', 'Textured crop'], ['short02', 'Short, brushed'], ['short04', 'Swept back'], ['culturalibre_hair_02', 'Quiff'], ['short03', 'Side fringe'], ['curtains_short', 'Curtains, short'], ['curtains', 'Curtains, longer'], ['coils', 'Short coils'], ['afro', 'Afro'], ['toigo_curled_under_bob', 'Bob'], ['toigo_blunt_bob_with_bangs', 'Bob with fringe'], ['long01', 'Long, straight'], ['ponytail01', 'Ponytail'], ['braid01', 'Side braid'], ['elvs_reverse_french_braid_bun', 'Braided bun'], ['buzz', 'Buzz cut'], ['none', 'No hair']];
const HAIRCOL = [['#15100e', 'Black'], ['#2b1b13', 'Dark brown'], ['#4a2e1e', 'Brown'], ['#76492b', 'Chestnut'], ['#8c3f22', 'Auburn'], ['#b8895a', 'Dark blonde'], ['#dcbd8b', 'Light blonde'], ['#8f8d8b', 'Grey'], ['#dedbd6', 'White']];
const STEPS = ['welcome', 'gender', 'height', 'you', ...Object.keys(ASK).slice(1), 'extra', 'look', 'review', 'done'];

const fresh = () => ({ step: 'welcome', consent: false, unit: 'metric', gender: null, body: {}, build: 'average', face: 0, tone: TONES[2], hair: null, hairColor: HAIRCOL[1][0], confirmed: false, like: null, guess: null, items: null, on: [] });
let S = fresh(), fig = null, timer = 0, back = null, canSave = true;

// Everything is saved to the person's own account, a moment after each change.
const A = { user: null, rev: 0, left: 0, saving: null, dirty: false }; let saver = 0;
const save = () => { if (!A.user) return; A.dirty = true; clearTimeout(saver); saver = setTimeout(push, 700); };
async function push() {
  if (A.saving || !A.dirty || !A.user) return A.saving; A.dirty = false; clearTimeout(saver);
  A.saving = api('PUT', 'state', { rev: A.rev, state: S }).then(r => { A.rev = r.rev; if (!canSave) tell(''); canSave = true; }).catch(async e => {
    if (e.status === 409) { const m = await api('GET', 'me').catch(() => null); if (m?.user) { enter(m); W.edit = null; W.note = 'This wardrobe was changed on another device, so the newest version was loaded.'; draw(true); refresh(); } }
    else if (e.status === 401) { A.user = null; S = fresh(); draw(true); refresh(); } else { canSave = false; A.dirty = true; saver = setTimeout(push, 8000); const n = $('note'); if (n) n.textContent = 'Not saved yet: ' + e.message; tell('Not saved yet: ' + e.message, true); } });
  await A.saving; A.saving = null; if (A.dirty && canSave) return push();
}
addEventListener('visibilitychange', () => { if (document.hidden) push(); }); addEventListener('beforeunload', e => { if (A.dirty || A.saving) { push(); e.preventDefault(); } });
function enter(m) { A.user = m.user; A.rev = m.rev; A.left = m.left; S = { ...fresh(), ...m.state, consent: true }; if (S.step === 'welcome') S.step = 'gender'; }

/* units */
const imp = () => S.unit === 'imperial', unitOf = k => (k === 'weight' ? (imp() ? 'lb' : 'kg') : imp() ? 'in' : 'cm');
const out = (k, v) => (imp() ? v / (k === 'weight' ? 0.45359237 : 2.54) : v), inn = (k, v) => (imp() ? v * (k === 'weight' ? 0.45359237 : 2.54) : v);
const r1 = v => String(Math.round(v * 10) / 10);
const say = (k, v) => (k === 'height' && imp() ? (i => `${Math.floor(i / 12)} ft ${i % 12} in`)(Math.round(v / 2.54)) : `${k === 'weight' ? Math.round(out(k, v)) : r1(imp() ? out(k, v) : Math.round(v))} ${unitOf(k)}`);
const read = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) && v > 0 ? v : null; };

/* figure */
// Sizes the person typed always win. What their full-length photo says comes next, moved along with what they typed, and then what is usual.
const figure = (typed = S.body) => { const g = S.gender || 'woman'; return figureOf({ gender: g, female: GENDERS[g][1], typed, guess: S.guess }); };
const person = () => ({ female: GENDERS[S.gender || 'woman'][1], muscle: BUILDS[S.build][1], face: FACES[S.face][1], ...figure() });
// what the photo says about a size nobody typed
const seen = k => (S.guess?.sizes[k] ? figure({ ...S.body, [k]: undefined })[k] : null);
// said when the sizes cannot all be had on one body
const offNote = () => { const m = fig?.last?.m, off = m ? missed(S.body, m) : []; return off.length ? `The figure cannot show these sizes exactly, so it is as close as it can get. It shows ${off.map(k => `${k === 'weight' ? 'weight' : (ASK[k] || EXTRA[k]).t.toLowerCase()} at ${say(k, m[k])}`).join(', ')}.` : ''; };
const look = () => ({ tone: S.tone, hair: S.hair || (S.gender === 'man' ? 'short01' : S.gender === 'neutral' ? 'short03' : 'toigo_curled_under_bob'), hairColor: S.hairColor, ...ownFace() });
// The person's own face. The finished picture is fetched once from their account; a face being tried is shown before it is kept.
let kept = { v: 0, image: null };
const ownFace = () => { const t = W.like?.trial; if (t) return { likeness: { ...t.like, image: t.image }, tone: t.like.tone, ...(t.hair && { hair: t.hair }), hairColor: t.hairColor || S.hairColor }; return S.like ? { likeness: { ...S.like, image: kept.v === S.like.v ? kept.image : null } } : {}; };
async function faceIn() { if (!S.like || kept.v === S.like.v) return; const v = S.like.v, q = await fetch('/api/photo/likeness/face?v=' + v); if (!q.ok && q.status !== 404) throw new Error('face ' + q.status); kept = { v, image: q.ok ? await photo.open(await q.blob(), 1024, true) : null }; }
let busy = false, again = false;
async function refresh() {
  if (!fig) return; if (busy) { again = true; return; }
  busy = true;
  try { const on = S.step === 'done' ? wearing() : []; await Promise.all([faceIn(), ...on.map(cloth)]); await fig.show(person(), look(), on.map(dressed)); $('load').hidden = true; tags(); if (S.step === 'review' || S.step === 'extra') facts(); if ($('off')) $('off').textContent = offNote(); if (S.step === 'you') document.querySelectorAll('[data-read]').forEach(x => { const k = x.dataset.read; if (!S.body[k] && !seen(k)) x.parentNode.previousSibling.textContent = say(k, fig.last.m[k]); }); }
  catch (e) { console.error(e); $('load').hidden = false; $('load').textContent = 'Part of the figure did not load. Check your connection, then change any setting to try again.'; }
  busy = false; if (again) { again = false; refresh(); }
}
const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 140); };

/* labels beside the figure */
function tags() {
  const box = $('tags'), m = fig.last.m; box.replaceChildren();
  if (!S.gender || S.step === 'done') return;
  for (const k of ['chest', 'waist', 'hips']) { const d = document.createElement('div'), s = document.createElement('span'), b = document.createElement('b'); s.textContent = k === 'chest' ? 'Chest' : k[0].toUpperCase() + k.slice(1); b.textContent = say(k, S.body[k] || m[k]) + (S.body[k] ? '' : ' est.'); d.append(s, b); d.dataset.k = k; box.append(d); }
  place({ zoom: 0 });
}
function place(v) {
  if (!fig?.last) return; const w = $('figure').clientWidth;
  for (const d of $('tags').children) { d.style.top = fig.mark(fig.last.m.levels[d.dataset.k]) + 'px'; d.style.left = Math.max(10, w / 2 - (w < 520 ? w * 0.47 : 300)) + 'px'; d.style.setProperty('--lead', w < 520 ? '14px' : '56px'); d.style.opacity = v.zoom > 0.06 ? 0 : 1; }
}

/* small builders: all text goes in as text */
const el = (t, p = {}, ...kids) => { const e = document.createElement(t); for (const k in p) k.startsWith('on') ? e.addEventListener(k.slice(2), p[k]) : k in e && k !== 'list' ? (e[k] = p[k]) : e.setAttribute(k, p[k]); e.append(...kids.flat().filter(x => x != null)); return e; };
const icon = d => { const n = 'http://www.w3.org/2000/svg', s = document.createElementNS(n, 'svg'), p = document.createElementNS(n, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
const I = { add: 'M20.500 11.500V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2H8l1.500-2.500h4M12 16.500a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600ZM19 2.500v6M16 5.500h6', find: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.300 15.300 20.500 20.500', x: 'M6.500 6.500l11 11M17.500 6.500l-11 11', tick: 'm5.500 12.500 4.200 4.200 8.800-9.200', more: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 10.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400ZM9 18.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400Z', dots: 'M6 12h.01M12 12h.01M18 12h.01', eye: 'M2.500 12C4.500 8 8 6 12 6s7.500 2 9.500 6c-2 4-5.500 6-9.500 6s-7.500-2-9.500-6ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', shut: 'M2.500 12C4.500 8 8 6 12 6s7.500 2 9.500 6c-2 4-5.500 6-9.500 6s-7.500-2-9.500-6ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 20 20 4' };
const phone = matchMedia('(max-width:760px)'); // the phone layout, as in style.css
const press = (b, on) => (b.setAttribute('aria-pressed', on), b);
const go = s => { if (s !== 'you') W.like = null; S.step = s; save(); draw(true); };
const nav = (next, label = 'Next', off = false) => { const i = STEPS.indexOf(S.step), prev = back || STEPS[i - 1]; return el('div', { className: 'go' }, i > 1 && !back ? el('button', { className: 'btn', id: 'back', onclick: () => go(prev) }, 'Back') : null, el('button', { className: 'btn main', id: 'next', disabled: off, onclick: next }, back ? 'Done' : label)); };
const after = s => () => { const b = back; back = null; go(b || s); };
const title = t => el('h1', { tabIndex: -1 }, t);
const units = redraw => el('div', { className: 'seg', role: 'group', 'aria-label': 'Units' }, [['metric', 'cm, kg'], ['imperial', 'in, lb']].map(([u, n]) => press(el('button', { id: 'u-' + u, onclick: () => { S.unit = u; save(); redraw(); tags(); } }, n), S.unit === u)));

// Is this likely to be a slip of the finger or the wrong unit? Never about the body itself.
function doubt(k, v) {
  const a = ASK[k] || EXTRA[k], B = S.body;
  if (v < a.min || v > a.max) return { stop: true, text: `That is outside what the figure can show (${say(k, a.min)} to ${say(k, a.max)}). It may be a typing slip or the other unit.` };
  const odd = 'That looks like it could be a typing slip. Please check it. If it is right, just carry on.';
  if (a.usual && (v < a.usual[0] || v > a.usual[1])) return { text: odd };
  if (k === 'weight' && B.height) { const b = v / (B.height / 100) ** 2; if (b < 13 || b > 60) return { text: odd }; }
  if (k === 'waist' && B.chest && (v > B.chest * 1.35 || v < B.chest * 0.55)) return { text: odd };
  if (k === 'hips' && B.waist && (v > B.waist * 1.9 || v < B.waist * 0.72)) return { text: odd };
  return null;
}

function ask(k) {
  const a = ASK[k], note = el('p', { className: 'warn', role: 'status' }), v = S.body[k], est = seen(k) || (k !== 'height' && S.guess && fig?.last?.m[k]), from = est ? `Your photo suggests about ${say(k, est)}. Type yours if you know it, or leave it empty to use this.` : ''; let val = v ?? null;
  const check = () => { const d = val == null ? null : doubt(k, val); note.textContent = d?.text || (val == null ? from : ''); note.className = d ? 'warn' : 'soft'; const n = $('next'); if (n) n.disabled = (val == null && !from) || !!d?.stop; if (val == null && from && S.body[k]) { delete S.body[k]; save(); soon(); } if (val != null && !d?.stop) { S.body[k] = val; save(); soon(); } };
  const next = () => { if (!$('next').disabled) after(STEPS[STEPS.indexOf(k) + 1])(); };
  const box = (id, value, u, on, ph) => el('label', {}, el('input', { id, type: 'text', inputMode: 'decimal', autocomplete: 'off', value, placeholder: ph, 'aria-label': `${a.t} in ${u}`, oninput: on, onkeydown: e => e.key === 'Enter' && next() }), u);
  let fields;
  if (k === 'height' && imp()) { const i = v ? Math.round(v / 2.54) : null, t = Math.round(person().height / 2.54), on = () => { const f = read($('q-ft').value), n = read($('q-in').value) || 0; val = f ? (f * 12 + n) * 2.54 : null; check(); }; fields = [box('q-ft', i ? Math.floor(i / 12) : '', 'ft', () => { $('q-in').placeholder = read($('q-ft').value) ? '0' : String(t % 12); on(); }, String(Math.floor(t / 12))), box('q-in', i ? i % 12 : '', 'in', on, i ? '0' : String(t % 12))]; } // once the feet are given, no inches means 0 inches, and the box says so
  else { const typical = est || person()[k]; fields = [box('q-' + k, v ? r1(out(k, v)) : '', unitOf(k), e => { val = read(e.target.value); if (val != null) val = inn(k, val); check(); }, String(Math.round(out(k, typical))))]; }
  setTimeout(check);
  return [title(a.t), el('p', { className: 'soft' }, a.how), units(() => draw()), el('div', { className: 'field' }, fields), note, el('p', { className: 'warn', id: 'off', role: 'status' }, offNote()), nav(next, 'Next', v == null && !from)];
}

const PANEL = {
  welcome: () => (W.code ? join() : signIn()),
  gender: () => [title('Which figure should we start from?'), el('p', { className: 'soft' }, 'This sets the starting shape. Your measurements do the rest.'),
    el('div', { className: 'opts' }, Object.entries(GENDERS).map(([k, [n]]) => press(el('button', { className: 'opt', id: 'g-' + k, onclick: () => { S.gender = k; save(); draw(); refresh(); } }, n), S.gender === k))), nav(after('height'), 'Next', !S.gender)],
  ...Object.fromEntries(Object.keys(ASK).map(k => [k, () => ask(k)])),
  extra: () => [title('Three more, if you know them'), el('p', { className: 'soft' }, 'Leave any of these empty and the figure uses an estimate.'), units(() => draw()),
    ...Object.entries(EXTRA).map(([k, a]) => { const note = el('p', { className: 'warn', role: 'status' });
      return el('div', {}, el('h2', {}, a.t), el('p', { className: 'small' }, a.how), el('div', { className: 'field', style: 'margin:0 0 6px' }, el('label', {}, el('input', { className: 'sm', id: 'q-' + k, type: 'text', inputMode: 'decimal', autocomplete: 'off', value: S.body[k] ? r1(out(k, S.body[k])) : '', 'aria-label': `${a.t} in ${unitOf(k)}`, 'data-est': k,
        oninput: e => { let v = read(e.target.value); if (v != null) v = inn(k, v); const d = v == null ? null : doubt(k, v); note.textContent = d?.text || ''; if (d?.stop || v == null) delete S.body[k]; else S.body[k] = v; save(); soon(); } }), unitOf(k))), note); }),
    el('p', { className: 'warn', id: 'off', role: 'status' }, offNote()), nav(after('look'))],
  look: () => { const pick = (k, v, b) => press(b, (k === 'hair' ? look().hair : S[k]) === v), set = (k, v) => () => { S[k] = v; save(); const y = document.querySelector('.panel').scrollTop, id = document.activeElement?.id; draw(); document.querySelector('.panel').scrollTop = y; $(id)?.focus({ preventScroll: true }); refresh(); };
    return [title('Make it look like you'),
      el('h2', {}, 'Build'), el('div', { className: 'opts two' }, Object.entries(BUILDS).map(([k, [n]]) => pick('build', k, el('button', { className: 'opt', id: 'b-' + k, onclick: set('build', k) }, n)))),
      el('h2', {}, 'Skin tone'), el('div', { className: 'sw' }, [...(S.like ? [S.like.tone] : []), ...TONES].map((c, i) => pick('tone', c, el('button', { id: 't-' + i, 'aria-label': S.like ? (i ? `Skin tone ${i} of ${TONES.length}, light to dark` : 'Skin tone from your photo') : `Skin tone ${i + 1} of ${TONES.length}, light to dark`, style: '--c:' + c, onclick: set('tone', c) })))),
      ...(S.like ? [el('h2', {}, 'Face'), el('p', { className: 'small', style: 'margin:0' }, 'The face comes from your selfie.')] : [el('h2', {}, 'Face shape'), el('div', { className: 'opts two' }, FACES.map(([n], i) => pick('face', i, el('button', { className: 'opt', id: 'f-' + i, onclick: set('face', i) }, n))))]), el('button', { className: 'link', id: 'to-you', onclick: () => { back ||= 'look'; go('you'); } }, S.like ? 'Change or remove my face' : 'Use a selfie for the face'),
      el('h2', {}, 'Hair style'), el('div', { className: 'opts two' }, HAIRS.map(([k, n]) => pick('hair', k, el('button', { className: 'opt', id: 'h-' + k, onclick: set('hair', k) }, n)))),
      el('h2', {}, 'Hair colour'), el('div', { className: 'sw' }, HAIRCOL.map(([c, n], i) => pick('hairColor', c, el('button', { id: 'c-' + i, 'aria-label': n, title: n, style: '--c:' + c, onclick: set('hairColor', c) })))),
      nav(after('review'))]; },
  you: () => youPanel(),
  review: () => [title('Does this look right?'), el('p', { className: 'soft' }, 'Turn it all the way round and zoom in. Change anything that seems off.'), el('div', { id: 'facts' }),
    el('button', { className: 'link', id: 'to-look', onclick: () => { back = 'review'; go('look'); } }, 'Change build, skin, face or hair'), el('button', { className: 'link', id: 'to-you', onclick: () => { back = 'review'; go('you'); } }, S.like ? 'Change my face or my full-length photo' : 'Make the face look like me, from a selfie'), el('button', { className: 'link', id: 'to-g', onclick: () => { back = 'review'; go('gender'); } }, 'Change starting figure'),
    el('div', { className: 'go' }, el('button', { className: 'btn main', id: 'next', onclick: () => { S.confirmed = true; go('done'); refresh(); } }, S.confirmed ? 'Back to the wardrobe' : 'Yes, this is my figure'))],
  done: () => (W.people ? people() : W.add ? adding() : W.edit ? itemForm() : wardrobe()),
};
function wipe() {
  const box = el('div', {}), first = () => box.replaceChildren(el('button', { className: 'link red', id: 'del', onclick: second }, A.user?.owner ? 'Delete all my data' : 'Delete all my data and close my account'));
  const second = () => { box.replaceChildren(el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, el('button', { className: 'btn', id: 'del-yes', style: 'background:#b3261e;color:#fff', onclick: async e => { e.target.disabled = true; e.target.textContent = 'Deleting…'; clearTimeout(saver); A.dirty = false; await A.saving; let r; try { r = await api('DELETE', 'account'); } catch (x) { box.replaceChildren(el('p', { className: 'warn', role: 'alert' }, 'Nothing was deleted. ' + x.message), el('button', { className: 'btn', onclick: second }, 'Try again')); return; }
    tex.clear(); kept = { v: 0, image: null }; if (!r.kept) A.user = null; else A.rev++; S = fresh(); if (r.kept) { S.consent = true; S.step = 'gender'; } back = null; Object.assign(W, { q: '', cat: 'all', tint: '', edit: null, note: r.kept ? '' : 'Everything has been deleted, and your account is closed.' }); draw(true); refresh(); fig?.reset(); } }, 'Delete everything'), el('button', { className: 'btn', id: 'del-no', onclick: first }, 'Keep it'))); $('del-no').focus(); };
  first(); return box;
}

/* the person's own face and proportions, from photos that stay on this device */
const PRIVATE = 'Your photos stay on this device. They are not uploaded, and no AI service sees them.';
// takes the face, its picture and the sizes read from photos out of the account
function likeOff(done) {
  const box = el('div', {}), first = () => box.replaceChildren(el('button', { className: 'link red', id: 'like-del', onclick: second }, 'Remove my likeness')), second = () => { box.replaceChildren(el('p', { className: 'small' }, 'This takes the face, and anything read from your photos, out of your account. Sizes you typed stay.'), el('div', { style: 'display:flex;gap:10px' }, el('button', { className: 'btn', id: 'like-yes', style: 'background:#b3261e;color:#fff', onclick: async e => {
    e.target.disabled = true; try { await api('DELETE', 'photo/likeness'); } catch (x) { box.replaceChildren(el('p', { className: 'warn', role: 'alert' }, 'Nothing was removed. ' + x.message)); return; }
    if (S.like && S.tone === S.like.tone) S.tone = TONES[2]; S.like = S.guess = null; kept = { v: 0, image: null }; W.like = null; W.note = 'Your likeness has been removed.'; save(); await push(); draw(true); refresh(); } }, 'Remove'), el('button', { className: 'btn', id: 'like-no', onclick: first }, 'Keep it'))); $('like-no').focus(); }; first(); return box;
}
const picker = (id, name, hint, on, cam) => { const i = el('input', { type: 'file', accept: 'image/*', id, 'aria-label': name, onchange: () => i.files[0] && on(i.files[0]) }); if (cam) i.setAttribute('capture', cam); return el('div', { className: 'drop' }, el('span', {}, name, el('small', {}, hint)), i); };
const working = async (t, f) => { const D = W.like; D.doing = t; D.error = ''; draw(); await new Promise(r => setTimeout(r, 60)); try { await f(D); } catch (e) { console.error(e); D.error = /^[A-Z].*[.]$/.test(e.message) ? e.message : 'That did not work. Check your connection and try again.'; } if (W.like !== D) return; D.doing = ''; draw(); refresh(); };
function youPanel() {
  const D = (W.like ??= {}), next = () => { W.like = null; after('weight')(); refresh(); }, err = el('p', { className: 'warn', role: 'alert' }, D.error || '');
  if (D.doing) return [title(D.trial || S.like ? 'One moment' : 'Making the face'), el('p', { className: 'wait', role: 'status' }, D.doing)];
  const SHAPING = 'Shaping the face and laying on the skin. This can take half a minute.', shape = async (D, n) => { const t = await you.make(D.got, n, D.turned, fig, person(), HAIRCOL); D.n = n; D.trial = t; if (W.like === D) fig.look(1); }, build = n => working(SHAPING, D => shape(D, n));
  const start = f => { if (!$('is-me').checked) { err.textContent = 'Please tick the box first.'; $('is-me').focus(); return; } if (!fig) { err.textContent = 'The figure is still loading. Try again in a moment.'; return; } D.trial = D.got = null; D.turned = false; working('Finding your face. The first time takes a little longer.', async D => { D.got = await you.read(f); if (D.got.who.length < 2 && W.like === D) { D.doing = SHAPING; draw(); await new Promise(r => setTimeout(r, 60)); await shape(D, 0); } }); };
  if (D.trial) { const t = D.trial, chosen = t.hair || look().hair; return [title('Is this you?'), el('p', { className: 'soft' }, 'Turn the figure and zoom in. Hair is the closest ready-made style, so pick the one most like yours.'), ...t.notes.map(n => el('p', { className: 'warn' }, n)), err,
    el('h2', {}, 'Hair style'), el('div', { className: 'opts two' }, HAIRS.map(([k, n]) => press(el('button', { className: 'opt', id: 'h-' + k, onclick: () => { t.hair = k; const y = document.querySelector('.panel').scrollTop; draw(); document.querySelector('.panel').scrollTop = y; $('h-' + k).focus({ preventScroll: true }); refresh(); } }, n), chosen === k))),
    el('button', { className: 'link', id: 'turned', onclick: () => { D.turned = !D.turned; build(D.n); } }, D.turned ? 'Turn it back the way it was' : 'Left and right are swapped'), el('button', { className: 'link', id: 'again', onclick: () => { W.like = {}; draw(true); refresh(); } }, 'Try another photo'),
    el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: () => { W.like = {}; draw(true); refresh(); } }, 'Cancel'), el('button', { className: 'btn main', id: 'next', onclick: () => working('Keeping your face', async D => { const v = Date.now(); await api('PUT', 'photo/likeness/face', await photo.toBlob(t.image, true, 0.92)); kept = { v, image: t.image }; S.like = { ...t.like, v }; if (S.guess?.head) S.like.shape = { ...S.like.shape, size: S.guess.head }; S.tone = t.like.tone; if (t.hair) S.hair = t.hair; if (t.hairColor) S.hairColor = t.hairColor; W.like = {}; save(); draw(true); refresh(); }) }, 'Yes, keep it'))]; }
  if (D.got?.who.length > 1) return [title('Which one is you?'), el('p', { className: 'soft' }, 'Only the face you choose is used.'), err, el('div', { className: 'grid faces' }, D.got.who.map((w, i) => el('button', { className: 'opt', id: 'who-' + i, 'aria-label': `Face ${i + 1} of ${D.got.who.length}`, onclick: () => build(i) }, w.pic))), el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: () => { W.like = {}; draw(true); } }, 'Cancel'))];
  if (!S.like || D.redo) return [title(D.redo ? 'Use a different selfie' : 'Want it to look like you?'), el('p', { className: 'soft' }, 'Add a selfie and the figure gets your face. This is optional, and you can do it later.'), el('p', {}, PRIVATE + ' Only the finished face is kept, in your private account, and you can remove it at any time.'),
    el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'is-me', checked: !!D.me, onchange: e => { D.me = e.target.checked; err.textContent = ''; } }), el('span', {}, 'This is a photo of me, I am 18 or older, and I agree to the finished face being kept in my account.')),
    picker('selfie', 'Add a selfie', 'Take a photo or choose one', start), err, el('p', { className: 'small' }, 'Best: look straight at the camera with a relaxed face, in even light such as facing a window. Hair off the forehead, no glasses or cap.'), D.redo ? el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: () => { W.like = {}; draw(true); } }, 'Cancel')) : nav(next, 'Skip this')];
  // the full-length photo is only offered once there is a face
  const g = S.guess, seeing = (f, k) => working(k === 'side' ? 'Reading the side view' : 'Reading your proportions. The first time takes a little longer.', async D => { const s = await you.stand(f, k); D[k] = s; measureUp(); if (k === 'front') fig.look(0); }), loose = D.loose ?? g?.loose ?? true;
  const measureUp = () => { if (!D.front) return; const q = you.body(D.front, D.side, person(), D.loose ?? g?.loose ?? true); S.guess = { ...q, height: person().height, loose: D.loose ?? g?.loose ?? true }; if (q.head) S.like = { ...S.like, shape: { ...S.like.shape, size: q.head } }; save(); };
  return [title('Your face is on the figure'), el('p', { className: 'soft' }, g ? 'Your proportions were read from the photo. Sizes you type always win, and you can change any of them now or later.' : 'Now add a full-length photo, if you like, and the body gets your proportions. This is optional too.'),
    g ? el('dl', { className: 'read' }, Object.keys({ ...ASK, ...EXTRA }).filter(k => k !== 'height').flatMap(k => [el('dt', {}, k === 'weight' ? 'Weight' : (ASK[k] || EXTRA[k]).t), el('dd', {}, S.body[k] ? say(k, S.body[k]) : seen(k) ? say(k, seen(k)) : '…'), el('dd', {}, el('small', { 'data-read': k }, S.body[k] ? 'typed by you' : g.how[k] === 'seen' ? 'measured' : 'estimate'))])) : null,
    el('div', { className: 'seg worn', role: 'group', 'aria-label': 'Clothes in the photo' }, [[true, 'Loose clothes'], [false, 'Close-fitting clothes']].map(([v, n]) => press(el('button', { id: v ? 'loose' : 'close', onclick: () => { D.loose = v; if (D.front) measureUp(); else if (g) { D.error = 'Add the photo again to read it that way.'; } draw(); refresh(); } }, n), loose === v))),
    picker('tall', g ? 'Use another full-length photo' : 'Add a full-length photo', 'From the front, head to toe, arms a little away from the body', f => seeing(f, 'front')), g && D.front ? picker('tall-side', D.side ? 'Use another side view' : 'Add a side view', 'Optional. It shows how deep the body is', f => seeing(f, 'side')) : null, err,
    el('p', { className: 'small' }, PRIVATE + ' Only the sizes are kept. Stand straight with the phone at waist height, about 3 metres away. Loose clothes hide the body, so chest, waist, hips and weight are then estimates.'),
    el('button', { className: 'link', id: 'reface', onclick: () => { W.like = { redo: true }; S.like && draw(true); } }, 'Use a different selfie'), likeOff(),
    g && !back ? el('button', { className: 'link', id: 'quick', onclick: () => { W.like = null; go('look'); refresh(); } }, 'Use these sizes and skip the questions') : null, nav(next, g ? 'Check each size' : 'Continue')].filter(Boolean);
}

/* wardrobe */
const W = { q: '', cat: 'all', tint: '', edit: null, note: '', busy: '', code: /^#join=([\w-]{20,})$/.exec(location.hash)?.[1] || '' };
const items = () => S.items || SAMPLES, find = id => items().find(i => i.id === id);
// an item being added or lined up is shown on the figure before it is saved
const wearing = () => { const on = S.on.map(find).filter(Boolean), t = W.trying; return t ? [...on.filter(i => i.id !== t.id && !clash(t, i)), t] : on; };
const TINTS = ['Black', 'White', 'Grey', 'Beige', 'Brown', 'Red', 'Pink', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
function tint(hex) { // the everyday name of a colour
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, c = hi - lo, s = c ? c / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !c ? 0 : (hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60;
  if (l < 0.17 && c < 0.12) return 'Black'; if (l > 0.86 && c < 0.13) return 'White'; if (c < 0.075) return 'Grey';
  if (h < 50 && h >= 15) return l > 0.62 && s < 0.6 ? 'Beige' : l < 0.42 || s < 0.45 ? 'Brown' : h < 36 ? 'Orange' : 'Yellow';
  if (h < 15 || h >= 335) return l > 0.66 ? 'Pink' : 'Red'; if (h < 68) return s < 0.45 && l < 0.5 ? 'Green' : 'Yellow'; if (h < 170) return 'Green'; if (h < 255) return 'Blue'; return h < 300 ? 'Purple' : 'Pink';
}
const tints = i => [...new Set([i.color, ...(i.pattern && i.pattern !== 'plain' ? i.colors || [] : [])].map(tint))];
const shot = (i, k) => `/api/photo/${i.id}/${k}?v=${i.v || 0}`;
const pic = i => (i.photo?.includes('cut') ? shot(i, 'cut') : i.pic) || (i.sample ? `data/p_${i.id}.webp` : '');
// the cloth and print lifted from an item's photo, loaded once when it is first worn
const tex = new Map(), dressed = i => (tex.has(i.id + i.v) ? { ...i, ...tex.get(i.id + i.v), ...(i.drawn && { shotF: null, shotB: null, marks: null }) } : i);
async function cloth(i) {
  if (!i.photo || tex.has(i.id + i.v)) return; const t = {}, get = async k => { const r = await fetch(shot(i, k)); if (!r.ok) throw new Error('photo ' + r.status); return photo.open(await r.blob(), k.startsWith('wear') ? 1400 : 600, true); };
  if (i.pattern === 'photo' && i.photo.includes('cloth')) t.image = await get('cloth'); if (i.photo.includes('print')) t.stamp = await get('print'); if (i.marks && i.photo.includes('wear')) t.shotF = await get('wear'); if (i.marks?.back && i.photo.includes('wearback')) t.shotB = await get('wearback'); tex.set(i.id + i.v, t);
}
async function tap(i) {
  const off = S.on.includes(i.id), out = off ? [] : wearing().filter(w => clash(i, w)); S.on = off ? S.on.filter(x => x !== i.id) : [...S.on.filter(x => !out.some(o => o.id === x)), i.id];
  W.note = off ? `${i.name} off.` : `${i.name} on.` + (out.length ? ` ${out.map(o => o.name).join(' and ')} came off.` : ''); W.busy = off ? '' : i.id; if (!off) W.sizing = i.id; save(); marks(); W.told = W.note; if (out.length) tell(W.note); await refresh(); W.busy = ''; marks();
}
// update the cards in place, so focus and scrolling stay where they are
function marks() { if ($('dock')) dock(); else sizesNow(); document.querySelectorAll('.card>[data-id]').forEach(b => { press(b, S.on.includes(b.dataset.id)); b.setAttribute('aria-busy', W.busy === b.dataset.id); }); const n = $('note'); if (n) n.textContent = W.note; const o = $('off'); if (o) o.disabled = !wearing().length; const c = wearing().length; $('worn').lastChild.textContent = c ? c + ' worn' : ''; $('worn').hidden = !c; }
// size and cut of what is being worn, so different ones can be tried one after another
const chartOf = i => i.chart || (S.gender === 'woman' ? 'women' : 'men');
async function resize(i, ch) {
  const n = { ...find(i.id), ...ch }; n.chart = chartOf(n); if (!n.fit) delete n.fit; if (n.cut === 'regular') delete n.cut; S.items = items().map(x => (x.id === i.id ? n : x)); W.sizing = i.id;
  W.note = `${i.name}: ${n.fit ? 'size ' + n.fit : 'matched to you'}, ${CUTS[n.cut || 'regular'].name.toLowerCase()} fit.`; W.told = W.note; W.busy = i.id; save(); marks(); await refresh(); W.busy = ''; marks();
}
function sizesNow() {
  const box = $('sizes') || $('more')?.firstChild; if (!box) return; const on = wearing().filter(i => sizable(SHAPES[i.shape])), had = document.activeElement?.id; if (!on.length) { box.replaceChildren(); return; }
  const cur = on.find(i => i.id === W.sizing) || on[on.length - 1], cut = cur.cut || 'regular', room = W.busy ? null : fig?.room(cur.id);
  const words = room && Object.entries(room).map(([k, v]) => `${k} ${v >= 0 ? '+' : '−'}${r1(Math.abs(imp() ? v / 2.54 : v))}`).join(', '), short = room && Object.values(room).some(v => v < 0);
  box.replaceChildren(...[el('h2', {}, 'Size and fit'), on.length > 1 && !$('dock') ? el('div', { className: 'chips', role: 'group', 'aria-label': 'Item to size' }, on.map(i => press(el('button', { id: 'z-' + i.id, onclick: () => { W.sizing = i.id; sizesNow(); } }, i.name), i === cur))) : el('p', { style: 'margin:0 0 8px;font-weight:500' }, cur.name),
    el('div', { id: 'sz', className: 'pick', role: 'group', 'aria-label': 'Size' }, ['', ...LETTERS].map(l => press(el('button', { id: 'sz-' + (l || 'me'), onclick: () => resize(cur, { fit: l }) }, l || 'Match me'), (cur.fit || '') === l))),
    el('div', { className: 'pick', role: 'group', 'aria-label': 'Fit' }, Object.entries(CUTS).map(([k, c]) => press(el('button', { id: 'ct-' + k, onclick: () => resize(cur, { cut: k }) }, c.name), cut === k))),
    cur.fit ? el('div', { className: 'pick', role: 'group', 'aria-label': 'Size chart' }, Object.entries(CHARTS).map(([k, c]) => press(el('button', { id: 'ch-' + k, onclick: () => resize(cur, { chart: k }) }, c.name + ' sizes'), chartOf(cur) === k))) : null,
    el('p', { className: 'small', style: 'min-height:42px;margin:4px 0 0' }, W.busy ? 'Putting it on…' : words ? `Garment against your figure, ${imp() ? 'in' : 'cm'}: ${words}.${short ? ' Where it is smaller than the figure, it is drawn stretched.' : ''}${cur.cat === 'bottoms' && room.hips > 15 ? ' It is drawn held up at the waist, as if with a belt.' : ''}` : ''),
    el('p', { className: 'small' }, 'Typical sizes, not a brand’s. This is a picture of the difference, not advice on what fits.')].filter(Boolean));
  if (had && /^(sz|ct|ch|z)-/.test(had)) $(had)?.focus({ preventScroll: true });
}
function list() {
  const q = W.q.trim().toLowerCase(), hit = items().filter(i => (W.cat === 'all' || i.cat === W.cat) && (!W.tint || tints(i).includes(W.tint)) && (!q || [i.name, CATS[i.cat], SHAPES[i.shape].name, PATTERNS[i.pattern || 'plain'], i.brand || '', ...INFO.map(([k]) => i.info?.[k] || ''), i.info?.type || '', ...tints(i)].join(' ').toLowerCase().includes(q)));
  const wear = i => (sizable(SHAPES[i.shape]) ? `${i.fit || 'Your size'} · ${CUTS[i.cut || 'regular'].name}` : i.label || CATS[i.cat]), edit = i => () => { W.edit = { ...i }; W.from = i.id; W.top = document.querySelector('.panel').scrollTop; draw(true); };
  if ($('dock')) { const tile = i => el('div', { className: 'card' }, el('button', { id: 'i-' + i.id, 'data-id': i.id, 'aria-label': i.name + (i.sample ? ', sample item' : ''), onclick: () => tap(i) }, el('span', { className: 'shot' }, el('img', { src: pic(i), alt: '', loading: 'lazy' }), i.sample ? el('small', {}, 'Sample') : null, el('i', { className: 'tick' }, icon(I.tick))), el('b', {}, i.name), el('span', { className: 'sub', 'data-sub': i.id }, wear(i))), el('button', { className: 'dots', id: 'm-' + i.id, 'aria-label': 'Edit ' + i.name, onclick: edit(i) }, icon(I.dots)));
    $('list').replaceChildren(...(hit.length ? [el('div', { className: 'grid' }, hit.map(tile))] : nothing())); W.wear = wear; marks(); return; }
  const card = i => el('div', { className: 'card' }, el('button', { id: 'i-' + i.id, 'data-id': i.id, 'aria-label': i.name + (i.sample ? ', sample item' : ''), onclick: () => tap(i) }, el('img', { src: pic(i), alt: '', loading: 'lazy' }), el('span', {}, i.name)), i.sample ? el('small', {}, 'Sample') : null, el('button', { className: 'dots', id: 'm-' + i.id, 'aria-label': 'Edit ' + i.name, onclick: edit(i) }, 'Edit'));
  $('list').replaceChildren(...(hit.length ? Object.entries(CATS).flatMap(([c, n]) => { const g = hit.filter(i => i.cat === c); return g.length ? [el('h2', {}, n), el('div', { className: 'grid' }, g.map(card))] : []; }) : nothing())); marks();
}
const nothing = () => [el('p', { className: 'soft' }, items().length ? 'Nothing matches. Try another word, or clear the filters.' : 'Your wardrobe is empty.'), items().length ? el('button', { className: 'link', id: 'clear', onclick: () => { Object.assign(W, { q: '', cat: 'all', tint: '', find: false }); draw(); } }, 'Clear filters') : el('button', { className: 'link', id: 'samples', onclick: () => { S.items = null; save(); draw(); } }, 'Bring back the samples')];
/* the wardrobe on a phone: clothes first, with what is worn, its size and the filters in a strip that stays in view */
let hush = 0;
function tell(t, stay) { const n = $('tell'); clearTimeout(hush); if (!n) return; n.textContent = t; n.hidden = !t; if (t && !stay) hush = setTimeout(() => (n.hidden = true), 3200); }
const sized = () => { const on = wearing().filter(i => sizable(SHAPES[i.shape])); return on.find(i => i.id === W.sizing) || on[on.length - 1]; };
function dock() {
  const strip = $('strip'), row = $('fitrow'), on = wearing().sort((a, b) => SHAPES[b.shape].layer - SHAPES[a.shape].layer), cur = sized(), p = document.querySelector('.panel'), had = document.activeElement, id = had?.id, was = strip.scrollLeft, tall = $('dock').offsetHeight;
  strip.replaceChildren(...(on.length ? on.map((i, n) => { const name = sizable(SHAPES[i.shape]) ? press(el('button', { id: 'z-' + i.id, 'aria-label': `Size and fit of ${i.name}`, onclick: () => { W.sizing = i.id; dock(); } }, i.name), i === cur) : el('span', {}, i.name);
    return el('div', { className: 'chip' }, name, el('button', { className: 'x', id: 'x-' + i.id, 'aria-label': 'Take off ' + i.name, onclick: () => { const next = on[n + 1] || on[n - 1]; tap(i); $(next ? 'x-' + next.id : 'search-open')?.focus({ preventScroll: true }); } }, icon(I.x))); }) : [el('p', { className: 'small' }, 'Tap clothes to put them on.')]));
  strip.scrollLeft = was; const chip = cur && $('z-' + cur.id)?.parentNode; if (chip && W.shown !== cur.id) strip.scrollLeft = chip.offsetLeft - strip.offsetLeft - 16; W.shown = cur?.id;
  row.hidden = !cur; if (!cur) more(false);
  if (cur) { // three choices each, always with the one in use; the button at the end opens the rest
    const cut = cur.cut || 'regular', at = LETTERS.indexOf(cur.fit), from3 = at === 0 ? 0 : at > 3 ? 3 : 1, S3 = LETTERS.slice(from3, from3 + 3), C3 = ['slim', 'regular', cut === 'oversized' ? cut : 'relaxed'];
    row.replaceChildren(el('div', { role: 'group', 'aria-label': `Size of ${cur.name}` }, el('span', {}, 'Size'), S3.map(l => press(el('button', { id: 'rs-' + l, onclick: () => resize(cur, { fit: cur.fit === l ? '' : l }) }, l), cur.fit === l))),
      el('div', { role: 'group', 'aria-label': `Fit of ${cur.name}` }, el('span', {}, 'Fit'), C3.map(k => press(el('button', { id: 'rc-' + k, onclick: () => resize(cur, { cut: k }) }, CUTS[k].name), cut === k))),
      el('button', { id: 'more-open', 'aria-label': 'All sizes and fits', 'aria-expanded': !$('more').hidden, onclick: () => more($('more').hidden) }, icon(I.more))); }
  if (!$('more').hidden) sizesNow();
  document.querySelectorAll('[data-sub]').forEach(s => { const i = find(s.dataset.sub); if (i && W.wear) s.textContent = W.wear(i); });
  if (id && had !== $(id)) $(id)?.focus({ preventScroll: true });
  const grew = $('dock').offsetHeight - tall; if (tall && grew && p.scrollTop > 60) p.scrollTop += grew; // the clothes stay under the finger
}
function more(open) { const m = $('more'); if (m.hidden === !open) return; m.hidden = !open; if (open) { sizesNow(); $('more-close').focus({ preventScroll: true }); } $('more-open')?.setAttribute('aria-expanded', open); if (!open && m.contains(document.activeElement)) $('more-open')?.focus({ preventScroll: true }); }
function filters(cats, tintPick) {
  const p = () => document.querySelector('.panel'), up = () => { const over = $('dock').getBoundingClientRect().bottom - $('list').getBoundingClientRect().top; if (over > 0) p().scrollTop -= over; }, box = $('filters') || el('div', { id: 'filters' });
  const swap = (open, focus) => { W.find = open; box.replaceWith(filters(cats, tintPick)); $(focus).focus({ preventScroll: true }); };
  box.replaceChildren(...(W.find ? [el('label', { className: 'seek' }, icon(I.find), el('input', { id: 'search', type: 'search', placeholder: 'Search', 'aria-label': 'Search your wardrobe', enterKeyHint: 'search', value: W.q, oninput: e => { W.q = e.target.value; list(); up(); }, onkeydown: e => { if (e.key === 'Escape') $('search-close').click(); else if (e.key === 'Enter') e.target.blur(); } })), tintPick(up),
    el('button', { className: 'round', id: 'search-close', 'aria-label': 'Close search', onclick: () => { W.q = W.tint = ''; swap(false, 'search-open'); list(); } }, icon(I.x))]
    : [el('button', { className: 'round', id: 'search-open', 'aria-label': 'Search and filter by colour', onclick: () => { W.cat = 'all'; swap(true, 'search'); list(); } }, icon(I.find)),
      el('div', { className: 'chips', role: 'group', 'aria-label': 'Filter by category' }, cats.map(c => press(el('button', { id: 'k-' + c, onclick: e => { W.cat = c; [...e.target.parentNode.children].forEach(b => press(b, b === e.target)); e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); list(); up(); } }, c === 'all' ? 'All' : c === 'dresses' ? 'Dresses' : CATS[c]), W.cat === c)))]));
  return box;
}
function onPhone(cats, tintPick, off, foot) {
  const news = W.note !== W.told && W.note; W.told = W.note; if (news || !canSave) setTimeout(() => (canSave ? tell(news) : tell('Your latest changes are not saved yet. Check your connection.', true))); W.shown = null;
  return [el('div', { id: 'head' }, title('Wardrobe'), el('small', {}, `${items().length} ${items().length === 1 ? 'item' : 'items'}`), el('button', { id: 'off', onclick: off }, 'Take all off'), el('button', { id: 'add', 'aria-label': 'Add clothes from a photo', onclick: () => { W.add = { step: 'pick' }; draw(true); } }, icon(I.add), 'Add item')),
    el('div', { id: 'dock' }, el('div', { id: 'strip', role: 'group', 'aria-label': 'Wearing now' }), el('div', { id: 'fitrow', hidden: true }), filters(cats, tintPick)),
    el('div', { id: 'list' }), el('div', { id: 'foot' }, foot), el('p', { id: 'note', role: 'status' }, W.note), el('p', { id: 'tell', 'aria-hidden': 'true', hidden: true }),
    el('div', { id: 'more', role: 'dialog', 'aria-label': 'All sizes and fits', hidden: true, onkeydown: e => e.key === 'Escape' && more(false) }, el('div', {}), el('button', { className: 'btn', id: 'more-close', onclick: () => more(false) }, 'Done'))];
}
function wardrobe() {
  setTimeout(() => { list(); if (W.top && phone.matches) document.querySelector('.panel').scrollTop = W.top; W.top = 0; }); const have = new Set(items().flatMap(tints)), cats = ['all', ...Object.keys(CATS).filter(c => items().some(i => i.cat === c))];
  const tintPick = then => el('select', { id: 'tint', 'aria-label': 'Filter by colour', onchange: e => { W.tint = e.target.value; list(); then?.(); } }, el('option', { value: '' }, 'Any colour'), TINTS.filter(t => have.has(t)).map(t => el('option', { value: t, selected: W.tint === t }, t)));
  const off = async () => { S.on = []; W.told = W.note = 'Everything is off.'; save(); marks(); await refresh(); };
  const foot = [el('h2', {}, 'Your figure and data'), el('button', { className: 'link', id: 'edit', onclick: () => { go('review'); refresh(); } }, 'Edit my figure'), el('p', { className: 'small', style: 'margin:0' }, 'Your clothes stay in the wardrobe while you change the figure. Deleting removes every measurement, photo, item and choice from your account, and cannot be undone.'), S.like || S.guess ? likeOff() : null, wipe(),
    el('p', { className: 'small', style: 'margin:14px 0 0' }, 'Signed in as ' + A.user.name), A.user.owner ? el('button', { className: 'link', id: 'people', onclick: () => { W.people = {}; draw(true); } }, 'People and invitations') : null, el('button', { className: 'link', id: 'out', onclick: async () => { await push(); await api('POST', 'logout').catch(() => {}); location.reload(); } }, 'Sign out')].filter(Boolean);
  if (phone.matches) return onPhone(cats, tintPick, off, foot);
  return [title('Wardrobe'), el('p', { className: 'soft' }, 'Tap an item to put it on, tap again to take it off. Then try it in other sizes and fits.'), canSave ? null : el('p', { className: 'warn' }, 'Your latest changes are not saved yet. Check your connection.'),
    el('button', { className: 'btn main wide', id: 'add', onclick: () => { W.add = { step: 'pick' }; draw(true); } }, 'Add clothes from a photo'),
    el('div', { id: 'sizes' }), el('div', { className: 'find' }, el('input', { id: 'search', type: 'search', placeholder: 'Search', 'aria-label': 'Search your wardrobe', value: W.q, oninput: e => { W.q = e.target.value; list(); } }), tintPick()),
    el('div', { className: 'chips', role: 'group', 'aria-label': 'Filter by category' }, cats.map(c => press(el('button', { id: 'k-' + c, onclick: e => { W.cat = c; [...e.target.parentNode.children].forEach(b => press(b, b === e.target)); list(); } }, c === 'all' ? 'All' : c === 'dresses' ? 'Dresses' : CATS[c]), W.cat === c))),
    el('div', { id: 'list' }), ...foot,
    el('div', { className: 'go bar' }, el('p', { id: 'note', role: 'status' }, W.note), el('button', { className: 'btn', id: 'off', onclick: off }, 'Take all off'))].filter(Boolean);
}
function itemForm() {
  if (W.tune) return tuning();
  const i = W.edit, id = W.from, isNew = !!W.fresh, guess = k => (i.unsure?.includes(k) ? el('span', { className: 'guess' }, 'A guess. Please check.') : null), quit = () => { W.edit = W.fresh = W.made = W.trying = null; draw(true); $('m-' + id)?.focus(); }, put = (k, v) => { i[k] = v; again2(); }; let t = 0, preview = el('img', { alt: '', src: pic(i), className: 'big' });
  const again2 = () => { if (i.photo) return; clearTimeout(t); t = setTimeout(async () => { if (!fig) return; try { await cloth(i); i.pic = await fig.picture(dressed(i)); preview.src = i.pic; } catch (e) { console.error(e); err.textContent = 'The picture could not be updated. Check your connection and try again.'; } }, 180); };
  const err = el('p', { className: 'warn', role: 'status' }), row = (label, input, g) => el('label', { className: 'row' }, el('span', {}, label, g ? el('br') : '', g), input);
  const two = el('div', {}), more = () => { const p = i.pattern && i.pattern !== 'plain' && i.pattern !== 'photo'; if (p && !i.colors?.length) i.colors = ['#f2efe8']; two.replaceChildren(p ? row('Pattern colour', el('input', { type: 'color', id: 'f-c2', value: i.colors[0], oninput: e => put('colors', [e.target.value, ...(i.colors || []).slice(1)]) })) : ''); }; more();
  const del = el('div', {}), ask1 = () => del.replaceChildren(el('button', { className: 'link red', id: 'f-del', onclick: ask2 }, 'Delete this item')), ask2 = () => { del.replaceChildren(el('div', { style: 'display:flex;gap:10px' }, el('button', { className: 'btn', id: 'f-yes', style: 'background:#b3261e;color:#fff', onclick: async () => { S.items = items().filter(x => x.id !== id); S.on = S.on.filter(x => x !== id); W.note = `${i.name} deleted.`; W.edit = null; save(); draw(true); if (i.photo) { push().then(() => api('DELETE', 'photo/' + id)).catch(() => {}); tex.delete(id + i.v); } await refresh(); } }, 'Delete'), el('button', { className: 'btn', id: 'f-no', onclick: ask1 }, 'Keep it'))); $('f-no').focus(); }; ask1();
  return [title(isNew ? 'Check the details' : 'Edit item'), ...(i.photo || isNew ? photoPart(i) : [preview]),
    row('Name', el('input', { type: 'text', id: 'f-name', maxLength: 60, value: i.name, oninput: e => (i.name = e.target.value) })),
    row('Type', el('select', { id: 'f-shape', onchange: e => { if (i.photo) i.moved = true; i.shape = e.target.value; i.cat = SHAPES[i.shape].cat; delete i.fabric; delete i.hold; if (!SLEEVED.includes(i.shape)) delete i.sleeve; else i.sleeve = sleeveOf(i.shape, i.info?.sleeves); again2(); if (i.photo || isNew) reshape(i); } }, Object.entries(CATS).map(([c, n]) => el('optgroup', { label: n }, Object.entries(SHAPES).filter(([, x]) => x.cat === c).map(([k, x]) => el('option', { value: k, selected: k === i.shape }, x.name))))), i.match && i.match !== 'good' ? el('span', { className: 'guess' }, 'The closest shape there is, not an exact one.') : guess('shape')),
    row(i.marks && !i.drawn ? 'Colour of the sides and back' : 'Colour', el('input', { type: 'color', id: 'f-c1', value: i.color, oninput: e => put('color', e.target.value) })),
    row('Pattern', el('select', { id: 'f-pat', onchange: e => { if (e.target.value === 'photo') { i.size = i.wide; } else i.size = { stripes: 0.3, hoops: 0.32, check: 0.75, gingham: 0.3, dots: 0.35, floral: 0.9 }[e.target.value]; i.pattern = e.target.value; more(); again2(); } }, Object.entries(PATTERNS).filter(([k]) => k !== 'photo' || W.fresh?.cloth || i.photo?.includes('cloth')).map(([k, n]) => el('option', { value: k, selected: k === (i.pattern || 'plain') }, n)))), two,
    SLEEVED.includes(i.shape) ? row('Sleeves', el('select', { id: 'f-slv', onchange: e => { i.sleeve = +e.target.value || 0; again2(); if (W.trying) { W.trying = i; refresh(); } } }, [...(i.sleeve && !(i.sleeve in SLEEVES) ? [[i.sleeve, 'As in the photo']] : []), ...Object.entries(SLEEVES)].map(([k, n]) => el('option', { value: k, selected: +k === (i.sleeve || 0) }, n)))) : null,
    row('Size label', el('input', { type: 'text', id: 'f-size', maxLength: 30, placeholder: 'Optional', value: i.label || '', oninput: e => (i.label = e.target.value) })),
    el('p', { className: 'small' }, 'This is a note of the size on the label. To see other sizes on the figure, put the item on and use Size and fit.'), ...infoPart(i, row, guess), err, isNew ? null : del,
    el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: () => { const t = W.trying; quit(); if (t) refresh(); } }, isNew ? 'Discard' : 'Cancel'), el('button', { className: 'btn main', id: 'next', onclick: async e => { if (isNew) return keep(i, e.target, err); i.name = i.name.trim() || SHAPES[i.shape].name; S.items = items().map(x => (x.id === id ? i : x)); if (S.on.includes(id)) S.on = S.on.filter(x => x === id || !clash(i, find(x))); W.note = `${i.name} saved.`; if (i.photo && i.moved) { delete i.moved; await place3(i); }
      if (W.made) { const b = e.target; b.disabled = true; b.textContent = 'Saving…'; try { await Promise.all(Object.entries(W.made.files).map(([k, f]) => api('PUT', `photo/${id}/${k}`, f))); i.photo = [...new Set([...i.photo, ...Object.keys(W.made.files)])]; } catch (x) { err.textContent = 'The changes were not saved. ' + x.message; b.disabled = false; b.textContent = 'Try again'; return; } }
      S.items = items().map(x => (x.id === id ? i : x)); quit(); save(); await refresh(); } }, isNew ? 'Add to wardrobe' : 'Save'))].filter(Boolean);
}

/* clothes from a photo */
const INFO = [['fabricText', 'Fabric', 'fabric'], ['patternText', 'Pattern or print', 'pattern_details'], ['sleeves', 'Sleeve details', 'sleeves'], ['neckline', 'Neckline', 'neckline'], ['length', 'Length', 'length'], ['closure', 'Fastening', 'closure'], ['care', 'Care', 'care'], ['occasions', 'Good for', 'occasions'], ['seasons', 'Weather', 'seasons']];
const kinds = i => i.photo || Object.keys(W.fresh?.files || {});
function photoPart(i) {
  const F = W.fresh, src = k => (F ? F.urls[k] : W.made?.urls?.[k] || shot(i, k)), has = kinds(i), fig2 = (k, t) => (has.includes(k) ? el('figure', {}, el('img', { src: src(k), alt: t }), t) : null);
  return [F?.said ? el('p', { className: 'warn', role: 'status' }, F.said) : null, el('div', { className: 'shots' }, fig2('cut', 'Background removed'), fig2('front', 'Your photo'), fig2('back', 'Back')),
    ...realPart(i, has),
    i.by ? el('p', { className: 'small' }, `Details read from the photo by ${i.by === 'claude' ? 'Claude' : 'Gemini'}. Correct anything that is wrong.`) : null,
    F || !has.length ? null : dropPhotos(i)].filter(Boolean);
}
// what on the figure is really from the photo, what is an estimate, and ways to correct it
function realPart(i, has) {
  const can = !!kindOf(i.shape), p = t => el('p', { className: 'small' }, t); if (!can) return [p('Shoes and hats are drawn in this item’s colour. Their photo is not placed on the figure yet.')];
  if (!i.marks) return has.includes('front') ? [p('The figure shows a drawing of this item, not the photo itself.'), el('button', { className: 'btn wide', id: 'real', onclick: e => makeReal(i, e.target) }, 'Put the real photo on the figure'), el('p', { className: 'warn', id: 'real-err', role: 'status' })] : [];
  return [p(i.drawn ? 'The figure shows a drawing in the colour and pattern below.' : `The front on the figure is your photo. ${i.marks.back ? 'The back is your back photo.' : 'The back is an estimate, because there is no back photo.'} The sides, and anything hidden by hands, hair or folds, are filled in from the same cloth.${i.marks.front.thin ? ' A sleeve that is folded away in the photo is an estimate too.' : ''}`),
    i.drawn ? null : el('button', { className: 'btn wide', id: 'tune', onclick: e => tune(i, e.target) }, 'Adjust the match'),
    el('label', { className: 'row' }, el('span', {}, 'On the figure'), el('select', { id: 'f-real', onchange: e => { i.drawn = e.target.value === 'drawn'; if (!i.drawn) delete i.drawn; W.trying = i; draw(); refresh(); } }, el('option', { value: 'photo', selected: !i.drawn }, 'The real photo'), el('option', { value: 'drawn', selected: !!i.drawn }, 'A plain drawing')))].filter(Boolean);
}
const holds = i => W.fresh || (W.made ??= { files: {} });
// line the photo up with the shape and put the result in view. R: the photos and where the garment is in them
async function fitAll(i) {
  const H = holds(i), R = H.R, r = i.real, no = bare(i); if (!fig || !kindOf(i.shape) || !R) { delete i.marks; delete i.form; return null; }
  const F = fitted(R.front, R.seen, r.places, i.shape, r.view, r.box, no), g = await fig.garment(i.shape); if (!F) return null;
  const s = shaped(g, i, F, r.view, no), old = tex.get(i.id + i.v) || {}; tex.delete(i.id + i.v); i.v = (i.v || 0) + 1; i.form = s.form; if (s.sleeve) i.sleeve = s.sleeve; else if (!sleeveOf(i.shape, i.info?.sleeves)) delete i.sleeve; i.marks = { front: F.marks }; Object.assign(r.places, F.places);
  let B = null; if (R.back && R.seenB) { B = fitted(R.back, R.seenB, r.backPlaces, i.shape, r.backView, null, no); if (B) { i.marks.back = B.marks; Object.assign(r.backPlaces, B.places); } }
  H.F = F; H.B = B; tex.set(i.id + i.v, { ...old, ...(i.pattern === 'photo' && H.tex && { image: H.tex.image }), ...(H.tex?.stamp && { stamp: H.tex.stamp }), shotF: F.plate, shotB: B?.plate || null }); return F;
}
async function files(i) {
  const H = holds(i), F = H.F; if (!F) return; H.files.wear = await photo.toBlob(F.plate, false, 0.88); if (H.B) H.files.wearback = await photo.toBlob(H.B.plate, false, 0.88);
  const b = photo.boundsOf(F.own); H.files.cut = await photo.toBlob(photo.trim(photo.cutOut(H.R.front, F.own), b), true); H.urls ??= {}; if (H.urls.cut) URL.revokeObjectURL(H.urls.cut); H.urls.cut = URL.createObjectURL(H.files.cut);
}
// the stored photos of an item that is already in the wardrobe
async function reopen(i) {
  const H = holds(i); if (H.R) return; const get = async k => { const r = await fetch(shot(i, k)); if (!r.ok) throw new Error('The photo could not be loaded.'); return photo.open(await r.blob()); };
  const front = await get('front'), back = i.photo.includes('back') ? await get('back') : null; H.R = { front, back }; if (i.real) await outlines(i);
}
async function outlines(i) { const R = holds(i).R, r = i.real; R.seen = await outline(R.front, r.view, R.flat); if (r.view === 'worn' && !R.seen.worn) r.view = 'hanging'; if (R.back) { R.seenB = await outline(R.back, r.backView); if (r.backView === 'worn' && !R.seenB.worn) r.backView = 'hanging'; } }
async function reshape(i) { if (!i.real) return; try { await reopen(i); await fitAll(i); await files(i); } catch (e) { console.error(e); return; } if (W.edit === i) { W.trying = i; draw(); refresh(); } }
const viewOf = a => ({ view: a?.view || 'flat', backView: a?.view || 'flat', places: a?.places || {}, backPlaces: a?.backPlaces || {} });
async function makeReal(i, b) {
  const err = $('real-err'); b.disabled = true; b.textContent = 'Reading the photo again…'; const back = t => { err.textContent = t; b.disabled = false; b.textContent = 'Put the real photo on the figure'; };
  try { await reopen(i); const r = await askAbout(holds(i).R.front, holds(i).R.back), a = r.found; if (W.edit !== i) return; i.real = { ...viewOf(a), box: a?.box || null }; if (a?.sleeves && !i.info?.sleeves) i.info = { ...i.info, sleeves: a.sleeves }; b.textContent = 'Placing it on the figure…'; await outlines(i); await fitAll(i); await files(i); if (W.edit !== i) return; W.trying = i; if (!a) W.tuneNote = (r.said ? r.said + ' ' : '') + 'Place the points yourself.'; draw(true); refresh(); if (!a) tune(i); }
  catch (e) { console.error(e); delete i.real; back(e.message || 'That did not work. Please try again.'); }
}
async function askAbout(front, back) {
  if (!A.left) return { said: 'Today’s limit for reading photos has been reached, so please fill in the details yourself.' }; const s = photo.small(front, 1000), f = new FormData(); f.append('front', await photo.toJpeg(s), 'front.jpg'); f.append('w', s.width); f.append('h', s.height); if (back) { const q = photo.small(back, 800); f.append('back', await photo.toJpeg(q), 'back.jpg'); f.append('w2', q.width); f.append('h2', q.height); }
  try { const r = await api('POST', 'look', f); A.left = r.left; return r; } catch (e) { return { said: e.message }; }
}
/* moving the points by hand */
async function tune(i, b) { if (b) { b.disabled = true; b.textContent = 'Opening the photo…'; } try { await reopen(i); } catch (e) { if (b) { b.disabled = false; b.textContent = e.message + ' Try again'; } return; } if (W.edit !== i) return; W.tune = { side: 'front', was: structuredClone(i.real), sel: null }; draw(true); }
function tuning() {
  const i = W.edit, T = W.tune, R = holds(i).R, r = i.real, back = T.side === 'back', P = back ? r.backPlaces : r.places, src = back ? R.back : R.front, names = pointsFor(i.shape, bare(i)), NAMES = POINTS[kindOf(i.shape)], say2 = el('p', { className: 'small', id: 'tune-note', role: 'status' }, W.tuneNote || 'Tap a point, then drag it or use the arrows.'); W.tuneNote = ''; T.sel = names.includes(T.sel) ? T.sel : names[0]; let t = 0, turn = 0;
  const again = () => { clearTimeout(t); say2.textContent = 'Updating the figure…'; t = setTimeout(async () => { const my = ++turn; try { const keep = i.sleeve; await fitAll(i); if (T.sleeve) i.sleeve = keep; W.trying = i; await refresh(); if (my === turn && W.tune === T) { say2.textContent = 'Figure updated.'; put(); } } catch (e) { console.error(e); say2.textContent = 'That could not be placed. Move the point back a little.'; } }, 350); };
  const box = el('div', { className: 'tune' }), img = el('canvas', { 'aria-hidden': 'true' }), at = names.map(n => P[n]), lo = k => Math.max(0, Math.min(...at.map(p => p[k])) - 0.1), hi = k => Math.min(1, Math.max(...at.map(p => p[k])) + 0.1), Z = (T.zoom ??= {})[T.side] ??= [lo(0), lo(1), hi(0) - lo(0), hi(1) - lo(1)], s = { width: Z[2] * src.width, height: Z[3] * src.height }, k0 = Math.min(1, 900 / Math.max(s.width, s.height)); img.width = s.width * k0; img.height = s.height * k0; img.getContext('2d').drawImage(src, Z[0] * src.width, Z[1] * src.height, s.width, s.height, 0, 0, img.width, img.height); const seat = (b, p) => { b.style.left = (p[0] - Z[0]) / Z[2] * 100 + '%'; b.style.top = (p[1] - Z[1]) / Z[3] * 100 + '%'; }; box.append(img);
  const dots = Object.fromEntries(names.map(n => [n, el('button', { type: 'button', className: 'pt', id: 'pt-' + n, 'aria-label': NAMES[n], onclick: () => pick(n), onkeydown: e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); pick(n); nudge(...d); } } })])); box.append(...Object.values(dots));
  const label = el('b', { id: 'pt-name' }), put = () => { for (const n of names) { const p = (back ? r.backPlaces : r.places)[n]; seat(dots[n], p); press(dots[n], n === T.sel); } label.textContent = NAMES[T.sel]; }, pick = n => { T.sel = n; put(); }, move = (n, x, y) => { P[n] = [Math.min(Z[0] + Z[2], Math.max(Z[0], x)), Math.min(Z[1] + Z[3], Math.max(Z[1], y))]; seat(dots[n], P[n]); }, nudge = (x, y) => { move(T.sel, P[T.sel][0] + x * 0.006 * Z[2], P[T.sel][1] + y * 0.006 * Z[2] * src.width / src.height); again(); };
  for (const n of names) { const b = dots[n]; let on = null; b.addEventListener('pointerdown', e => { e.preventDefault(); b.focus({ preventScroll: true }); pick(n); b.setPointerCapture(e.pointerId); const q = box.getBoundingClientRect(); on = [P[n][0] - (e.clientX - q.left) / q.width * Z[2], P[n][1] - (e.clientY - q.top) / q.height * Z[3]]; }); b.addEventListener('pointermove', e => { if (!on) return; const q = box.getBoundingClientRect(); move(n, (e.clientX - q.left) / q.width * Z[2] + on[0], (e.clientY - q.top) / q.height * Z[3] + on[1]); }); const up = () => { if (on) { on = null; again(); } }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); }
  put(); const arrow = (n, t2, x, y) => el('button', { type: 'button', id: 'mv-' + n, 'aria-label': 'Move ' + n, onclick: () => nudge(x, y) }, t2), leave = () => { W.tune = null; W.trying = i; draw(true); };
  const worn = back ? r.backView : r.view;
  return [title('Adjust the match'), el('p', { className: 'soft' }, 'Each point should sit on that part of the garment. Left and right are as you see them in the picture.'),
    R.back ? el('div', { className: 'seg', role: 'group', 'aria-label': 'Photo' }, [['front', 'Front photo'], ['back', 'Back photo']].map(([k, n]) => press(el('button', { id: 'side-' + k, onclick: () => { T.side = k; draw(); } }, n), T.side === k))) : null, box,
    el('div', { className: 'nudge' }, label, el('div', { className: 'pick', role: 'group', 'aria-label': 'Move the chosen point' }, arrow('left', '←', -1, 0), arrow('up', '↑', 0, -1), arrow('down', '↓', 0, 1), arrow('right', '→', 1, 0), el('button', { type: 'button', id: 'pt-next', onclick: () => { pick(names[(names.indexOf(T.sel) + 1) % names.length]); } }, 'Next point'))), say2,
    el('label', { className: 'row' }, el('span', {}, 'In this photo it is'), el('select', { id: 'view', onchange: async e => { r[back ? 'backView' : 'view'] = e.target.value; say2.textContent = 'Finding the outline again…'; await outlines(i); again(); } }, [['worn', 'Being worn'], ['hanging', 'Hanging up'], ['flat', 'Lying flat']].map(([k, n]) => el('option', { value: k, selected: k === worn }, n)))),
    el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: async e => { clearTimeout(t); e.target.disabled = true; i.real = T.was; await outlines(i); await fitAll(i); leave(); refresh(); } }, 'Undo'), el('button', { className: 'btn main', id: 'next', onclick: async e => { clearTimeout(t); e.target.disabled = true; e.target.textContent = 'One moment…'; await fitAll(i); await files(i); leave(); refresh(); } }, 'Use this'))].filter(Boolean);
}
function dropPhotos(i) {
  const box = el('div', {}), one = () => box.replaceChildren(el('button', { className: 'link', id: 'p-del', onclick: two }, 'Delete the photos, keep the item')), two = () => box.replaceChildren(el('p', { className: 'small' }, 'The item stays, drawn in its main colour.'), el('div', { style: 'display:flex;gap:10px' }, el('button', { className: 'btn', id: 'p-yes', onclick: async e => {
    e.target.disabled = true; try { await api('DELETE', 'photo/' + i.id); } catch (x) { box.replaceChildren(el('p', { className: 'warn', role: 'alert' }, 'The photos were not deleted. ' + x.message)); return; }
    const n = { ...find(i.id) }; tex.delete(n.id + n.v); delete n.photo; delete n.decal; delete n.marks; delete n.real; delete n.drawn; W.trying = W.made = null; if (n.pattern === 'photo') { n.pattern = 'plain'; delete n.size; delete n.tall; } n.v = (n.v || 0) + 1; n.pic = await fig?.picture(n).catch(() => ''); S.items = items().map(x => (x.id === n.id ? n : x)); W.edit = { ...n }; save(); draw(true); refresh(); } }, 'Delete photos'), el('button', { className: 'btn', onclick: one }, 'Keep them'))); one(); return box;
}
function infoPart(i, row, guess) {
  if (!i.info) return []; const I = (i.info = { ...i.info }), txt = v => (Array.isArray(v) ? v.join(', ') : v || '');
  return [el('h2', {}, 'More about it'), i.info.type ? el('p', { className: 'small' }, 'What it is: ' + i.info.type) : null, row('Brand', el('input', { type: 'text', id: 'f-brand', maxLength: 60, placeholder: 'Not visible', value: i.brand || '', oninput: e => (i.brand = e.target.value) }), guess('brand')),
    ...INFO.map(([k, n, key]) => row(n + (k === 'fabricText' && I.fromLabel ? ' (from the label)' : ''), el('input', { type: 'text', id: 'x-' + k, maxLength: 200, placeholder: 'Not known', value: txt(I[k]), oninput: e => { I[k] = e.target.value; if (k === 'fabricText') I.fromLabel = false; } }), guess(key))),
    el('label', { style: 'display:block;margin:0 0 14px' }, el('span', { className: 'small' }, 'Other details'), el('textarea', { id: 'x-details', maxLength: 600, oninput: e => (I.details = e.target.value) }, txt(I.details)))].filter(Boolean);
}
function adding() {
  const D = W.add, stop = () => { W.add = null; draw(true); };
  if (D.step === 'work') return [title('Reading your photo'), D.url ? el('div', { className: 'shots', style: 'grid-template-columns:1fr' }, el('img', { src: D.url, alt: 'Your photo', style: 'max-height:320px' })) : null, el('p', { className: 'wait', id: 'doing', role: 'status' }, D.doing), el('p', { className: 'small' }, 'This usually takes under half a minute.')].filter(Boolean);
  const drop = (k, name, hint) => { const face = el('div', { style: 'pointer-events:none' }), show = () => face.replaceChildren(...(D[k] ? [el('img', { src: D[k].url, alt: name + ' chosen' }), el('div', { className: 'small' }, 'Tap to change')] : [el('b', {}, name), el('div', { className: 'small' }, hint)]));
    const inp = el('input', { type: 'file', accept: 'image/*', id: 'file-' + k, 'aria-label': name, onchange: async () => { const f = inp.files[0]; if (!f) return; err.textContent = ''; try { const c = await photo.open(f); if (D[k]) URL.revokeObjectURL(D[k].url); D[k] = { c, url: URL.createObjectURL(await photo.toJpeg(c)) }; } catch (e) { err.textContent = e.message; delete D[k]; } show(); $('next').disabled = !D.front; } }); show(); return el('div', { className: 'drop' }, face, inp); };
  const err = el('p', { className: 'warn', role: 'status' }, D.error || '');
  return [title('Add clothes from a photo'), el('p', { className: 'soft' }, 'The photo itself goes on the figure. Laid flat, hung up or being worn all work. Take it from straight in front in good light, with the whole item in view and nothing in the way: arms a little out, hair back.'), drop('front', 'Photo of the front', 'Take a photo or choose one'), el('div', { style: 'height:12px' }), drop('back', 'Photo of the back', 'Optional. Without it, the back is an estimate.'), err,
    el('p', { className: 'small' }, 'Claude, made by Anthropic, looks at the photo to find the details. If Claude is not available, Google’s Gemini does. Google may use those photos to improve its products, and people there may see them. Leave out faces and anything private.'),
    el('p', { className: 'small' }, A.left ? `You can have ${A.left} more ${A.left === 1 ? 'photo' : 'photos'} read today.` : 'Today’s limit for reading photos has been reached. You can still add this photo and fill in the details yourself.'),
    el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: stop }, 'Cancel'), el('button', { className: 'btn main', id: 'next', disabled: !D.front, onclick: work }, A.left ? 'Read this photo' : 'Continue'))];
}
const KNOWN = { stripes: 'photo', across_stripes: 'photo', check: 'photo', dots: 'photo', floral: 'photo', animal: 'photo', geometric: 'photo', other_repeating: 'photo' };
async function work() {
  const D = W.add, doing = t => { D.doing = t; const n = $('doing'); if (n) n.textContent = t; }, gone = () => W.add !== D; D.step = 'work'; D.url = D.front.url; D.doing = 'Cutting out the background'; D.error = ''; draw(true); await new Promise(r => setTimeout(r, 60));
  let m = null, said = ''; const front = D.front.c;
  
  const asked = askAbout(front, D.back?.c); try { m = await photo.mask(front); } catch (e) { console.error(e); } if (gone()) return; doing('Finding the colours, pattern and details');
  const r = await asked, a = r.found; if (gone()) return; said = r.said || '';
  if (a?.problem === 'not_clothing') { D.step = 'pick'; D.error = 'That does not look like something to wear. Try another photo.'; draw(true); return; }
  if (a?.problem === 'several_items') said = 'There seems to be more than one item in the photo. These details are for the clearest one. A photo of one item works best.'; if (a?.problem === 'too_unclear') said = 'The photo is hard to make out, so check the details closely or try a clearer one.';
  const edge = (m && photo.bounds(m)) || null; if (!edge) said ||= 'The background could not be removed from this photo.';
  // the model's box drops hangers; it is only trusted where it agrees with the cut-out
  let box = a?.box || edge || [0.05, 0.05, 0.95, 0.95]; if (edge && a?.box) { const w = Math.min(box[2], edge[2]) - Math.max(box[0], edge[0]), h = Math.min(box[3], edge[3]) - Math.max(box[1], edge[1]); box = w > 0.5 * (edge[2] - edge[0]) && h > 0.5 * (edge[3] - edge[1]) ? [Math.max(box[0] - 0.01, edge[0]), Math.max(box[1] - 0.01, edge[1]), Math.min(box[2] + 0.01, edge[2]), Math.min(box[3] + 0.01, edge[3])] : edge; }
  const inside = b => b && b[0] >= box[0] - 0.02 && b[1] >= box[1] - 0.02 && b[2] <= box[2] + 0.02 && b[3] <= box[3] + 0.02, w = box[2] - box[0], h = box[3] - box[1], first = inside(a?.cloth) ? a.cloth : (m && photo.rough(m)) || [box[0] + w * 0.35, box[1] + h * 0.4, box[2] - w * 0.35, box[3] - h * 0.3], patch = m ? photo.solid(m, first) : first;
  const seen = photo.colour(front, patch), pattern = KNOWN[a?.pattern] || 'plain', color = pattern === 'plain' ? seen : a?.colours[0]?.hex || seen, shape = a?.shape || 'tee', cut = edge ? photo.trim(photo.cut(front, m, a ? box : null), box) : photo.trim(front, box), rep = photo.repeat(front, patch), stamp = a?.print && inside(a.print) ? photo.print(front, a.print, seen) : null;
  const i = { id: crypto.randomUUID(), added: Date.now(), v: 1, name: a?.name || SHAPES[shape].name, shape, cat: SHAPES[shape].cat, color, pattern, colors: (a?.colours || []).slice(1).map(c => c.hex), brand: a?.brand || '', label: a?.size || '', match: a?.match, by: a?.by, unsure: (a?.unsure || []).map(k => k), info: Object.fromEntries(['type', 'fabricText', 'fromLabel', 'patternText', 'sleeves', 'neckline', 'length', 'closure', 'care', 'occasions', 'seasons', 'details'].map(k => [k, a?.[k] ?? null])), map: { tall: h * front.height, wide: w * front.width, mid: (box[0] + w / 2) * front.width, top: box[1] * front.height, cloth: [rep.w * front.width, rep.h * front.height], print: stamp ? [(a.print[0] + a.print[2]) / 2 * front.width, (a.print[1] + a.print[3]) / 2 * front.height, (a.print[2] - a.print[0]) * front.width, (a.print[3] - a.print[1]) * front.height] : null } };
  if (a?.weave && !['shoes', 'accessories'].includes(i.cat) && !SHAPES[shape].detail) i.fabric = a.weave; if (a?.cut && a.cut !== 'regular' && !a.unsure.includes('cut')) i.cut = a.cut; await place3(i);
  if (sleeveOf(shape, a?.sleeves)) i.sleeve = sleeveOf(shape, a.sleeves);
  const kept = { front: await photo.toBlob(front, false, 0.8), cut: await photo.toBlob(cut, true), cloth: await photo.toBlob(rep.image, false, 0.88) }; if (D.back) kept.back = await photo.toBlob(D.back.c, false, 0.8); if (stamp) kept.print = await photo.toBlob(stamp, true, 0.9); if (gone()) return;
  W.fresh = { files: kept, urls: {}, said, cloth: true, tex: { image: rep.image, ...(stamp && { stamp }) }, R: { front, back: D.back?.c || null, flat: m } }; tex.set(i.id + i.v, { ...(i.pattern === 'photo' && { image: rep.image }), ...(stamp && { stamp }) });
  if (kindOf(shape)) { doing('Placing it on the figure'); i.real = { ...viewOf(a), box: a?.box || null }; try { await outlines(i); await fitAll(i); await files(i); } catch (e) { console.error(e); delete i.marks; delete i.real; delete i.form; W.fresh.said ||= 'The photo could not be placed on the figure, so a drawing is shown instead.'; } if (gone()) { W.fresh = null; return; }
    const lost = i.real && pointsFor(shape, bare(i)).filter(n => !a?.places?.[n]).length; if (lost > 4) W.fresh.said ||= 'Some parts were hard to find in the photo, so check how it sits on the figure and use Adjust the match if it is off.'; }
  for (const k in kept) if (!W.fresh.urls[k]) W.fresh.urls[k] = URL.createObjectURL(kept[k]); W.add = null; W.edit = i; W.from = i.id; W.trying = i; draw(true); refresh();
}
// how large the cloth's repeat and the print are on the chosen 3D shape
async function place3(i) {
  if (!i.map || !fig) return; const [lo, hi] = await fig.extent(i.shape), k = (hi - lo) / i.map.tall, p = i.map.print; i.wide = i.map.cloth[0] * k; i.tall = i.map.cloth[1] * k; if (i.pattern === 'photo') i.size = i.wide;
  if (p && ['tops', 'dresses', 'outerwear', 'bottoms'].includes(SHAPES[i.shape].cat)) i.decal = [(p[2] > 0.25 * i.map.wide && Math.abs(p[0] - i.map.mid) < 0.15 * i.map.wide ? 0 : p[0] - i.map.mid) * k, hi - (p[1] - i.map.top) * k, p[2] * k, p[3] * k]; else delete i.decal;
}
async function keep(i, b, err) {
  const F = W.fresh; b.disabled = true; b.textContent = 'Saving…'; err.textContent = ''; i.name = i.name.trim() || SHAPES[i.shape].name; if (i.moved) { delete i.moved; await place3(i); }
  const shots = tex.get(i.id + i.v);
  try { const send = Object.entries(F.files).filter(([k]) => k !== 'print' || i.decal); await Promise.all(send.map(([k, f]) => api('PUT', `photo/${i.id}/${k}`, f))); i.photo = send.map(([k]) => k); }
  catch (e) { err.textContent = 'The photo was not saved. ' + e.message; b.disabled = false; b.textContent = 'Try again'; return; }
  tex.set(i.id + i.v, { ...(shots?.shotF && { shotF: shots.shotF, shotB: shots.shotB }), ...(i.pattern === 'photo' && { image: F.tex.image }), ...(F.tex.stamp && { stamp: F.tex.stamp }) }); Object.values(F.urls).forEach(u => URL.revokeObjectURL(u)); W.fresh = W.edit = W.trying = null; S.items = [i, ...items()]; Object.assign(W, { q: '', cat: 'all', tint: '' }); save(); draw(true); await tap(i);
}

/* accounts */
const form = (go, ...kids) => { const f = el('form', { className: 'form', onsubmit: async e => { e.preventDefault(); const b = f.querySelector('.main'), was = b.textContent, w = $('err'); w.textContent = ''; b.disabled = true; b.textContent = 'One moment…'; try { await go(); } catch (x) { w.textContent = x.message; b.disabled = false; b.textContent = was; } } }, ...kids); return f; };
const field = (id, label, p) => { const i = el('input', { id, name: id, required: true, ...p }), secret = p.type === 'password'; if (!secret) return el('label', {}, el('span', {}, label), i);
  const b = el('button', { type: 'button', className: 'eye', 'aria-label': 'Show password', onclick: () => { const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); b.replaceChildren(icon(show ? I.shut : I.eye)); } }, icon(I.eye));
  return el('div', { className: 'secret' }, el('label', {}, el('span', {}, label), i), b); };
const into = async () => { const m = await api('GET', 'me'); if (!m.user) throw new Error('This browser is not keeping you signed in. Allow cookies for this site and try again.'); enter(m); W.note = ''; draw(true); refresh(); };
function signIn() {
  return [title('See clothes on a figure shaped like you'), W.note ? el('p', { className: 'warn', role: 'status' }, W.note) : null, el('p', { className: 'soft' }, 'Sign in to your private wardrobe.'),
    form(async () => { await api('POST', 'login', { name: $('name').value, key: await keyFrom($('name').value, $('password').value) }); await into(); }, field('name', 'Name', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, placeholder: 'Enter your name' }), field('password', 'Password', { type: 'password', placeholder: 'Enter your password', autocomplete: 'current-password' }), el('p', { id: 'err', className: 'warn', role: 'alert' }), el('button', { className: 'btn main wide', id: 'next', type: 'submit' }, 'Sign in')),
    el('p', { className: 'small new' }, 'New here? You need an invitation link from the person who runs this app. They can also send you a link if you forget your password.')].filter(Boolean);
}
function join() {
  const box = el('div', {}, el('p', { className: 'wait', role: 'status' }, 'Checking your invitation')), back2 = el('button', { className: 'link', onclick: () => { W.code = ''; history.replaceState(null, '', '/'); draw(true); } }, 'I already have an account');
  api('GET', 'invite?code=' + encodeURIComponent(W.code)).then(r => {
    if (!r.ok) return box.replaceChildren(el('p', { className: 'warn' }, 'This invitation has been used or has run out. Ask for a new one.'), back2); const tick = t => el('label', { className: 'check' }, el('input', { type: 'checkbox', required: true }), el('span', {}, t));
    const set = async () => { if ($('password').value !== $('again').value) throw new Error('The two passwords are not the same.'); await api('POST', 'join', { code: W.code, name: $('name').value, key: await keyFrom($('name').value, $('password').value), agreed: true }); history.replaceState(null, '', '/'); W.code = ''; await into(); };
    const F = [field('name', r.resets ? 'Your name here' : 'Choose a name to sign in with', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, value: r.resets || '', readOnly: !!r.resets }), field('password', 'Choose a password, at least 10 characters', { type: 'password', autocomplete: 'new-password', minLength: 10 }), field('again', 'Type it once more', { type: 'password', autocomplete: 'new-password' })], end = [el('p', { id: 'err', className: 'warn', role: 'alert' })];
    if (r.resets) return box.replaceChildren(form(set, ...F, ...end, el('button', { className: 'btn main wide', id: 'next', type: 'submit' }, 'Set new password')));
    box.replaceChildren(el('p', {}, 'Answer a few short questions, get a 3D figure with your proportions, then add your own clothes from photos.'), el('h2', {}, 'What is kept, and why'), el('ul', {}, ...['Your measurements and choices, to shape the figure.', 'Photos of your clothes and the details found in them, to build your wardrobe.', 'Only if you add a selfie: the finished face of your figure. The selfie itself never leaves your device.', 'Your name here and a scrambled form of your password, to sign you in.'].map(t => el('li', {}, t))),
      el('p', {}, 'They are stored in the app owner’s Cloudflare account and shown only to you when you are signed in. The person who runs the app controls that storage. You can delete any item, any photo or everything at any time.'),
      el('h2', {}, 'Who looks at your clothes photos'), el('p', {}, 'Each photo you add is sent to Claude, made by Anthropic, to find the details. If Claude is not available it is sent to Google’s Gemini on its free plan. On that plan Google may use the photo to improve its products, and people may review it. So leave out faces, addresses and anything private.'),
      el('p', { className: 'small' }, 'The figure shows how things look. It does not tell you whether a garment will fit.'), form(set, ...F, tick('I am 18 or older.'), tick('I agree to my measurements and clothes photos being kept and used in this way.'), ...end, el('button', { className: 'btn main wide', id: 'next', type: 'submit' }, 'Create my account')), back2);
  }).catch(e => box.replaceChildren(el('p', { className: 'warn' }, e.message)));
  return [title('Your private wardrobe'), box];
}
function people() {
  const box = el('div', {}, el('p', { className: 'wait' }, 'Loading')), made = el('div', { role: 'status' });
  const link = async (d, words) => { try { const r = await api('POST', 'invites', d), u = `${location.origin}/#join=${r.code}`; made.replaceChildren(el('p', { style: 'margin-top:14px' }, words), el('button', { className: 'link copy', id: 'copy', onclick: async e => { try { await navigator.clipboard.writeText(u); made.querySelector('small').textContent = 'Copied.'; } catch {} } }, u), el('small', {}, 'Tap the link to copy it. It works once, for 14 days.')); show(); } catch (e) { made.textContent = e.message; } };
  const show = () => api('GET', 'people').then(r => box.replaceChildren(el('h2', {}, 'People'), el('ul', { className: 'people' }, r.people.map(p => el('li', {}, p.name + (p.owner ? ' (owner)' : ''), el('button', { className: 'link', onclick: () => link({ resets: p.id, label: 'New password' }, `Send this to ${p.name} to set a new password.`) }, 'Password link')))), r.invites.length ? el('h2', {}, 'Invitations not used yet') : '', el('ul', { className: 'people' }, r.invites.map(i => el('li', {}, i.label, el('button', { className: 'link', onclick: () => api('DELETE', 'invites/' + i.id).then(show) }, 'Cancel')))))).catch(e => box.replaceChildren(el('p', { className: 'warn' }, e.message)));
  show(); const who = el('input', { type: 'text', id: 'inv-name', maxLength: 40, placeholder: 'Who is it for?', 'aria-label': 'Who is it for?', className: 'sm' });
  return [title('People and invitations'), el('p', { className: 'soft' }, 'Each person gets their own private wardrobe. You cannot see theirs here, and they cannot see yours.'), el('div', { className: 'find' }, who, el('button', { className: 'btn main', id: 'invite', onclick: () => link({ label: who.value.trim() || 'Invitation' }, 'Send this link to the person you are inviting.') }, 'Make a link')), made, box, el('div', { className: 'go' }, el('button', { className: 'btn', id: 'back', onclick: () => { W.people = null; draw(true); } }, 'Back to the wardrobe'))];
}


function facts() {
  const m = fig?.last?.m; if (!m) return;
  if (S.step === 'extra') { document.querySelectorAll('[data-est]').forEach(i => (i.placeholder = `about ${r1(Math.round(out(i.dataset.est, m[i.dataset.est])))}`)); return; }
  const box = $('facts'); if (!box) return;
  const edit = k => el('button', { className: 'link', id: 'e-' + k, style: 'padding:0;min-height:28px', 'aria-label': 'Edit ' + (ASK[k] || EXTRA[k]).t, onclick: () => { back = 'review'; go(EXTRA[k] ? 'extra' : k); } }, 'Edit');
  const rows = [...Object.keys(ASK), ...Object.keys(EXTRA)].flatMap(k => [el('dt', {}, { height: 'Height', weight: 'Weight', chest: 'Chest or bust' }[k] || (ASK[k] || EXTRA[k]).t), el('dd', {}, S.body[k] ? say(k, S.body[k]) : k === 'height' || k === 'weight' ? say(k, person()[k]) : say(k, m[k])), el('dd', {}, S.body[k] ? '' : el('small', {}, seen(k) ? 'from photo ' : 'estimate '), edit(k))]);
  const note = offNote();
  box.replaceChildren(el('dl', {}, rows), units(() => { draw(); }), note ? el('p', { className: 'warn', style: 'margin-top:12px' }, note) : '');
}

function draw(move) {
  const i = STEPS.indexOf(S.step), p = $('panel');
  p.replaceChildren(...(i > 0 && i < STEPS.length - 1 && !back ? [el('div', { className: 'step', role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': 0, 'aria-valuemax': STEPS.length - 2, 'aria-valuenow': i }, el('i', { style: `width:${i / (STEPS.length - 2) * 100}%` }))] : []), ...PANEL[S.step]());
  const list1 = S.step === 'done' && !W.people && !W.add && !W.edit; document.querySelector('main').dataset.view = !A.user ? 'signin' : list1 ? 'list' : 'other'; room(); $('worn').hidden = !wearing().length;
  $('sample').hidden = !!S.gender; if (fig?.last) { tags(); facts(); }
  if (move) { document.querySelector('.panel').scrollTop = 0; const q = p.querySelector('input[type=text]'); (q && S.step !== 'extra' && S.step !== 'done' && matchMedia('(min-width:761px)').matches ? q : p.querySelector('h1')).focus({ preventScroll: true }); if (S.step === 'look') fig?.look(0.55); else if (S.step === 'you') fig?.look(S.like && !W.like?.redo && !W.like?.trial ? (S.guess ? 0 : 0.8) : 0.8); else if (S.step === 'review' || (S.step === 'done' && !W.edit && !W.seen)) { fig?.look(0); W.seen = S.step === 'done'; } }
}

const act = { left: f => f.turn(-Math.PI / 4), right: f => f.turn(Math.PI / 4), front: f => f.face(0), side: f => f.face(Math.PI / 2), back: f => f.face(Math.PI), in: f => f.zoom(0.2), out: f => f.zoom(-0.2), face: f => { if (phone.matches && close) { f.look(0); f.face(0); } else { f.look(1); f.face(-0.25); } }, spin: f => f.lap(), home: f => f.reset(), reset: f => f.reset() };
// which way the figure faces, shown on the buttons
let close = false, shown = '';
function facing(v) {
  place(v); close = v.zoom > 0.5; const t = ((v.yaw / Math.PI * 180) % 360 + 360) % 360, off = a => Math.abs((t - a + 540) % 360 - 180) < 18, at = off(0) ? 'front' : off(90) || off(270) ? 'side' : off(180) ? 'back' : '', now = [at, close, fig.lapping, Math.round(t) % 360].join(); if (now === shown) return; shown = now;
  for (const k of ['front', 'side', 'back']) press($('v-' + k), k === at); press($('v-face'), close); press($('v-spin'), fig.lapping); $('deg').lastChild.textContent = Math.round(t) % 360 + '°';
}
// the wardrobe can be pulled up over the figure, or tapped up and down
const drawer = up => { document.querySelector('main').classList.toggle('up', up); $('grab').setAttribute('aria-expanded', up); $('grab').setAttribute('aria-label', up ? 'Make the figure larger' : 'Make the wardrobe taller'); room(); }, isUp = () => document.querySelector('main').classList.contains('up');
const room = () => { if (fig) fig.foot = !phone.matches ? 74 : isUp() && document.querySelector('main').dataset.view === 'list' ? 6 : 62; }; let from = null, pulled = false;
$('grab').addEventListener('pointerdown', e => { from = e.clientY; pulled = false; $('grab').setPointerCapture(e.pointerId); }); $('grab').addEventListener('pointermove', e => { if (from !== null && Math.abs(e.clientY - from) > 24) { drawer(e.clientY < from); from = null; pulled = true; } });
$('grab').addEventListener('click', () => { if (!pulled) drawer(!isUp()); pulled = false; from = null; });
$('mine').addEventListener('click', () => { go('review'); refresh(); });
phone.addEventListener('change', () => { room(); if (document.querySelector('main').dataset.view === 'list') draw(); });
for (const k in act) $('v-' + k).addEventListener('click', () => fig && act[k](fig));
$('figure').addEventListener('keydown', e => { const k = { ArrowLeft: 'left', ArrowRight: 'right', '+': 'in', '=': 'in', '-': 'out', 0: 'reset' }[e.key]; if (k && fig) { act[k](fig); e.preventDefault(); } });

async function start() {
  const me = api('GET', 'me').catch(e => ({ error: e.message })), f = createFigure($('figure'), { front: phone.matches ? 0 : -0.35, onProgress: v => ($('bar').value = v) }); f.catch(() => {});
  const m = await me; if (m.user) { enter(m); if (W.code) { history.replaceState(null, '', '/'); W.code = ''; } } else if (m.error) W.note = m.error; draw();
  try { fig = await f; fig.onFrame = facing; room(); await refresh(); }
  catch (e) { console.error(e); $('load').hidden = false; $('load').textContent = /webgl/i.test(e.message) ? 'This browser cannot show 3D. Try a recent version of Chrome, Safari, Edge or Firefox.' : 'The figure did not load. Check your connection and reload the page.'; }
}
start();
