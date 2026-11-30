// Interview-chance predictor.
//
// A small logistic model over signals we can read from the resume, the job
// description and the application itself:
//
//   - keyword match between resume and posting
//   - whether the posting's most-emphasised skills are missing
//   - years of experience the posting asks for vs. what the resume shows
//   - seniority of the role vs. the candidate (student / early career)
//   - referral or recruiter contact
//
// The starting weights encode common hiring-funnel rules of thumb (cold online
// applications reach an interview well under 10% of the time; referrals and
// strong matches multiply that several times). They're used as a *prior*:
// once the user has outcomes of their own, the weights are refit to their
// history (MAP logistic regression), so the model gradually learns what
// actually works for them. The posterior covariance gives an honest range.
//
// For applications still sitting at "Applied", the estimate is then updated
// for silence: most interview invites arrive within a few weeks, so each week
// without a reply lowers the odds.

import { analyzeMatch, MatchAnalysis } from "./match";

// ---------- Feature extraction ----------

export type RoleLevel = "intern" | "entry" | "mid" | "senior";

interface TextFeatures {
  match: MatchAnalysis | null;
  requiredYears: number | null;
  resumeYears: number | null;
  student: boolean;
  roleLevel: RoleLevel;
}

export interface PredictInput {
  id: string;
  role: string;
  status: string;
  appliedAt: Date;
  updatedAt: Date;
  jobDescription: string | null;
  resumeId: string | null;
  resumeText: string | null;
  contactRelationships: string[];
  statusHistory: string[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = `(?:${MONTHS.join("|")})[a-z]*\\.?`;
const DATE = `(?:(${MONTH})\\s+|(\\d{1,2})\\/)?((?:19|20)\\d{2})`;
const END = `(?:${DATE}|(present|current|now|today|ongoing))`;
const RANGE = new RegExp(`${DATE}\\s*(?:-|–|—|to|until)\\s*${END}`, "gi");
const EDUCATION = /\b(universit|college|bachelor|b\.?\s?sc|b\.?\s?eng|b\.?a\.|master|m\.?sc|ph\.?d|degree|diploma|high school|secondary school|gpa|coursework|major|minor in)/i;

// Job titles: a title between a degree and a date range means the range is the job's.
const JOB_TITLE = /\b(engineer|developer|programmer|analyst|intern|internship|co-?op|manager|specialist|consultant|assistant|associate|designer|scientist|technician|researcher|lead|officer|coordinator|administrator|representative)\b/gi;

function lastIndex(pattern: RegExp, text: string) {
  const re = new RegExp(pattern.source, "gi");
  let last = -1;
  for (const m of text.matchAll(re)) last = m.index!;
  return last;
}

/** Does the date range at [start, end) belong to an education entry rather than a job? */
function isEducationRange(text: string, start: number, end: number) {
  const before = text.slice(Math.max(0, start - 120), start);
  const edu = lastIndex(EDUCATION, before);
  const job = lastIndex(JOB_TITLE, before);
  if (edu >= 0 || job >= 0) return edu > job;
  // Nothing before it: the dates may come first ("2023 – Present  BSc …").
  return EDUCATION.test(text.slice(end, end + 60));
}

function monthIndex(name: string | undefined, num: string | undefined, fallback: number) {
  if (name) return MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  if (num) return Math.min(11, Math.max(0, Number(num) - 1));
  return fallback;
}

/** Rough total years of non-education experience from date ranges in the resume. */
export function estimateResumeYears(resume: string, now = new Date()): number | null {
  const text = resume.replace(/\s+/g, " ");
  const nowMonths = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const spans: [number, number][] = [];
  for (const m of text.matchAll(RANGE)) {
    if (isEducationRange(text, m.index!, m.index! + m[0].length)) continue;
    const start = Number(m[3]) * 12 + monthIndex(m[1], m[2], 0);
    const end = m[7] ? nowMonths : Number(m[6]) * 12 + monthIndex(m[4], m[5], 11);
    if (end < start || end > nowMonths + 1 || end - start > 40 * 12) continue;
    spans.push([start, Math.min(end, nowMonths) + 1]);
  }
  if (!spans.length) return null;
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curStart, curEnd] = spans[0];
  for (const [s, e] of spans.slice(1)) {
    if (s <= curEnd) curEnd = Math.max(curEnd, e);
    else {
      total += curEnd - curStart;
      [curStart, curEnd] = [s, e];
    }
  }
  total += curEnd - curStart;
  return Math.round((total / 12) * 10) / 10;
}

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const YEARS_REQUIRED = new RegExp(
  `\\b(\\d{1,2}|${Object.keys(WORD_NUMBERS).join("|")})\\s*\\+?\\s*(?:(?:-|–|to)\\s*\\d{1,2}\\s*)?\\+?\\s*(?:years?|yrs?)\\b(?:[^.;\\n]{0,40}?)\\b(?:experience|exp\\b|working|professional|industry|in\\s)`,
  "gi"
);

/** Lowest "N+ years of experience" requirement in the posting (the basic qualification). */
export function requiredYears(jd: string): number | null {
  let min: number | null = null;
  for (const m of jd.matchAll(YEARS_REQUIRED)) {
    const n = WORD_NUMBERS[m[1].toLowerCase()] ?? Number(m[1]);
    if (n > 0 && n <= 15) min = min === null ? n : Math.min(min, n);
  }
  return min;
}

/** Is the candidate still studying (or graduating this year / next)? */
export function isStudent(resume: string, now = new Date()): boolean {
  const year = now.getUTCFullYear();
  const t = resume.replace(/\s+/g, " ");
  const expected = /\b(?:expected|anticipated|candidate for|class of|graduating|graduation)\b[^.]{0,40}?((?:19|20)\d{2})/gi;
  for (const m of t.matchAll(expected)) if (Number(m[1]) >= year) return true;
  // "2023 – Present" next to a degree.
  for (const m of t.matchAll(RANGE)) {
    if (!m[7]) continue;
    if (isEducationRange(t, m.index!, m.index! + m[0].length)) return true;
  }
  return false;
}

export function roleLevel(role: string): RoleLevel {
  if (/\b(intern|internship|co-?op|placement|student|summer analyst)\b/i.test(role)) return "intern";
  if (/\b(senior|sr\.?|staff|principal|lead|head of|director|vp|architect|distinguished)\b/i.test(role)) return "senior";
  if (/\b(new grad|graduate|junior|jr\.?|entry[- ]level|associate|apprentice)\b|\b(?:I|1)\s*$/i.test(role)) return "entry";
  return "mid";
}

// Resume and posting texts don't change often but are scanned for every list
// request, so cache the (relatively expensive) text analysis.
const cache = new Map<string, TextFeatures>();
const CACHE_LIMIT = 2000;

function textFeatures(a: PredictInput): TextFeatures {
  const key = `${a.id}|${a.resumeId}|${a.updatedAt.getTime()}|${a.role}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const jd = a.jobDescription ?? "";
  const resume = a.resumeText ?? "";
  const features: TextFeatures = {
    match: jd && resume ? analyzeMatch(resume, jd) : null,
    requiredYears: jd ? requiredYears(jd) : null,
    resumeYears: resume ? estimateResumeYears(resume) : null,
    student: resume ? isStudent(resume) : false,
    roleLevel: roleLevel(a.role),
  };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, features);
  return features;
}

// ---------- Model ----------

const FEATURES = [
  { key: "intercept", mean: logit(0.08), sd: 0.75 },
  { key: "match", mean: 1.1, sd: 0.45 }, // (score - 50) / 50
  { key: "topGaps", mean: -0.3, sd: 0.25 }, // # of the 3 most-mentioned skills missing
  { key: "experienceGap", mean: -0.35, sd: 0.2 }, // years short of the requirement (0-5)
  { key: "overLevel", mean: -0.9, sd: 0.45 }, // senior role, student / early-career candidate
  { key: "levelFit", mean: 0.25, sd: 0.3 }, // intern/new-grad role that fits the candidate
  { key: "referral", mean: 1.4, sd: 0.5 },
  { key: "recruiter", mean: 0.6, sd: 0.4 },
] as const;
type FeatureKey = (typeof FEATURES)[number]["key"];
const K = FEATURES.length;

function logit(p: number) {
  return Math.log(p / (1 - p));
}
function sigmoid(z: number) {
  return 1 / (1 + Math.exp(-z));
}

interface Vector {
  x: number[];
  text: TextFeatures;
}

function vectorize(a: PredictInput, overrides: Partial<Record<FeatureKey, number>> = {}): Vector {
  const t = textFeatures(a);
  const score = t.match?.score ?? null;
  const top = t.match ? [...t.match.weights.keys()].slice(0, 3) : [];
  const missing = new Set(t.match?.missing ?? []);
  const early = t.student || (t.resumeYears !== null && t.resumeYears < 3);
  const values: Record<FeatureKey, number> = {
    intercept: 1,
    match: score === null ? 0 : (score - 50) / 50,
    topGaps: score === null ? 0 : top.filter((s) => missing.has(s)).length,
    experienceGap:
      t.requiredYears !== null && (t.resumeYears !== null || t.student)
        ? Math.min(5, Math.max(0, t.requiredYears - (t.resumeYears ?? 0)))
        : 0,
    overLevel: t.roleLevel === "senior" && early ? 1 : 0,
    levelFit:
      (t.roleLevel === "intern" && t.student) || (t.roleLevel === "entry" && early) ? 1 : 0,
    referral: a.contactRelationships.includes("referral") ? 1 : 0,
    recruiter: a.contactRelationships.some((r) => r === "recruiter" || r === "hiring_manager") ? 1 : 0,
    ...overrides,
  };
  return { x: FEATURES.map((f) => values[f.key]), text: t };
}

const INTERVIEWED = ["phone_screen", "interview", "offer"];
const NO_RESPONSE_AFTER_DAYS = 21;
const DAY_MS = 86_400_000;

function reachedInterview(a: PredictInput) {
  return INTERVIEWED.includes(a.status) || a.statusHistory.some((s) => INTERVIEWED.includes(s));
}

/** Do we know how this application turned out? */
function outcome(a: PredictInput, now: Date): 0 | 1 | null {
  if (reachedInterview(a)) return 1;
  if (a.status === "withdrawn") return null;
  if (a.status === "rejected") return 0;
  if (a.status === "applied" && (now.getTime() - a.appliedAt.getTime()) / DAY_MS >= NO_RESPONSE_AFTER_DAYS) return 0;
  return null; // still pending (applied recently, or at OA)
}

/** Solve A x = b (small dense system, Gaussian elimination with partial pivoting). */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function invert(A: number[][]): number[][] {
  const cols = A.map((_, j) => solve(A, A.map((__, i) => (i === j ? 1 : 0))));
  return A.map((_, i) => cols.map((col) => col[i]));
}

export interface Model {
  weights: number[];
  covariance: number[][];
  sample: number;
  interviewed: number;
}

/** MAP logistic regression: prior weights updated by the user's own outcomes. */
export function fitModel(rows: { x: number[]; y: number }[]): Model {
  const mu = FEATURES.map((f) => f.mean);
  const precision = FEATURES.map((f) => 1 / f.sd ** 2);
  let w = [...mu];
  let H: number[][] = [];
  for (let iter = 0; iter < 25; iter++) {
    const g = w.map((wi, i) => -(wi - mu[i]) * precision[i]);
    H = FEATURES.map((_, i) => FEATURES.map((__, j) => (i === j ? precision[i] : 0)));
    for (const { x, y } of rows) {
      const p = sigmoid(x.reduce((s, xi, i) => s + xi * w[i], 0));
      for (let i = 0; i < K; i++) {
        g[i] += (y - p) * x[i];
        for (let j = 0; j < K; j++) H[i][j] += p * (1 - p) * x[i] * x[j];
      }
    }
    const step = solve(H, g);
    w = w.map((wi, i) => wi + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  // Recompute the Hessian at the optimum for the posterior covariance.
  H = FEATURES.map((_, i) => FEATURES.map((__, j) => (i === j ? precision[i] : 0)));
  for (const { x } of rows) {
    const p = sigmoid(x.reduce((s, xi, i) => s + xi * w[i], 0));
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) H[i][j] += p * (1 - p) * x[i] * x[j];
  }
  return {
    weights: w,
    covariance: invert(H),
    sample: rows.length,
    interviewed: rows.filter((r) => r.y === 1).length,
  };
}

/** Fit the user's model from all their applications, leaving one out if given. */
export function buildModel(applications: PredictInput[], excludeId?: string, now = new Date()): Model {
  const rows: { x: number[]; y: number }[] = [];
  for (const a of applications) {
    if (a.id === excludeId) continue;
    const y = outcome(a, now);
    if (y !== null) rows.push({ x: vectorize(a).x, y });
  }
  return fitModel(rows);
}

// ---------- Prediction ----------

/** Chance an invite still comes after `days` of silence, given it's coming at all. */
function stillPossible(days: number) {
  if (days <= 3) return 1;
  return 0.12 + 0.88 * Math.exp(-(days - 3) / 12);
}

export interface Factor {
  label: string;
  detail: string;
  /** Percentage points this factor moves the estimate (+ helps, - hurts). */
  impact: number;
  /** Multiplier on the odds (>1 helps). Comparable across very low and high estimates. */
  odds: number;
}

export interface Suggestion {
  label: string;
  /** Estimated chance (0-100) if this were done. */
  chance: number;
}

export type Prediction =
  | {
      state: "estimate";
      chance: number;
      low: number;
      high: number;
      confidence: "low" | "medium" | "high";
      factors: Factor[];
      suggestions: Suggestion[];
      basis: {
        outcomes: number;
        interviewed: number;
        hasResume: boolean;
        hasDescription: boolean;
        matchScore: number | null;
        requiredYears: number | null;
        resumeYears: number | null;
        roleLevel: RoleLevel;
        student: boolean;
        daysWaiting: number | null;
      };
    }
  | { state: "reached"; status: string }
  | { state: "closed"; status: string };

/** Compact form for list views. */
export type PredictionSummary =
  | { state: "estimate"; chance: number; low: number; high: number; confidence: "low" | "medium" | "high" }
  | { state: "reached" | "closed" };

const pct = (p: number) => Math.round(p * 1000) / 10;

function linear(w: number[], x: number[]) {
  return x.reduce((s, xi, i) => s + xi * w[i], 0);
}

export function predict(a: PredictInput, model: Model, now = new Date()): Prediction {
  if (reachedInterview(a)) return { state: "reached", status: a.status };
  if (a.status === "rejected" || a.status === "withdrawn") return { state: "closed", status: a.status };

  const { x, text } = vectorize(a);
  const w = model.weights;

  // Pipeline adjustments that apply only to this live application.
  const daysWaiting = a.status === "applied" ? Math.max(0, (now.getTime() - a.appliedAt.getTime()) / DAY_MS) : null;
  const oaBoost = a.status === "oa" ? Math.log(3) : 0; // passing screening to an OA roughly triples the odds

  const adjust = (z: number) => {
    let p = sigmoid(z + oaBoost);
    if (daysWaiting !== null) {
      const s = stillPossible(daysWaiting);
      p = (p * s) / (p * s + (1 - p));
    }
    return p;
  };
  const z = linear(w, x);
  const p = adjust(z);

  // 80% interval from the posterior variance of the linear predictor.
  const variance = x.reduce((s, xi, i) => s + xi * x.reduce((t, xj, j) => t + model.covariance[i][j] * xj, 0), 0);
  const sd = Math.sqrt(Math.max(0, variance));
  const low = adjust(z - 1.28 * sd);
  const high = adjust(z + 1.28 * sd);

  // Each factor's effect: how far the estimate moves if that signal were neutral.
  const factors: Factor[] = [];
  const odds = (q: number) => q / (1 - q);
  const versus = (other: number): [number, number] => [pct(p - other), Math.round((odds(p) / odds(other)) * 100) / 100];
  const effect = (key: FeatureKey, neutral = 0): [number, number] => {
    const i = FEATURES.findIndex((f) => f.key === key);
    if (x[i] === neutral) return [0, 1];
    const without = [...x];
    without[i] = neutral;
    return versus(adjust(linear(w, without)));
  };
  const push = (label: string, detail: string, [impact, ratio]: [number, number]) => {
    if (Math.abs(Math.log(ratio)) >= 0.05) factors.push({ label, detail, impact, odds: ratio });
  };

  const m = text.match;
  if (m?.score != null) {
    push(
      m.score >= 70 ? "Strong keyword match" : m.score >= 40 ? "Partial keyword match" : "Weak keyword match",
      `Your resume covers ${m.score}% of the skills this posting emphasises (${m.matched.length} of ${m.matched.length + m.missing.length}).`,
      effect("match")
    );
    const top = [...m.weights.keys()].slice(0, 3);
    const gaps = top.filter((s) => m.missing.includes(s));
    if (gaps.length) push("Missing key requirements", `${gaps.join(", ")} ${gaps.length === 1 ? "is" : "are"} among the posting's most-mentioned skills.`, effect("topGaps"));
  }
  if (x[FEATURES.findIndex((f) => f.key === "experienceGap")] > 0) {
    const have = text.resumeYears ?? 0;
    push(
      "Experience below requirement",
      `Posting asks for ${text.requiredYears}+ years; your resume shows about ${have < 1 ? "less than 1" : Math.round(have)} year${Math.round(have) === 1 ? "" : "s"}.`,
      effect("experienceGap")
    );
  } else if (text.requiredYears !== null && text.resumeYears !== null) {
    factors.push({ label: "Meets experience requirement", detail: `Posting asks for ${text.requiredYears}+ years; your resume shows about ${Math.round(text.resumeYears)}.`, impact: 0, odds: 1 });
  }
  push("Role is above your level", "Senior/staff/lead roles rarely interview students or early-career candidates.", effect("overLevel"));
  push("Role fits your level", text.roleLevel === "intern" ? "Internship or co-op while you're still a student." : "Entry-level role that matches your experience.", effect("levelFit"));
  push("Referral", "Referred candidates are interviewed several times more often than cold applicants.", effect("referral"));
  push("Recruiter or hiring-manager contact", "Having a direct contact makes it more likely your application is read.", effect("recruiter"));
  if (oaBoost) {
    push("Online assessment", "You've passed the first screen; OAs often lead to an interview.", versus(sigmoid(z)));
  }
  if (daysWaiting !== null && daysWaiting > 3) {
    push(
      "No response yet",
      `${Math.floor(daysWaiting)} days since you applied. Most invites arrive within 2–3 weeks, so silence lowers the odds.`,
      versus(sigmoid(z))
    );
  }
  factors.sort((f1, f2) => Math.abs(Math.log(f2.odds)) - Math.abs(Math.log(f1.odds)));

