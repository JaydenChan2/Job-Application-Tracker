import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Posting } from "../src/lib/jobBoards";
import { classifyJobType } from "../src/lib/jobType";
import { postingSkills } from "../src/lib/match";
import { requiredYears, roleLevel } from "../src/lib/predict";

// ---- Mocks: database and job-board network layer ----

const db = vi.hoisted(() => ({
  resume: { findFirst: vi.fn() },
  jobBoard: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  application: { findMany: vi.fn(), create: vi.fn() },
  dismissedJob: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock("../src/lib/prisma", () => ({ prisma: db }));

const boards = vi.hoisted(() => ({ loadPostings: vi.fn(), boardStatuses: vi.fn(), findPosting: vi.fn(), checkBoard: vi.fn() }));
vi.mock("../src/lib/jobBoards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/jobBoards")>()),
  ...boards,
}));

const { default: app } = await import("../src/app");

// ---- Fixtures ----

const DAY = 86_400_000;
const USER = "user-1";
const token = jwt.sign({ userId: USER }, process.env.JWT_SECRET!);
const authed = (req: request.Test) => req.set("Authorization", `Bearer ${token}`);

const STUDENT_RESUME =
  "Jane Doe — BSc Computer Science, expected graduation 2028. Intern, Acme (May 2025 – Aug 2025). " +
  "Python, TypeScript, React, Node.js, PostgreSQL, Docker, AWS, Git, Linux, REST APIs, Jest.";

let n = 0;
function posting(p: Partial<Posting> & { title: string; description: string }): Posting & { description: string } {
  const company = p.company ?? "Acme";
  return {
    key: p.key ?? `greenhouse:acme:${++n}`,
    provider: "greenhouse",
    company,
    location: "Toronto, ON",
    remote: false,
    url: `https://acme.com/jobs/${n}`,
    postedAt: new Date(Date.now() - DAY),
    salary: null,
    employmentType: null,
    updatedAt: new Date(),
    ...p,
    jobType: p.jobType ?? classifyJobType({ title: p.title, description: p.description }),
    skills: postingSkills(`${p.title}\n${p.description}`),
    requiredYears: requiredYears(p.description),
    level: roleLevel(p.title),
  };
}

const STRONG = "Python, TypeScript, React, Node.js, PostgreSQL, Docker and AWS.";
const WEAK = "Rust, Go services, Kubernetes, Terraform, Kafka, Scala. Python.";

