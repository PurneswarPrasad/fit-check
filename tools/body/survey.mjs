// Works out the table in public/build.js from the ANSUR II survey, and writes it there.
// Put ANSUR_II_FEMALE_Public.csv and ANSUR_II_MALE_Public.csv, from https://www.openlab.psu.edu/ansur2/, in one folder, then run:
//   node tools/body/survey.mjs path/to/folder
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const COLUMN = { neck: 'neckcircumference', arm: 'bicepscircumferenceflexed', forearm: 'forearmcircumferenceflexed', wrist: 'wristcircumference', thigh: 'thighcircumference', knee: 'lowerthighcircumference', calf: 'calfcircumference', ankle: 'anklecircumference' };
export function people(folder, sex) {
  const file = path.join(folder, `ANSUR_II_${sex === 'woman' ? 'FEMALE' : 'MALE'}_Public.csv`), [head, ...rows] = fs.readFileSync(file, 'latin1').trim().split(/\r?\n/).map(l => l.split(','));
  return rows.map(r => Object.fromEntries(head.map((k, i) => [k, +r[i] / 10]))); // mm to cm, and weight from tenths of a kg
}
// ordinary least squares: the best weights for y from the columns x gives
export function regress(list, x, y) {
  const n = x(list[0]).length, A = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (const p of list) { const v = x(p), t = y(p); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += v[i] * v[j]; A[i][n] += v[i] * t; } }
  for (let i = 0; i < n; i++) {
    let q = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[q][i])) q = r;
    [A[i], A[q]] = [A[q], A[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; }
  }
  return A.map((r, i) => r[n] / r[i]);
}
export function table(folder, keep = () => true) {
  const out = {};
  for (const sex of ['woman', 'man']) {
    const list = people(folder, sex).filter((_, i) => keep(i)), full = p => [1, p.stature, p.weightkg, p.chestcircumference, p.buttockcircumference], plain = p => [1, p.stature, p.weightkg];
    out[sex] = {};
    for (const [k, col] of Object.entries(COLUMN)) {
      const f = regress(list, full, p => p[col]), g = regress(list, plain, p => p[col]), miss = list.map(p => full(p).reduce((s, v, i) => s + v * f[i], 0) - p[col]), r = v => +v.toPrecision(4);
      out[sex][k] = { full: f.map(r), sd: +Math.sqrt(miss.reduce((s, v) => s + v * v, 0) / miss.length).toFixed(2), plain: g.map(r) };
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('Give the folder that holds the two survey files.'); process.exit(1); }
  const T = table(process.argv[2]), file = fileURLToPath(new URL('../../public/build.js', import.meta.url)), text = fs.readFileSync(file, 'utf8');
  const rows = Object.entries(T).map(([s, t]) => `  ${s}: {\n${Object.entries(t).map(([k, v]) => `    ${k}: { full: [${v.full.join(', ')}], sd: ${v.sd}, plain: [${v.plain.join(', ')}] },`).join('\n')}\n  },`).join('\n');
  fs.writeFileSync(file, text.replace(/\/\* survey:start \*\/[\s\S]*?\/\* survey:end \*\//, () => `/* survey:start */\nconst SURVEY = {\n${rows}\n};\n/* survey:end */`));
  console.log('Wrote', path.relative(process.cwd(), file));
}
