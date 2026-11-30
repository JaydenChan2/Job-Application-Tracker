import { describe, expect, it } from "vitest";
import {
  buildModel,
  estimateResumeYears,
  fitModel,
  isStudent,
  predict,
  PredictInput,
  requiredYears,
  roleLevel,
  summarize,
} from "../src/lib/predict";
import { auc, simulate, TRUE_WEIGHTS } from "./helpers/synthetic";

const NOW = new Date("2026-11-30T12:00:00Z");

describe("requiredYears", () => {
  it.each([
    ["3+ years of experience with Python", 3],
    ["Five years of professional software development", 5],
    ["2-4 years experience in data analysis", 2],
    ["5+ years of industry experience; 2+ years in Go", 2],
    ["No experience required", null],
    ["Founded 20 years ago, we have 100 years of combined experience", null],
  ])("%s -> %s", (text, expected) => {
    expect(requiredYears(text)).toBe(expected);
  });
});

describe("estimateResumeYears", () => {
  it("adds up separate jobs", () => {
    expect(estimateResumeYears("Developer, Acme  Jan 2020 – Dec 2021\nEngineer, Beta  Jan 2023 – Dec 2023", NOW)).toBe(3);
  });

  it("merges overlapping jobs", () => {
    expect(estimateResumeYears("Acme Jan 2020 - Dec 2021. Beta Jun 2021 - Dec 2022", NOW)).toBe(3);
  });

  it("counts ongoing jobs up to today", () => {
    expect(estimateResumeYears("Engineer, Acme  Dec 2025 – Present", NOW)).toBe(1);
  });

  it("counts a job listed right after the degree", () => {
    expect(estimateResumeYears("BSc Computer Science, 2019. Software Engineer, Acme  Jan 2020 – Dec 2021", NOW)).toBe(2);
  });

  it("ignores education dates", () => {
    expect(estimateResumeYears("University of Waterloo, Bachelor of Computer Science, Sep 2022 – Apr 2027", NOW)).toBeNull();
  });
});

describe("isStudent", () => {
  it("detects an expected graduation date", () => {
    expect(isStudent("BSc Computer Science, expected graduation 2028", NOW)).toBe(true);
  });

  it("detects an ongoing degree", () => {
    expect(isStudent("University of Toronto — Bachelor of Engineering, 2023 – Present", NOW)).toBe(true);
  });

  it("is false for graduates whose current job follows their degree", () => {
    expect(isStudent("BSc Computer Science, graduated 2019. Software Engineer 2019 – Present", NOW)).toBe(false);
  });
});

describe("roleLevel", () => {
  it.each([
    ["Software Engineering Intern", "intern"],
    ["Co-op Student, Data", "intern"],
    ["Senior Backend Engineer", "senior"],
    ["Staff Engineer", "senior"],
    ["New Grad Software Engineer", "entry"],
    ["Software Engineer I", "entry"],
    ["Software Engineer", "mid"],
  ])("%s -> %s", (title, level) => {
    expect(roleLevel(title)).toBe(level);
  });
});

describe("fitModel", () => {
  it("returns the prior when there are no outcomes", () => {
    const model = fitModel([]);
    expect(model.sample).toBe(0);
    expect(model.weights[0]).toBeCloseTo(Math.log(0.08 / 0.92), 6); // 8% base rate
  });

  it("recovers the true weights from enough outcomes", () => {
    const model = fitModel(simulate(5000, 1));
    model.weights.forEach((w, i) => expect(Math.abs(w - TRUE_WEIGHTS[i])).toBeLessThan(0.3));
  });

  it("gets more certain as outcomes accumulate", () => {
    const spread = (n: number) => {
      const { covariance } = fitModel(simulate(n, 2));
      return covariance.reduce((s, row, i) => s + row[i], 0);
    };
    expect(spread(2000)).toBeLessThan(spread(200));
    expect(spread(200)).toBeLessThan(spread(0));
  });

  it("ranks held-out applications well", () => {
    const model = fitModel(simulate(3000, 3));
    const test = simulate(3000, 4);
    const scores = test.map(({ x }) => x.reduce((s, xi, i) => s + xi * model.weights[i], 0));
    const learned = auc(scores, test.map((t) => t.y));
    const ideal = auc(test.map((t) => t.p), test.map((t) => t.y));
    expect(learned).toBeGreaterThan(ideal - 0.01);
  });
});

describe("predict", () => {
  const RESUME = "Jane Doe. BSc Computer Science, expected graduation 2028. Python, SQL, React, TypeScript, Docker, AWS.";
  const app = (overrides: Partial<PredictInput> = {}): PredictInput => ({
    id: "a",
    role: "Software Engineering Intern",
    status: "applied",
    appliedAt: new Date(NOW.getTime() - 2 * 86_400_000),
    updatedAt: NOW,
    jobDescription: "Python, SQL, React, TypeScript, Docker and AWS. Python daily.",
    resumeId: "r",
    resumeText: RESUME,
    contactRelationships: [],
    statusHistory: [],
    ...overrides,
  });
  const model = fitModel([]);
  const chance = (a: PredictInput) => {
    const p = predict(a, model, NOW);
    if (p.state !== "estimate") throw new Error("expected an estimate");
    return p;
  };

  it("reports finished applications without an estimate", () => {
    expect(predict(app({ status: "interview" }), model, NOW)).toEqual({ state: "reached", status: "interview" });
    expect(predict(app({ status: "rejected" }), model, NOW)).toEqual({ state: "closed", status: "rejected" });
    expect(summarize(predict(app({ status: "withdrawn" }), model, NOW))).toEqual({ state: "closed" });
  });

  it("gives a range around the estimate", () => {
    const p = chance(app());
    expect(p.low).toBeLessThanOrEqual(p.chance);
    expect(p.high).toBeGreaterThanOrEqual(p.chance);
  });

  it("rewards a stronger resume match", () => {
    // predict() caches text analysis per application id + updatedAt, so use a distinct id.
    const weak = app({ id: "weak", jobDescription: "Rust, Go services, Kubernetes, Terraform, Kafka. Python." });
    expect(chance(app()).chance).toBeGreaterThan(chance(weak).chance);
  });

  it("rewards a referral", () => {
    expect(chance(app({ contactRelationships: ["referral"] })).chance).toBeGreaterThan(chance(app()).chance);
  });

  it("penalizes senior roles for students", () => {
    const p = chance(app({ role: "Senior Software Engineer" }));
    expect(p.chance).toBeLessThan(chance(app()).chance);
    expect(p.factors.some((f) => f.impact < 0)).toBe(true);
  });

  it("lowers the estimate the longer there's no reply", () => {
    const later = app({ appliedAt: new Date(NOW.getTime() - 60 * 86_400_000) });
    expect(chance(later).chance).toBeLessThan(chance(app()).chance);
  });

  it("learns from the user's own outcomes", () => {
    // Every past referral led to an interview, every cold application didn't.
    const history = Array.from({ length: 30 }, (_, i) =>
      app({
        id: `h${i}`,
        status: i % 2 ? "interview" : "rejected",
        contactRelationships: i % 2 ? ["referral"] : [],
      })
    );
    const personal = buildModel(history, undefined, NOW);
    const withReferral = app({ contactRelationships: ["referral"] });
    const p = predict(withReferral, personal, NOW);
    if (p.state !== "estimate") throw new Error("expected an estimate");
    expect(personal.sample).toBe(30);
    expect(p.chance).toBeGreaterThan(chance(withReferral).chance);
  });
});
