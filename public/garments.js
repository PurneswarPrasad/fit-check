// The library of ready-made garment shapes, and what each one needs to sit well. Heights are in the unmorphed
// body's decimetres: ankle -7.6, knee -4, hip 0, waist 2.3, chest 4, shoulder 5.5, head top 8.
const s = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const top = (x, y) => Math.max(s(5.0, 3.6, y), s(1.1, 1.9, Math.abs(x)));       // free below the shoulders
export const shoulder = (x, y) => { x = Math.abs(x); return s(1.0, 1.6, x) * s(3.6, 2.7, x) * s(3.9, 4.7, y); };
const low = (x, y) => s(1.0, -0.4, y);                                         // free below the waistband
const dress = (x, y) => Math.max(s(2.0, 0.4, y), 0.35 * s(4.6, 3.4, y));

// layer: what goes over what. hides: which half of the base layer it replaces. wide: extra room for the arms, dm.
export const SHAPES = {
  tee: { name: 'T-shirt', cat: 'tops', snug: 0.007, layer: 3, levels: 0, gap: 0.0045, ease: 1.03, loose: 0.035, free: top, hides: 'top', n: 1.1, fabric: 'jersey' },
  tee_fitted: { name: 'Fitted T-shirt', cat: 'tops', snug: 0.007, layer: 3, levels: 1, gap: 0.004, ease: 1.0, loose: 0.02, free: top, hides: 'top', fabric: 'jersey' },
  longsleeve: { name: 'Long-sleeve top', cat: 'tops', snug: 0.007, layer: 3, levels: 1, gap: 0.0045, ease: 1.02, loose: 0.03, free: top, hides: 'top', n: 1, fabric: 'jersey', wide: 0.05 },
  shirt: { name: 'Button-up shirt', cat: 'tops', snug: 0.007, layer: 3, levels: 1, gap: 0.005, ease: 1.02, loose: 0.022, free: top, hides: 'top', n: 1.2, fabric: 'weave', wide: 0.08 },
  blouse: { name: 'Fitted shirt', cat: 'tops', snug: 0.007, layer: 3, levels: 1, gap: 0.0045, ease: 1.01, loose: 0.018, free: top, hides: 'top', n: 1, fabric: 'weave', wide: 0.05 },
  jacket: { name: 'Field jacket', cat: 'outerwear', snug: 0.016, layer: 5, levels: 1, gap: 0.007, ease: 1.01, loose: 0.012, steps: 36, free: top, n: 1, detail: 1, fabric: 'twill', wide: 0.25 },
  blazer: { name: 'Blazer', cat: 'outerwear', snug: 0.016, layer: 5, levels: 0, gap: 0.007, ease: 1, loose: 0.006, steps: 24, slit: (x, y, z) => z < 0 && Math.abs(x) < 0.4 && y < 2 && y > -0.7, free: top, fabric: 'wool', wide: 0.25 },
  jeans: { name: 'Jeans', cat: 'bottoms', crotch: true, layer: 2, levels: 1, gap: 0.004, ease: 1.01, loose: 0.02, free: low, hides: 'low', n: 1.2, detail: 1, fabric: 'denim' },
  trousers: { name: 'Trousers', cat: 'bottoms', even: true, crotch: true, layer: 2, levels: 1, gap: 0.005, ease: 1.01, loose: 0.02, free: low, hides: 'low', fabric: 'wool' },
  shorts: { name: 'Shorts', cat: 'bottoms', crotch: true, layer: 2, levels: 1, gap: 0.006, ease: 1, loose: 0.008, free: low, hides: 'low', n: 1, detail: 1, fabric: 'denim' },
  skirt: { name: 'Knee-length skirt', cat: 'bottoms', layer: 2, levels: 2, gap: 0.006, ease: 1.02, loose: 0.05, free: low, fabric: 'wool' },
  skirt_straight: { name: 'Straight skirt', cat: 'bottoms', layer: 2, levels: 1, gap: 0.006, ease: 1, loose: 0.02, free: low, fabric: 'wool' },
  dress_shift: { name: 'T-shirt dress', cat: 'dresses', snug: 0.008, layer: 3, levels: 1, gap: 0.006, ease: 1.02, loose: 0.05, free: dress, hides: 'top', fabric: 'jersey', wide: 0.15 },
  dress_midi: { name: 'Midi dress', cat: 'dresses', hold: 1.06, layer: 3, levels: 0, gap: 0.0065, ease: 1.02, loose: 0.05, free: dress, hides: 'top', fabric: 'satin', wide: 0.1 },
  dress_pleated: { name: 'Strapless pleated dress', cat: 'dresses', hold: 1.02, layer: 3, levels: 0, gap: 0.0065, ease: 1.01, loose: 0.03, free: dress, hides: 'top', fabric: 'weave', wide: 0.2 },
  shoes_leather: { name: 'Leather shoes', cat: 'shoes', layer: 1, levels: 1, loose: 0, n: 0.8, detail: 2, fabric: 'leather' },
  shoes_trainer: { name: 'Trainers', cat: 'shoes', layer: 1, levels: 1, loose: 0, detail: 2, fabric: 'canvas' },
  hat: { name: 'Fedora', cat: 'accessories', layer: 6, levels: 1, loose: 0, grow: 1.08, n: 0.6, detail: 2, fabric: 'wool' },
};
export const CATS = { tops: 'Tops', bottoms: 'Bottoms', dresses: 'Dresses and one-pieces', outerwear: 'Outerwear', shoes: 'Shoes', accessories: 'Accessories' };

