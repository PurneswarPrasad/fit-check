// How big the parts nobody measures usually are: neck, arms, wrists, thighs and calves.
// Worked out from 6,068 people in the US Army's ANSUR II body survey (public release) by tools/body/survey.mjs,
// from height, weight, chest and hips. The waist is left out: the survey's is taken at the navel, ours at the narrowest part.
// Each row: a start, then cm per cm of height, per kg, per cm of chest and of hips, then how far people of the same sizes differ (one standard deviation).
// `plain` uses height and weight only, and keeps unusual combinations of sizes from giving impossible limbs.
/* survey:start */
const SURVEY = {
  woman: {
    neck: { full: [35.2, -0.05124, 0.1888, 0.0443, -0.1063], sd: 1.15, plain: [30.58, -0.04685, 0.148] },
    arm: { full: [43.47, -0.1636, 0.3564, -0.03394, -0.07049], sd: 1.38, plain: [34.14, -0.1399, 0.2833] },
    forearm: { full: [33.56, -0.06256, 0.2413, -0.04553, -0.08815], sd: 1.01, plain: [21.59, -0.03185, 0.1477] },
    wrist: { full: [13.55, 0.01464, 0.08509, -0.01486, -0.04713], sd: 0.51, plain: [8.086, 0.02795, 0.04194] },
    thigh: { full: [37.12, -0.169, 0.3295, -0.1626, 0.4414], sd: 1.63, plain: [58.4, -0.1942, 0.5142] },
    knee: { full: [54.18, -0.1587, 0.4318, -0.2256, 0.03747], sd: 1.63, plain: [35.02, -0.09112, 0.2936] },
    calf: { full: [52.67, -0.1186, 0.389, -0.1717, -0.05989], sd: 1.54, plain: [30.59, -0.05141, 0.223] },
    ankle: { full: [24.98, -0.01798, 0.1616, -0.07388, -0.04336], sd: 1.14, plain: [13.99, 0.01407, 0.07815] },
  },
  man: {
    neck: { full: [47.23, -0.09132, 0.2083, 0.04451, -0.1369], sd: 1.42, plain: [40.78, -0.08508, 0.1629] },
    arm: { full: [50.68, -0.1454, 0.3083, -0.009808, -0.1439], sd: 1.84, plain: [38.03, -0.1223, 0.2253] },
    forearm: { full: [39.99, -0.06069, 0.227, -0.03312, -0.1395], sd: 1.24, plain: [25.27, -0.0315, 0.1317] },
    wrist: { full: [15.48, 0.01294, 0.07643, -0.02133, -0.04357], sd: 0.59, plain: [9.75, 0.02525, 0.03984] },
    thigh: { full: [40.08, -0.1694, 0.2735, -0.1746, 0.4637], sd: 1.71, plain: [59.47, -0.1836, 0.4125] },
    knee: { full: [43.3, -0.09829, 0.2603, -0.154, 0.08757], sd: 1.36, plain: [34.42, -0.06576, 0.2112] },
    calf: { full: [52.95, -0.1156, 0.2979, -0.1454, -0.03448], sd: 1.54, plain: [35.1, -0.06845, 0.1888] },
    ankle: { full: [25.45, -0.019, 0.1348, -0.08384, -0.01795], sd: 0.97, plain: [15.31, 0.007911, 0.07291] },
  },
};
/* survey:end */
export const PARTS = Object.keys(SURVEY.woman);

// The survey's arm is flexed and its people are fitter than most. Relaxed arms in the CDC's 2021-2023 survey of all US adults are smaller by about this much, cm.
const RELAXED = { man: 2.3, woman: 0.9 };
// What the four builds change, in standard deviations from people of the same sizes, at the most muscular. Half as much the other way for the softest.
const MUSCLE = { neck: 1, arm: 1.7, forearm: 1.5, wrist: 0.2, thigh: 0.8, knee: 0.2, calf: 0.9, ankle: 0 };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// p: {female, muscle, height, weight, chest, hips} in cm and kg. Returns girths in cm.
export function usualParts(p) {
  // the survey has adults of about 140 to 205 cm; anyone else gets the parts of someone that tall with the same proportions
  const near = clamp(p.height, 140, 205) / p.height;
  if (near !== 1) { const q = usualParts({ ...p, height: p.height * near, weight: p.weight * near ** 3, chest: p.chest * near, hips: p.hips * near }); for (const k in q) q[k] /= near; return q; }
  const out = {}, m = clamp((p.muscle - 0.5) / 0.42, -1, 1);
  for (const k of PARTS) {
    out[k] = 0;
    for (const [sex, part] of [['woman', p.female], ['man', 1 - p.female]]) {
      if (!part) continue;
      const { full, sd, plain } = SURVEY[sex][k], rough = plain[0] + plain[1] * p.height + plain[2] * p.weight;
      const usual = clamp(full[0] + full[1] * p.height + full[2] * p.weight + full[3] * p.chest + full[4] * p.hips, rough - 3 * sd, rough + 3 * sd);
      const top = k === 'thigh' ? p.hips * 0.66 : 999; // no thigh is nearly as big around as the hips above it
      out[k] += part * (Math.min(top, Math.max(usual, rough * 0.75)) + m * MUSCLE[k] * sd - (k === 'arm' ? RELAXED[sex] : 0));
    }
  }
  return out;
}
