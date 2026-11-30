// Throughput of the matching pipeline on synthetic postings (no network).
// Usage: npm run bench
import { performance } from "perf_hooks";
import { readFileSync } from "fs";
import { join } from "path";
import { analyzeMatch, postingSkills, resumeSkills, scoreSkills } from "../src/lib/match";
import { estimateResumeYears, isStudent, requiredYears } from "../src/lib/predict";
import { htmlToText } from "../src/lib/html";

const snippets = (JSON.parse(readFileSync(join(__dirname, "..", "eval", "skill-labels.json"), "utf8")).cases as { text: string }[]).map((c) => c.text);
const FILLER =
  "You will collaborate with a cross-functional team, own projects end to end, and help shape our engineering culture. " +
  "We offer competitive pay, health benefits, flexible hours and a learning budget. ";

// ~4,000-character postings, similar in size to real ones.
function makePosting(i: number) {
  let text = "";
  for (let k = 0; text.length < 4000; k++) text += snippets[(i * 7 + k * 3) % snippets.length] + " " + FILLER;
  return text;
}
const POSTINGS = 2000;
const postings = Array.from({ length: POSTINGS }, (_, i) => makePosting(i));
const resume =
  "Jane Doe — BSc Computer Science, expected graduation 2028. Software Developer Intern, Acme (May 2025 – Aug 2025): " +
  "REST APIs in Node.js, TypeScript and PostgreSQL; React; Docker; AWS Lambda; GitHub Actions; Jest. Python, pandas, scikit-learn, SQL, Git, Linux.";

function time(label: string, runs: number, fn: () => void) {
  fn(); // warm up
  const samples: number[] = [];
  for (let r = 0; r < runs; r++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)];
  const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))];
  return { label, median, p95 };
}

const skillCache = postings.map(postingSkills);
const have = resumeSkills(resume);
const html = postings.map((p) => `<div><p>${p.replace(/\. /g, ".</p><p>")}</p></div>`);

const results = [
  time(`Parse HTML of ${POSTINGS} postings`, 5, () => html.forEach(htmlToText)),
  time(`Extract skills from ${POSTINGS} postings (cache fill)`, 5, () => postings.forEach(postingSkills)),
  time(`Extract experience requirements from ${POSTINGS} postings`, 5, () => postings.forEach(requiredYears)),
  time("Analyze one resume (skills, years, student)", 50, () => {
    resumeSkills(resume);
    estimateResumeYears(resume);
    isStudent(resume);
  }),
  time(`Score one resume against ${POSTINGS} cached postings`, 50, () => skillCache.forEach((s) => scoreSkills(s, have))),
  time(`Score one resume against ${POSTINGS} postings without the cache`, 3, () => postings.forEach((p) => analyzeMatch(resume, p))),
];

console.log(`Matching benchmark — ${POSTINGS} synthetic ~4 KB postings, Node ${process.version}\n`);
const ms = (x: number) => (x < 1 ? x.toFixed(3) : x.toFixed(1)).padStart(7);
for (const r of results) console.log(`  ${r.label.padEnd(62)} median ${ms(r.median)} ms   p95 ${ms(r.p95)} ms`);
const cached = results[4].median;
const uncached = results[5].median;
console.log(`\n  Precomputing posting skills makes each suggestions request ${(uncached / cached).toFixed(0)}x faster.`);
console.log(`  Cached scoring throughput: ${Math.round((POSTINGS / cached) * 1000).toLocaleString()} postings/second.`);
