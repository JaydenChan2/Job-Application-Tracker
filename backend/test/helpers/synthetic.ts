// Seeded synthetic application data for checking the interview model.

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Feature order used by predict.ts: intercept, match, topGaps, experienceGap,
// overLevel, levelFit, referral, recruiter.
export const FEATURE_NAMES = ["intercept", "match", "topGaps", "experienceGap", "overLevel", "levelFit", "referral", "recruiter"];

/** Ground-truth weights that differ from the model's prior, so learning is visible. */
export const TRUE_WEIGHTS = [-2.0, 1.6, -0.5, -0.2, -1.2, 0.5, 2.0, 0.9];

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function simulate(n: number, seed: number, weights = TRUE_WEIGHTS) {
  const r = rng(seed);
  const bern = (p: number) => (r() < p ? 1 : 0);
  return Array.from({ length: n }, () => {
    const x = [
      1,
      r() * 2 - 1,
      Math.floor(r() * 4),
      bern(0.4) * Math.floor(r() * 6),
      bern(0.2),
      bern(0.3),
      bern(0.1),
      bern(0.15),
    ];
    const p = sigmoid(x.reduce((s, xi, i) => s + xi * weights[i], 0));
    return { x, y: r() < p ? 1 : 0, p };
  });
}

/** Area under the ROC curve (probability a positive outranks a negative). */
export function auc(scores: number[], labels: number[]) {
  const order = scores.map((s, i) => [s, labels[i]] as const).sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  let positives = 0;
  order.forEach(([, y], i) => {
    if (y === 1) {
      rankSum += i + 1;
      positives++;
    }
  });
  const negatives = order.length - positives;
  return (rankSum - (positives * (positives + 1)) / 2) / (positives * negatives);
}

/** Expected calibration error over equal-width probability bins. */
export function calibrationError(probs: number[], labels: number[], bins = 10) {
  let total = 0;
  for (let b = 0; b < bins; b++) {
    const idx = probs.map((p, i) => i).filter((i) => probs[i] >= b / bins && (probs[i] < (b + 1) / bins || b === bins - 1));
    if (!idx.length) continue;
    const meanP = idx.reduce((s, i) => s + probs[i], 0) / idx.length;
    const rate = idx.reduce((s, i) => s + labels[i], 0) / idx.length;
    total += (idx.length / probs.length) * Math.abs(meanP - rate);
  }
  return total;
}