  // What would move the needle?
  const suggestions: Suggestion[] = [];
  const chanceWith = (overrides: Partial<Record<FeatureKey, number>>) => pct(adjust(linear(w, vectorize(a, overrides).x)));
  if (!a.resumeId || !a.jobDescription) {
    // Can't suggest skill changes without both texts.
  } else if (m && m.score != null && m.missing.length) {
    const top = [...m.weights.keys()].slice(0, 3);
    const got = m.matched.reduce((s, k) => s + m.weights.get(k)!, 0);
    for (const skill of m.missing.slice(0, 3)) {
      const score = Math.round(((got + m.weights.get(skill)!) / m.totalWeight) * 100);
      const gaps = top.filter((s) => m.missing.includes(s) && s !== skill).length;
      const chance = chanceWith({ match: (score - 50) / 50, topGaps: gaps });
      if (chance - pct(p) >= 0.5) suggestions.push({ label: `Show ${skill} on your resume (if you have it)`, chance });
    }
  }
  if (!x[FEATURES.findIndex((f) => f.key === "referral")]) {
    suggestions.push({ label: "Get a referral from someone at the company", chance: chanceWith({ referral: 1 }) });
  }
  if (!x[FEATURES.findIndex((f) => f.key === "recruiter")] && a.status === "applied") {
    suggestions.push({ label: "Reach out to a recruiter or the hiring manager", chance: chanceWith({ recruiter: 1 }) });
  }
  suggestions.sort((s1, s2) => s2.chance - s1.chance);

  const hasText = Boolean(a.resumeId && a.jobDescription && m?.score != null);
  const confidence = model.sample >= 25 && hasText ? "high" : model.sample >= 8 && hasText ? "medium" : "low";

  return {
    state: "estimate",
    chance: pct(p),
    low: pct(low),
    high: pct(high),
    confidence,
    factors,
    suggestions: suggestions.slice(0, 4),
    basis: {
      outcomes: model.sample,
      interviewed: model.interviewed,
      hasResume: Boolean(a.resumeId),
      hasDescription: Boolean(a.jobDescription),
      matchScore: m?.score ?? null,
      requiredYears: text.requiredYears,
      resumeYears: text.resumeYears,
      roleLevel: text.roleLevel,
      student: text.student,
      daysWaiting: daysWaiting === null ? null : Math.floor(daysWaiting),
    },
  };
}

export function summarize(p: Prediction): PredictionSummary {
  if (p.state !== "estimate") return { state: p.state };
  return { state: "estimate", chance: p.chance, low: p.low, high: p.high, confidence: p.confidence };
}
