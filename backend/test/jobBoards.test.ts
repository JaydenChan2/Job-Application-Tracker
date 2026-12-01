import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { daysAgo, mockFetch } from "./helpers/fetchMock";

type JobBoards = typeof import("../src/lib/jobBoards");

const NOW = new Date("2026-11-30T12:00:00Z").getTime();
const GH = "https://boards-api.greenhouse.io/v1/boards";
const JD = "<p>We use Python, Docker, PostgreSQL and AWS.</p><ul><li>3+ years of experience</li></ul>";

// The module keeps a cache, so each test gets a fresh copy.
async function load(): Promise<JobBoards> {
  vi.resetModules();
  return import("../src/lib/jobBoards");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("parseBoardInput", () => {
  let jb: JobBoards;
  beforeEach(async () => {
    jb = await load();
  });

  it.each([
    ["https://boards.greenhouse.io/acme", "greenhouse", "acme"],
    ["https://job-boards.greenhouse.io/acme/jobs/123", "greenhouse", "acme"],
    ["boards.greenhouse.io/embed/job_board?for=acme", "greenhouse", "acme"],
    ["https://jobs.lever.co/acme-co/abc-123", "lever", "acme-co"],
    ["jobs.ashbyhq.com/Acme.AI", "ashby", "Acme.AI"],
    ["lever:acme", "lever", "acme"],
    ["Greenhouse / acme", "greenhouse", "acme"],
  ])("parses %s", (input, provider, slug) => {
    expect(jb.parseBoardInput(input)).toEqual({ provider, slug });
  });

  it.each([
    "https://example.com/careers",
    "https://boards.greenhouse.io/embed/job_board",
    "https://jobs.lever.co/",
    "workday:acme",
    "not a url at all",
    "lever:../../etc",
  ])("rejects %s", (input) => {
    expect(jb.parseBoardInput(input)).toBeNull();
  });

  it("builds careers URLs with the slug encoded", () => {
    expect(jb.boardUrl({ provider: "ashby", slug: "a b" })).toBe("https://jobs.ashbyhq.com/a%20b");
  });
});

describe("default boards", () => {
  it("are unique and round-trip through the parser", async () => {
    const jb = await load();
    const keys = jb.DEFAULT_BOARDS.map(jb.boardKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const b of jb.DEFAULT_BOARDS) {
      expect(jb.parseBoardInput(jb.boardUrl(b))).toEqual({ provider: b.provider, slug: b.slug });
    }
  });
});

describe("Greenhouse", () => {
  const board = { provider: "greenhouse" as const, slug: "acme", name: "Acme" };
  const listJob = (id: number, days: number, extra: object = {}) => ({
    id,
    title: `Team ${id} Software Engineer`,
    absolute_url: `https://acme.com/jobs/${id}`,
    updated_at: daysAgo(days, NOW),
    first_published: daysAgo(days, NOW),
    location: { name: "Toronto, ON" },
    company_name: "Acme Corp",
    ...extra,
  });

  it("keeps only jobs from the last 14 days and fetches few descriptions individually", async () => {
    const jb = await load();
    const jobs = [listJob(1, 2), listJob(2, 30), listJob(3, 13)];
    const calls = mockFetch((url) => {
      if (url.pathname === "/v1/boards/acme/jobs") return { body: { jobs } };
      const id = Number(url.pathname.split("/").pop());
      return { body: { ...jobs.find((j) => j.id === id), content: JD.replace(/</g, "&lt;").replace(/>/g, "&gt;") } };
    });

    const { postings, boards } = await jb.loadPostings([board]);

    expect(postings.map((p) => p.title).sort()).toEqual(["Team 1 Software Engineer", "Team 3 Software Engineer"]);
    expect(calls).toHaveLength(3); // list + 2 recent jobs
    expect(boards[0]).toMatchObject({ state: "ready", postings: 2, error: null });

    const p = postings.find((x) => x.key === "greenhouse:acme:1")!;
    expect(p).toMatchObject({ company: "Acme Corp", location: "Toronto, ON", remote: false, requiredYears: 3, level: "mid" });
    expect(p.description).toContain("• 3+ years of experience");
    expect([...p.skills.keys()].sort()).toEqual(["AWS", "Docker", "PostgreSQL", "Python"]);
  });

  it("uses one bulk request instead of many single-job requests", async () => {
    const jb = await load();
    const jobs = Array.from({ length: 40 }, (_, i) => listJob(i + 1, 1));
    const calls = mockFetch((url) =>
      url.pathname === "/v1/boards/acme/jobs"
        ? { body: { jobs: url.searchParams.get("content") ? jobs.map((j) => ({ ...j, content: JD })) : jobs } }
        : undefined
    );

    const { postings } = await jb.loadPostings([board]);

    expect(postings).toHaveLength(40);
    expect(calls).toEqual([`${GH}/acme/jobs`, `${GH}/acme/jobs?content=true`]);
  });

  it("reuses unchanged postings on refresh (one request) and serves stale data meanwhile", async () => {
    const jb = await load();
    const jobs = Array.from({ length: 10 }, (_, i) => listJob(i + 1, 1));
    const calls = mockFetch((url) =>
      url.pathname === "/v1/boards/acme/jobs"
        ? { body: { jobs: url.searchParams.get("content") ? jobs.map((j) => ({ ...j, content: JD })) : jobs } }
        : undefined
    );
    await jb.loadPostings([board]);
    expect(calls).toHaveLength(2);

    vi.setSystemTime(NOW + 3 * 3_600_000); // past the 2h TTL
    const stale = await jb.loadPostings([board]);
    expect(stale.postings).toHaveLength(10); // returned without waiting for the refresh
    await vi.waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2]).toBe(`${GH}/acme/jobs`); // list only: nothing changed
  });

  it("does not count the company's own name as a skill", async () => {
    const jb = await load();
    const gitlab = { provider: "greenhouse" as const, slug: "gitlab", name: "GitLab" };
    mockFetch((url) =>
      url.pathname === "/v1/boards/gitlab/jobs"
        ? { body: { jobs: [{ ...listJob(1, 1), company_name: "GitLab", content: "Join GitLab. Ruby, Go services, PostgreSQL." }] } }
        : { body: { ...listJob(1, 1), company_name: "GitLab", content: "Join GitLab. Ruby, Go services, PostgreSQL." } }
    );
    const { postings } = await jb.loadPostings([gitlab]);
    expect(postings[0].skills.has("Git")).toBe(false);
    expect(postings[0].skills.has("Ruby")).toBe(true);
  });

  it("classifies job types from titles and Greenhouse custom fields", async () => {
    const jb = await load();
    const jobs = [
      listJob(1, 1, { title: "Software Engineering Intern" }),
      listJob(2, 1, { title: "Analyst", metadata: [{ name: "Worker Sub-Type", value: "Fixed Term (Fixed Term)" }] }),
      listJob(3, 1, { title: "Engineer", metadata: [{ name: "Workplace Type", value: "Remote" }] }),
    ];
    mockFetch((url) =>
      url.pathname === "/v1/boards/acme/jobs" ? { body: { jobs } } : { body: { content: JD } }
    );
    const { postings } = await jb.loadPostings([board]);
    const byId = Object.fromEntries(postings.map((p) => [p.key.split(":")[2], p.jobType]));
    expect(byId).toEqual({ 1: "internship", 2: "contract", 3: "full_time" });
  });

  it("reports missing boards and rate limiting without throwing", async () => {
    const jb = await load();
    mockFetch((url) => (url.pathname.includes("/limited/") ? { status: 429 } : { status: 404 }));
    const { boards } = await jb.loadPostings([
      { provider: "greenhouse", slug: "missing", name: "Missing" },
      { provider: "greenhouse", slug: "limited", name: "Limited" },
    ]);
    expect(boards.map((b) => [b.slug, b.state, b.error])).toEqual([
      ["missing", "error", "No public job board found"],
      ["limited", "error", "Job board is rate-limiting requests; will retry shortly"],
    ]);
  });

  it("validates a new board and reports the real company name", async () => {
    const jb = await load();
    mockFetch((url) =>
      url.pathname === "/v1/boards/acme/jobs" ? { body: { jobs: [{ ...listJob(1, 1), content: JD }] } } : { body: { ...listJob(1, 1), content: JD } }
    );
    const result = await jb.checkBoard(board);
    expect(result).toMatchObject({ company: "Acme Corp", status: { state: "ready", postings: 1 } });
    expect(jb.findPosting("greenhouse:acme:1")?.title).toBe("Team 1 Software Engineer");
    expect(jb.findPosting("greenhouse:acme:999")).toBeNull();
  });
});