function setPostings(list: Posting[]) {
  boards.loadPostings.mockResolvedValue({
    postings: list,
    boards: [{ provider: "greenhouse", slug: "acme", name: "Acme", state: "ready", postings: list.length, fetchedAt: null, error: null }],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  n = 0;
  db.resume.findFirst.mockResolvedValue({ id: "r1", name: "Resume", text: STUDENT_RESUME });
  db.jobBoard.findMany.mockResolvedValue([]);
  db.application.findMany.mockResolvedValue([]);
  db.dismissedJob.findMany.mockResolvedValue([]);
  setPostings([]);
});

const suggestions = async (query: Record<string, string> = {}) => {
  const res = await authed(request(app).get("/jobs/suggestions").query(query));
  expect(res.status).toBe(200);
  return res.body as { suggestions: { title: string; score: number; fitsLevel: boolean; locations: string[] }[]; stats: Record<string, number> };
};

// ---- Tests ----

describe("GET /jobs/suggestions", () => {
  it("requires a login", async () => {
    expect((await request(app).get("/jobs/suggestions")).status).toBe(401);
  });

  it("asks for a resume when the user has none", async () => {
    db.resume.findFirst.mockResolvedValue(null);
    const res = await authed(request(app).get("/jobs/suggestions"));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/upload a resume/i);
  });

  it("404s for someone else's resume", async () => {
    db.resume.findFirst.mockResolvedValue(null);
    expect((await authed(request(app).get("/jobs/suggestions?resumeId=nope"))).status).toBe(404);
  });

  it.each([["days", "0"], ["days", "15"], ["minScore", "101"], ["days", "abc"], ["types", "internship,remote"]])("rejects %s=%s", async (key, value) => {
    expect((await authed(request(app).get("/jobs/suggestions").query({ [key]: value }))).status).toBe(400);
  });

  it("returns strong matches and drops weak ones", async () => {
    setPostings([posting({ title: "Software Engineering Intern", description: STRONG }), posting({ title: "Platform Intern", description: WEAK })]);
    const { suggestions: list } = await suggestions();
    expect(list.map((s) => s.title)).toEqual(["Software Engineering Intern"]);
    expect(list[0].score).toBeGreaterThanOrEqual(60);
  });

  it("only includes postings from the chosen window", async () => {
    setPostings([
      posting({ title: "New Intern", description: STRONG }),
      posting({ title: "Old Intern", description: STRONG, postedAt: new Date(Date.now() - 9 * DAY) }),
    ]);
    expect((await suggestions()).suggestions.map((s) => s.title)).toEqual(["New Intern"]);
    expect((await suggestions({ days: "14" })).suggestions).toHaveLength(2);
  });

  it("respects minScore", async () => {
    setPostings([posting({ title: "Intern", description: `${STRONG} Kotlin, Swift, Kafka.` })]);
    const score = (await suggestions({ minScore: "0" })).suggestions[0].score;
    expect((await suggestions({ minScore: String(score) })).suggestions).toHaveLength(1);
    expect((await suggestions({ minScore: String(score + 1) })).suggestions).toHaveLength(0);
  });

  it("ignores postings with too few recognised skills", async () => {
    // 4 skills, all on the resume (a 100% match), but too few to trust.
    setPostings([posting({ title: "Intern", description: "Python, React, TypeScript and Docker." })]);
    expect((await suggestions({ minScore: "0" })).suggestions).toHaveLength(0);
  });

  it("hides roles above a student's level unless asked", async () => {
    setPostings([
      posting({ title: "Senior Software Engineer", description: STRONG }),
      posting({ title: "Software Engineer", description: `${STRONG} 5+ years of experience.` }),
      posting({ title: "New Grad Software Engineer", description: STRONG }),
    ]);
    const fit = await suggestions();
    expect(fit.suggestions.map((s) => s.title)).toEqual(["New Grad Software Engineer"]);
    expect(fit.stats.levelFiltered).toBe(2);

    const any = await suggestions({ level: "any" });
    expect(any.suggestions).toHaveLength(3);
    expect(any.suggestions.filter((s) => !s.fitsLevel)).toHaveLength(2);
  });

  it("skips jobs already tracked (by link or by company + role) and dismissed roles", async () => {
    const byUrl = posting({ title: "Intern A", description: STRONG });
    setPostings([byUrl, posting({ title: "Intern B", description: STRONG }), posting({ title: "Intern C", description: STRONG }), posting({ title: "Intern D", description: STRONG })]);
    db.application.findMany.mockResolvedValue([
      { company: "x", role: "y", jobUrl: `${byUrl.url.replace("https://", "http://www.")}/?ref=li` },
      { company: "ACME", role: "intern  b", jobUrl: null },
    ]);
    db.dismissedJob.findMany.mockResolvedValue([{ jobKey: "acme|intern c" }]);

    const { suggestions: list, stats } = await suggestions();
    expect(list.map((s) => s.title)).toEqual(["Intern D"]);
    expect(stats).toMatchObject({ alreadyTracked: 2, dismissed: 1 });
  });

  it("merges the same role posted in several locations", async () => {
    setPostings([
      posting({ title: "Data Intern", description: STRONG, location: "Toronto" }),
      posting({ title: "Data Intern", description: STRONG, location: "Waterloo" }),
    ]);
    const { suggestions: list } = await suggestions();
    expect(list).toHaveLength(1);
    expect(list[0].locations.sort()).toEqual(["Toronto", "Waterloo"]);
  });

  it("filters by location and remote", async () => {
    setPostings([
      posting({ title: "Intern NYC", description: STRONG, location: "New York, NY" }),
      posting({ title: "Intern Remote", description: STRONG, location: "Anywhere", remote: true }),
    ]);
    expect((await suggestions({ location: "new york" })).suggestions.map((s) => s.title)).toEqual(["Intern NYC"]);
    expect((await suggestions({ location: "toronto, remote" })).suggestions.map((s) => s.title)).toEqual(["Intern Remote"]);
    expect((await suggestions({ remote: "1" })).suggestions.map((s) => s.title)).toEqual(["Intern Remote"]);
  });

  it("filters by employment type", async () => {
    setPostings([
      posting({ title: "Software Engineering Intern", description: STRONG }),
      posting({ title: "New Grad Software Engineer", description: STRONG }),
      posting({ title: "Junior Developer (Contract)", description: STRONG }),
    ]);
    const titles = async (types?: string) =>
      (await suggestions(types ? { types } : {})).suggestions.map((s) => s.title).sort();
    expect(await titles()).toHaveLength(3);
    expect(await titles("internship")).toEqual(["Software Engineering Intern"]);
    expect(await titles("full_time,contract")).toEqual(["Junior Developer (Contract)", "New Grad Software Engineer"]);
    expect(await titles("part_time")).toEqual([]);
    const { suggestions: list } = await suggestions({ types: "internship" });
    expect(list[0]).toMatchObject({ jobType: "internship" });
  });

  it("sorts by score, then newest", async () => {
    setPostings([
      posting({ title: "Older Intern", description: STRONG, postedAt: new Date(Date.now() - 3 * DAY) }),
      posting({ title: "Partial Intern", description: `${STRONG} Kotlin, Swift.` }),
      posting({ title: "Newer Intern", description: STRONG }),
    ]);
    expect((await suggestions()).suggestions.map((s) => s.title)).toEqual(["Newer Intern", "Older Intern", "Partial Intern"]);
  });
});