// Items that cannot be worn together: one per category, and a dress replaces a top and bottoms.
export function clash(a, b) {
  const p = SHAPES[a.shape].cat, q = SHAPES[b.shape].cat; if (p === q) return true;
  const one = c => c === 'tops' || c === 'bottoms'; return (p === 'dresses' && one(q)) || (q === 'dresses' && one(p));
}

for (const k in SHAPES) SHAPES[k].shoulder = shoulder;

/* Sample items, so the wardrobe can be tried before anything is added. */
const smp = (id, name, shape, color, more = {}) => ({ id: 's-' + id, sample: true, name, shape, cat: SHAPES[shape].cat, color, ...more });
export const SAMPLES = [
  smp('tee', 'Cream T-shirt', 'tee', '#d9d3c5'),
  smp('tee2', 'Berry fitted T-shirt', 'tee_fitted', '#8c2f45'),
  smp('breton', 'Striped long-sleeve top', 'longsleeve', '#efece4', { pattern: 'hoops', colors: ['#27365a'], size: 0.32 }),
  smp('oxford', 'Blue button-up shirt', 'shirt', '#b9cde4'),
  smp('checks', 'Checked shirt', 'shirt', '#7d2b2b', { pattern: 'check', colors: ['#1f2430', '#d9c8a5'], size: 0.75 }),
  smp('blouse', 'White fitted shirt', 'blouse', '#f0ece4'),
  smp('jeans', 'Blue jeans', 'jeans', '#3d5880'),
  smp('jeans2', 'Black jeans', 'jeans', '#26272b'),
  smp('trousers', 'Grey trousers', 'trousers', '#5a5c62'),
  smp('chinos', 'Tan trousers', 'trousers', '#a98d67', { fabric: 'twill' }),
  smp('shorts', 'Denim shorts', 'shorts', '#5d7796'),
  smp('skirt', 'Rust knee-length skirt', 'skirt', '#8d4a32'),
  smp('pencil', 'Charcoal straight skirt', 'skirt_straight', '#35373d'),
  smp('shift', 'Mustard T-shirt dress', 'dress_shift', '#bf9540'),
  smp('floral', 'Floral pleated dress', 'dress_pleated', '#23405a', { pattern: 'floral', colors: ['#e9b7b0', '#e8d9a8'], size: 0.9 }),
  smp('midi', 'Green midi dress', 'dress_midi', '#1f5a4c'),
  smp('field', 'Olive field jacket', 'jacket', '#666b48'),
  smp('blazer', 'Navy blazer', 'blazer', '#2a3146'),
  smp('shoes', 'Brown leather shoes', 'shoes_leather', '#8a5030'),
  smp('shoes2', 'Black leather shoes', 'shoes_leather', '#2a2624'),
  smp('trainers', 'White trainers', 'shoes_trainer', '#e8e5de'),
  smp('hat', 'Brown fedora', 'hat', '#8b775f'),
];