describe("Lever", () => {
  it("normalizes postings", async () => {
    const jb = await load();
    mockFetch(() => ({
      body: [
        {
          id: "a1",
          text: " Software Engineering Intern ",
          hostedUrl: "https://jobs.lever.co/acme/a1",
          createdAt: NOW - 86_400_000,
          workplaceType: "remote",
          categories: { allLocations: ["Toronto", "Waterloo"], commitment: "Internship" },
          descriptionPlain: "Build things.",
          lists: [{ text: "Requirements", content: "<li>TypeScript</li><li>React</li>" }],
          additionalPlain: "Kubernetes is a plus.",
          salaryRange: { min: 30, max: 40, currency: "CAD", interval: "per-hour-wage" },
        },
        { id: "old", text: "Old job", hostedUrl: "x", createdAt: NOW - 20 * 86_400_000 },
      ],
    }));
    const { postings } = await jb.loadPostings([{ provider: "lever", slug: "acme", name: "Acme" }]);
    expect(postings).toHaveLength(1);
    expect(postings[0]).toMatchObject({
      key: "lever:acme:a1",
      company: "Acme",
      title: "Software Engineering Intern",
      location: "Toronto · Waterloo",
      remote: true,
      salary: "CAD 30 – 40 per hour wage",
      employmentType: "Internship",
      jobType: "internship",
      level: "intern",
    });
    expect([...postings[0].skills.keys()].sort()).toEqual(["Kubernetes", "React", "TypeScript"]);
  });
});

