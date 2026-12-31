// Checks that figures come out at the sizes asked for, from thin to heavy.
//   node test/body.mjs                 the quick check, part of npm test
//   node test/body.mjs path/to/folder  also compares figures with real people. The folder holds the two ANSUR II files: see tools/body/survey.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { readPack, openBody, fit, partSizes } from '../public/body.js';
import { usualParts, PARTS } from '../public/build.js';
import { usualGirths } from '../public/stature.js';
import { people, COLUMN } from '../tools/body/survey.mjs';

const B = openBody(await readPack(new Response(fs.readFileSync(new URL('../public/data/body.json', import.meta.url))))), face = [0.34, 0.33, 0.33];
const make = p => { const f = fit(B, { muscle: 0.5, face, ...p }); return { ...f.m, ...partSizes(B, f.rest, f.m) }; };

const near = (name, got, want, by) => assert.ok(Math.abs(got - want) <= by, `${name}: ${got.toFixed(1)} instead of ${want.toFixed(1)}`);
const bodies = [1, 0].flatMap(female => [17, 20, 25, 30, 35, 40, 45].map(bmi => { const height = female ? 163 : 176, weight = bmi * (height / 100) ** 2; return { name: `${female ? 'woman' : 'man'} BMI ${bmi}`, female, height, weight, ...usualGirths({ height, weight, female }) }; }));
bodies.push({ name: 'pear', female: 1, height: 163, weight: 70, chest: 90, waist: 74, hips: 112 }, { name: 'apple', female: 1, height: 163, weight: 78, chest: 108, waist: 100, hips: 102 }, { name: 'belly', female: 0, height: 176, weight: 92, chest: 106, waist: 112, hips: 102 }, { name: 'athlete', female: 0, height: 180, weight: 92, chest: 114, waist: 84, hips: 102, muscle: 0.92 });
for (const { name, ...p } of bodies) {
  const m = make(p), parts = usualParts({ muscle: 0.5, ...p });
  for (const k of ['chest', 'waist', 'hips']) near(`${name}, ${k}`, m[k], p[k], 1.5);
  near(`${name}, weight`, m.weight, p.weight, p.weight * 0.09);
  for (const k of PARTS) near(`${name}, ${k}`, m[k], parts[k], 1.6);
}
// each build is more muscular than the one before
for (const female of [1, 0]) { const base = female ? { height: 165, weight: 65, chest: 94, waist: 75, hips: 101 } : { height: 176, weight: 82, chest: 102, waist: 90, hips: 101 }, l = [0.28, 0.5, 0.7, 0.92].map(muscle => make({ female, ...base, muscle })); for (let i = 1; i < 4; i++) for (const k of ['arm', 'forearm', 'neck']) assert.ok(l[i][k] > l[i - 1][k], `${k} should grow with the build`); }
console.log(`Body shapes: ${bodies.length} figures come out at their sizes.`);

if (process.argv[2]) for (const sex of ['woman', 'man']) {
  const all = people(process.argv[2], sex), some = all.filter((_, i) => i % Math.floor(all.length / 100) === 0).slice(0, 100), got = some.map(p => make({ female: sex === 'woman' ? 1 : 0, height: p.stature, weight: p.weightkg, chest: p.chestcircumference, waist: p.waistcircumference, hips: p.buttockcircumference }));
  console.log(`\n${sex}, ${some.length} people. Average miss, cm or kg (the survey's arm is flexed, the figure's is not)`);
  for (const [k, c] of Object.entries({ chest: 'chestcircumference', waist: 'waistcircumference', hips: 'buttockcircumference', weight: 'weightkg', ...COLUMN })) console.log(`  ${k.padEnd(8)}${(got.reduce((s, g, i) => s + Math.abs(g[k] - some[i][c]), 0) / some.length).toFixed(1)}`);
}