/* Fabric patterns, drawn as repeating tiles. `size` is the width of one repeat in decimetres. */
export const PATTERNS = {
  plain: 'Plain', stripes: 'Stripes', hoops: 'Across stripes', check: 'Check', gingham: 'Gingham', dots: 'Dots', floral: 'Floral', photo: 'From your photo',
};
export function tile(p, colors) {
  const c = document.createElement('canvas'), n = c.width = c.height = 256, x = c.getContext('2d'), [a, b = '#fff', d = b] = colors; x.fillStyle = a; x.fillRect(0, 0, n, n); x.fillStyle = b;
  if (p === 'stripes') { x.fillRect(0, 0, n * 0.5, n); }
  if (p === 'hoops') { x.fillRect(0, 0, n, n * 0.42); }
  if (p === 'gingham') { x.globalAlpha = 0.5; x.fillRect(0, 0, n / 2, n); x.fillRect(0, 0, n, n / 2); }
  if (p === 'check') { x.globalAlpha = 0.62; x.fillRect(0, 0, n * 0.34, n); x.fillRect(0, 0, n, n * 0.34); x.globalAlpha = 0.75; x.fillStyle = d; x.fillRect(n * 0.62, 0, n * 0.05, n); x.fillRect(0, n * 0.62, n, n * 0.05); }
  if (p === 'dots') for (const [u, v] of [[0.25, 0.25], [0.75, 0.75]]) { x.beginPath(); x.arc(u * n, v * n, n * 0.095, 0, 7); x.fill(); }
  if (p === 'floral') {
    let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 20; i++) { const cx = ((i % 4) + 0.5 * (Math.floor(i / 4) % 2) + rnd() * 0.55) / 4 * n, cy = (Math.floor(i / 4) + rnd() * 0.6) / 5 * n, z = n * (0.035 + rnd() * 0.035), t = rnd() * 6; for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { x.save(); x.translate(cx + ox, cy + oy); x.rotate(t); if (i % 3 === 2) { x.fillStyle = d; x.beginPath(); x.ellipse(0, 0, z * 1.5, z * 0.5, 0, 0, 7); x.fill(); } else { x.fillStyle = b; for (let k = 0; k < 5; k++) { x.rotate(Math.PI * 0.4); x.beginPath(); x.ellipse(z * 0.8, 0, z * 0.72, z * 0.5, 0, 0, 7); x.fill(); } x.fillStyle = d; x.beginPath(); x.arc(0, 0, z * 0.36, 0, 7); x.fill(); } x.restore(); } }
  }
  return c;
}

// Shapes with long sleeves that can also be worn shorter, and how far down the arm each length goes
export const SLEEVED = ['shirt', 'blouse', 'longsleeve'], SLEEVES = { '': 'Long', 0.38: 'Short', 0.52: 'To the elbow', 0.74: 'Three-quarter' };
export const sleeveOf = (shape, words) => { const w = String(words || ''); return !SLEEVED.includes(shape) || /long|full/i.test(w) ? 0 : /three|3\/4|¾|bracelet/i.test(w) ? 0.74 : /elbow|half/i.test(w) ? 0.52 : /short|cap/i.test(w) ? 0.38 : 0; };
