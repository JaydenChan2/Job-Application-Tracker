import { describe, expect, it } from "vitest";
import { analyzeMatch, matchResume, MIN_KEYWORDS, postingSkills, resumeSkills, scoreSkills } from "../src/lib/match";

const skills = (text: string) => [...postingSkills(text).keys()].sort();

describe("skill extraction", () => {
  it.each([
    ["Experience with ReactJS and Node.js", ["Node.js", "React"]],
    ["We run on k8s and Docker", ["Docker", "Kubernetes"]],
    ["Strong C++ and C# skills", ["C#", "C++"]],
    ["Build services in .NET Core", ["ASP.NET"]],
    ["Familiar with scikit-learn, pandas and NumPy", ["NumPy", "pandas", "scikit-learn"]],
    ["Postgres or MySQL databases", ["MySQL", "PostgreSQL"]],
    // GitHub is an alias of Git, so GitHub Actions also counts as Git.
    ["CI/CD pipelines with GitHub Actions", ["CI/CD", "Git", "GitHub Actions"]],
    ["Amazon Web Services (EC2, S3)", ["AWS"]],
  ])("finds skills by alias: %s", (text, expected) => {
    expect(skills(text)).toEqual([...expected].sort());
  });

  it.each([
    ["Comfortable with reactive programming", "React"],
    ["Join us this spring for our offsite", "Spring Boot"],
    ["Own our go-to-market strategy", "Go"],
    ["Partner with R&D on experiments", "R"],
    ["We just raised our Series C", "C"],
    ["You excel at communication", "Excel"],
    ["Scripts run with tsx and esbuild", "TypeScript"],
    ["Experience with Three.js or D3.js", "JavaScript"],
  ])("avoids false positives: %s", (text, notExpected) => {
    expect(skills(text)).not.toContain(notExpected);
  });

  it("detects case-sensitive languages only in programming context", () => {
    expect(skills("Languages: Go, Python, R, C/C++")).toEqual(expect.arrayContaining(["Go", "Python", "R", "C", "C++"]));
    expect(skills("Proficient in Excel and PowerPoint")).toEqual(expect.arrayContaining(["Excel", "PowerPoint"]));
  });

  it("counts repeated mentions", () => {
    expect(postingSkills("Python. More Python. Python again. Java.").get("Python")).toBe(3);
  });

  it("strips stray HTML before matching", () => {
    expect(skills("<li>Kubernetes</li><li>Terraform</li>")).toEqual(["Kubernetes", "Terraform"]);
  });
});

describe("resume skills", () => {
  it("adds implied skills", () => {
    const have = resumeSkills("Built apps with Next.js and PostgreSQL");
    expect([...have]).toEqual(expect.arrayContaining(["Next.js", "React", "JavaScript", "PostgreSQL", "SQL"]));
  });

  it("does not imply unrelated skills", () => {
    expect(resumeSkills("Python scripting").has("Machine Learning")).toBe(false);
  });
});

describe("match scoring", () => {
  const jd = "Python Python Python Python. Java. Docker.";

  it("weights skills by how often the posting mentions them", () => {
    // Python weight = 1 + log2(4) = 3; Java and Docker = 1 each.
    expect(analyzeMatch("Python", jd).score).toBe(60);
    expect(analyzeMatch("Java", jd).score).toBe(20);
    expect(analyzeMatch("Python Java Docker", jd).score).toBe(100);
    expect(analyzeMatch("Rust", jd).score).toBe(0);
  });

  it("orders matched and missing skills by emphasis", () => {
    const { matched, missing } = analyzeMatch("Docker Python", jd);
    expect(matched).toEqual(["Python", "Docker"]);
    expect(missing).toEqual(["Java"]);
  });

  it("credits implied skills", () => {
    expect(analyzeMatch("PostgreSQL, TypeScript, Django", "SQL, JavaScript, Python").score).toBe(100);
  });

  it(`returns no score when the posting has fewer than ${MIN_KEYWORDS} skills`, () => {
    const result = analyzeMatch("Python", "Python and Java");
    expect(result.score).toBeNull();
    expect(result.matched).toEqual(["Python"]);
  });

  it("gives the same result from precomputed skill sets", () => {
    const resume = "TypeScript, React, AWS, Docker";
    const posting = "React, TypeScript, Kubernetes, AWS, GraphQL, React";
    expect(scoreSkills(postingSkills(posting), resumeSkills(resume))).toEqual(analyzeMatch(resume, posting));
  });

  it("matchResume exposes only the public fields", () => {
    expect(Object.keys(matchResume("Python", jd)).sort()).toEqual(["matched", "missing", "score"]);
  });
});
