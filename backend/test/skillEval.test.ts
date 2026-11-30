import { readFileSync } from "fs";
import { join } from "path";
import { expect, it } from "vitest";
import { postingSkills } from "../src/lib/match";

// Regression guard for extraction quality on the hand-labeled set
// (full report: npm run eval:skills).
it("keeps skill-extraction precision and recall above 95%", () => {
  const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "eval", "skill-labels.json"), "utf8"));
  let tp = 0;
  let predictedTotal = 0;
  let goldTotal = 0;
  for (const c of cases as { text: string; skills: string[] }[]) {
    const predicted = [...postingSkills(c.text).keys()];
    tp += predicted.filter((s) => c.skills.includes(s)).length;
    predictedTotal += predicted.length;
    goldTotal += c.skills.length;
  }
  expect(tp / predictedTotal).toBeGreaterThan(0.95);
  expect(tp / goldTotal).toBeGreaterThan(0.95);
});
