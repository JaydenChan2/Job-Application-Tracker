// How well the interview model learns, on seeded synthetic data where the true
// weights are known. This validates the fitting code (MAP logistic regression),
// not real-world accuracy, which would need real application outcomes.
// Usage: npm run eval:predictor
import { fitModel } from "../src/lib/predict";
import { auc, calibrationError, FEATURE_NAMES, simulate, TRUE_WEIGHTS } from "../test/helpers/synthetic";

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const test = simulate(20_000, 99);
const labels = test.map((t) => t.y);
const ideal = auc(test.map((t) => t.p), labels);

console.log(`Interview model on synthetic data (held-out set of ${test.length.toLocaleString()} applications)\n`);
console.log("  Training size   AUC     Best possible   Calibration error   Max weight error   Fit time");
for (const n of [0, 50, 200, 1000, 5000]) {
  const start = performance.now();
  const model = fitModel(simulate(n, n + 1));
  const ms = performance.now() - start;
  const probs = test.map(({ x }) => sigmoid(x.reduce((s, xi, i) => s + xi * model.weights[i], 0)));
  const maxErr = Math.max(...model.weights.map((w, i) => Math.abs(w - TRUE_WEIGHTS[i])));
  console.log(
    `  ${String(n).padEnd(14)}  ${auc(probs, labels).toFixed(3)}   ${ideal.toFixed(3)}           ${(calibrationError(probs, labels) * 100).toFixed(1).padStart(4)}%               ${maxErr.toFixed(2)}               ${ms.toFixed(1)} ms`
  );
}
console.log(`\n  Features: ${FEATURE_NAMES.slice(1).join(", ")}`);
console.log("  Training size 0 = prior only (typical hiring-funnel rates).");