describe("Ashby", () => {
  it("normalizes postings and skips unlisted ones", async () => {
    const jb = await load();
    mockFetch(() => ({
      body: {
        jobs: [
          {
            id: "j1",
            title: "Senior Data Engineer",
            location: "New York",
            secondaryLocations: [{ location: "Remote (US)" }],
            isRemote: false,
            isListed: true,
            publishedAt: daysAgo(3, NOW),
            jobUrl: "https://jobs.ashbyhq.com/acme/j1",
            descriptionPlain: "Spark, Airflow, SQL. Base pay $150,000 - $180,000.",
            employmentType: "FullTime",
            compensation: { compensationTierSummary: "$150K – $180K" },
          },
          { id: "hidden", title: "Hidden", isListed: false, publishedAt: daysAgo(1, NOW), jobUrl: "x" },
        ],
      },
    }));
    const { postings } = await jb.loadPostings([{ provider: "ashby", slug: "acme", name: "Acme" }]);
    expect(postings).toHaveLength(1);
    expect(postings[0]).toMatchObject({
      location: "New York · Remote (US)",
      remote: true, // a remote location counts even when isRemote is false
      salary: "$150K – $180K",
      employmentType: "Full-time",
      jobType: "full_time",
      level: "senior",
    });
  });

  it("finds a salary range in the description when none is given", async () => {
    const jb = await load();
    mockFetch(() => ({
      body: {
        jobs: [
          { id: "j", title: "Analyst", publishedAt: daysAgo(1, NOW), jobUrl: "u", descriptionPlain: "Pay: $25.00 - $32.50 per hour. SQL, Excel, Tableau." },
        ],
      },
    }));
    const { postings } = await jb.loadPostings([{ provider: "ashby", slug: "acme", name: "Acme" }]);
    expect(postings[0].salary).toBe("$25.00 - $32.50 per hour");
  });
});
