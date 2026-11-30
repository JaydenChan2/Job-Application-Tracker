// Precision / recall of skill extraction against hand-labeled postings.
// Usage: npm run eval:skills
import { readFileSync } from "fs";
import { join } from "path";
import { postingSkills } from "../src/lib/match";

interface Case {
  text: string;
  skills: string[];
}

const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "eval", "skill-labels.json"), "utf8")) as { cases: Case[] };

let tp = 0;
let fp = 0;
let fn = 0;
let exact = 0;
const errors: string[] = [];

for (const c of cases) {
  const predicted = new Set(postingSkills(c.text).keys());
  const gold = new Set(c.skills);
  const falsePos = [...predicted].filter((s) => !gold.has(s));
  const falseNeg = [...gold].filter((s) => !predicted.has(s));
  tp += predicted.size - falsePos.length;
  fp += falsePos.length;
  fn += falseNeg.length;
  if (!falsePos.length && !falseNeg.length) exact++;
  else errors.push(`  "${c.text.slice(0, 70)}…"\n    extra: ${falsePos.join(", ") || "-"}   missed: ${falseNeg.join(", ") || "-"}`);
}

const precision = tp / (tp + fp);
const recall = tp / (tp + fn);
const f1 = (2 * precision * recall) / (precision + recall);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

console.log(`Skill extraction on ${cases.length} hand-labeled postings (${tp + fn} labeled skills)\n`);
console.log(`  Precision      ${pct(precision)}  (${tp} of ${tp + fp} extracted skills were correct)`);
console.log(`  Recall         ${pct(recall)}  (${tp} of ${tp + fn} labeled skills were found)`);
console.log(`  F1             ${pct(f1)}`);
console.log(`  Exact match    ${pct(exact / cases.length)}  (${exact} of ${cases.length} postings)\n`);
if (errors.length) console.log(`Errors:\n${errors.join("\n")}`);