describe("POST /jobs/track", () => {
  it("410s when the posting is gone", async () => {
    boards.findPosting.mockResolvedValue(null);
    expect((await authed(request(app).post("/jobs/track").send({ key: "x" }))).status).toBe(410);
  });

  it("creates an application with the full description and match", async () => {
    const p = posting({ title: "Intern", description: STRONG, salary: "$30/hr" });
    boards.findPosting.mockResolvedValue(p);
    db.application.create.mockImplementation(async ({ data }) => ({ id: "app-1", ...data }));

    const res = await authed(request(app).post("/jobs/track").send({ key: p.key, resumeId: "r1" }));

    expect(res.status).toBe(201);
    expect(db.application.create.mock.calls[0][0].data).toMatchObject({
      userId: USER,
      company: "Acme",
      role: "Intern",
      status: "applied",
      jobUrl: p.url,
      salary: "$30/hr",
      jobDescription: STRONG,
      resumeId: "r1",
      matchScore: 100,
    });
  });

  it("rejects a resume that isn't the user's", async () => {
    boards.findPosting.mockResolvedValue(posting({ title: "Intern", description: STRONG }));
    db.resume.findFirst.mockResolvedValue(null);
    expect((await authed(request(app).post("/jobs/track").send({ key: "k", resumeId: "other" }))).status).toBe(400);
  });
});

describe("dismissing roles", () => {
  it("hides and restores a role for the current user only", async () => {
    expect((await authed(request(app).post("/jobs/dismissed").send({ roleKey: "acme|intern" }))).status).toBe(204);
    expect(db.dismissedJob.upsert.mock.calls[0][0].create).toEqual({ userId: USER, jobKey: "acme|intern" });

    expect((await authed(request(app).delete("/jobs/dismissed").send({ roleKey: "acme|intern" }))).status).toBe(204);
    expect(db.dismissedJob.deleteMany).toHaveBeenCalledWith({ where: { userId: USER, jobKey: "acme|intern" } });
  });

  it("requires a roleKey", async () => {
    expect((await authed(request(app).post("/jobs/dismissed").send({}))).status).toBe(400);
  });
});

describe("job boards", () => {
  it("rejects links that aren't supported job boards", async () => {
    const res = await authed(request(app).post("/jobs/boards").send({ url: "https://example.com/careers" }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Greenhouse, Lever or Ashby/);
  });

  it("rejects built-in companies and duplicates", async () => {
    expect((await authed(request(app).post("/jobs/boards").send({ url: "jobs.lever.co/spotify" }))).status).toBe(400);
    db.jobBoard.findFirst.mockResolvedValue({ id: "b1" });
    expect((await authed(request(app).post("/jobs/boards").send({ url: "jobs.lever.co/acme" }))).status).toBe(400);
  });

  it("rejects boards that can't be loaded", async () => {
    db.jobBoard.findFirst.mockResolvedValue(null);
    boards.checkBoard.mockResolvedValue({ error: "No public job board found", company: null });
    const res = await authed(request(app).post("/jobs/boards").send({ url: "jobs.lever.co/acme" }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/No public job board found/);
  });

  it("adds a board with the company's real name and doesn't leak the user id", async () => {
    db.jobBoard.findFirst.mockResolvedValue(null);
    boards.checkBoard.mockResolvedValue({ error: null, company: "Acme Corp" });
    boards.boardStatuses.mockResolvedValue([{ state: "loading", postings: 0, error: null }]);
    db.jobBoard.create.mockImplementation(async ({ data }) => ({ id: "b1", createdAt: new Date(), ...data }));

    const res = await authed(request(app).post("/jobs/boards").send({ url: "https://boards.greenhouse.io/acme" }));

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Acme Corp", provider: "greenhouse", slug: "acme", state: "loading", postings: 0 });
    expect(res.body).not.toHaveProperty("userId");
  });

  it("only deletes the user's own boards", async () => {
    db.jobBoard.deleteMany.mockResolvedValue({ count: 0 });
    expect((await authed(request(app).delete("/jobs/boards/someone-elses"))).status).toBe(404);
    expect(db.jobBoard.deleteMany).toHaveBeenCalledWith({ where: { id: "someone-elses", userId: USER } });
  });
});
