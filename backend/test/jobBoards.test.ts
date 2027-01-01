import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockFetch } from "./helpers/fetchMock";

const db = vi.hoisted(() => ({
  boardScan: { findMany: vi.fn() },
  jobPosting: { findMany: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("../src/lib/prisma", () => ({ prisma: db }));

type JobBoards = typeof import("../src/lib/jobBoards");

// The module keeps a cache, so each test gets a fresh copy.
async function load(): Promise<JobBoards> {
  vi.resetModules();
  return import("../src/lib/jobBoards");
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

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

// ---- Reading what the worker stored ----

const SCAN_1 = new Date("2026-11-30T10:00:00Z");
const SCAN_2 = new Date("2026-11-30T12:00:00Z");
const acme = { provider: "lever" as const, slug: "Acme", name: "Acme" };

const scan = (fetchedAt: Date | null, extra: object = {}) => ({
  boardKey: "lever:acme",
  fetchedAt,
  failedAt: null,
  error: null,
  postingCount: 1,
  ...extra,
});

const row = (id: string, extra: object = {}) => ({
  key: `lever:acme:${id}`,
  boardKey: "lever:acme",
  provider: "lever",
  boardSlug: "Acme",
  company: "Acme",
  title: "Software Engineer",
  location: "Toronto",
  remote: false,
  url: `https://jobs.lever.co/acme/${id}`,
  postedAt: SCAN_1,
  description: "Python, Docker, PostgreSQL and AWS. 3+ years of experience.",
  salary: null,
  employmentType: null,
  typeLabels: [] as string[],
  version: "1",
  updatedAt: SCAN_1,
  ...extra,
});

/** Answers the module's queries from a list of rows; returns the keys whose full rows were read. */
function store(rows: ReturnType<typeof row>[]) {
  const read: string[] = [];
  db.jobPosting.findMany.mockImplementation(async ({ where }: { where: { boardKey?: { in: string[] }; key?: { in: string[] } } }) => {
    if (where.boardKey) return rows.filter((r) => where.boardKey!.in.includes(r.boardKey));
    read.push(...where.key!.in);
    return rows.filter((r) => where.key!.in.includes(r.key));
  });
  return read;
}

describe("loadPostings", () => {
  it("analyzes stored postings", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    store([row("1")]);

    const { postings, boards } = await jb.loadPostings([acme]);

    expect(postings[0]).toMatchObject({ key: "lever:acme:1", requiredYears: 3, level: "mid", jobType: "full_time" });
    expect([...postings[0].skills.keys()].sort()).toEqual(["AWS", "Docker", "PostgreSQL", "Python"]);
    expect(boards).toEqual([{ ...acme, state: "ready", postings: 1, fetchedAt: SCAN_1.toISOString(), error: null }]);
  });

  it("classifies job types from the title, the board's label and its custom fields", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    store([
      row("1", { title: "Software Engineering Intern" }),
      row("2", { typeLabels: ["Fixed Term (Fixed Term)"] }),
      row("3", { employmentType: "Part-time" }),
    ]);
    const { postings } = await jb.loadPostings([acme]);
    expect(postings.map((p) => p.jobType)).toEqual(["internship", "contract", "part_time"]);
  });

  it("does not count the company's own name as a skill", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    store([row("1", { company: "GitLab", description: "Join GitLab. Ruby, Go services, PostgreSQL." })]);
    const { postings } = await jb.loadPostings([acme]);
    expect(postings[0].skills.has("Git")).toBe(false);
    expect(postings[0].skills.has("Ruby")).toBe(true);
  });

  it("doesn't read postings again until there's a new scan", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    store([row("1")]);
    await jb.loadPostings([acme]);
    db.jobPosting.findMany.mockClear();

    expect((await jb.loadPostings([acme])).postings).toHaveLength(1);
    expect(db.jobPosting.findMany).not.toHaveBeenCalled();
  });

  it("after a new scan, reads only changed postings and drops removed ones", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    store([row("same"), row("edited"), row("removed")]);
    const before = await jb.loadPostings([acme]);

    db.boardScan.findMany.mockResolvedValue([scan(SCAN_2)]);
    const read = store([row("same"), row("edited", { title: "Edited", updatedAt: SCAN_2 }), row("new", { updatedAt: SCAN_2 })]);
    const after = await jb.loadPostings([acme]);

    expect(read.sort()).toEqual(["lever:acme:edited", "lever:acme:new"]);
    expect(after.postings.map((p) => p.key).sort()).toEqual(["lever:acme:edited", "lever:acme:new", "lever:acme:same"]);
    expect(after.postings.find((p) => p.key.endsWith("edited"))!.title).toBe("Edited");
    const same = (list: typeof after) => list.postings.find((p) => p.key.endsWith("same"));
    expect(same(after)).toBe(same(before));
  });

  it("analyzes postings once when several requests arrive together", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    const read = store([row("1")]);
    await Promise.all([jb.loadPostings([acme]), jb.loadPostings([acme]), jb.loadPostings([acme])]);
    expect(read).toEqual(["lever:acme:1"]);
  });

  it("recovers after a database error", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    db.jobPosting.findMany.mockRejectedValueOnce(new Error("connection lost"));
    await expect(jb.loadPostings([acme])).rejects.toThrow("connection lost");
    store([row("1")]);
    expect((await jb.loadPostings([acme])).postings).toHaveLength(1);
  });

  it("only returns postings from the requested boards", async () => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue([scan(SCAN_1)]);
    store([row("1")]);
    await jb.loadPostings([acme]);
    db.boardScan.findMany.mockResolvedValue([]);
    expect((await jb.loadPostings([{ ...acme, slug: "other" }])).postings).toEqual([]);
  });
});

describe("boardStatuses", () => {
  it.each([
    ["not scanned yet", [], { state: "loading", postings: 0, error: null }],
    ["never loaded", [scan(null, { error: "No public job board found", postingCount: 0 })], { state: "error", error: "No public job board found" }],
    ["failed after a good scan", [scan(SCAN_1, { error: "Timed out" })], { state: "ready", postings: 1, error: "Timed out" }],
  ])("%s", async (_name, scans, expected) => {
    const jb = await load();
    db.boardScan.findMany.mockResolvedValue(scans);
    expect((await jb.boardStatuses([acme]))[0]).toMatchObject(expected);
  });
});

// ---- Checking a board a user adds ----

describe("checkBoard", () => {
  it("reports Greenhouse's real company name", async () => {
    const jb = await load();
    const calls = mockFetch(() => ({ body: { name: "Acme Corp", content: "" } }));
    expect(await jb.checkBoard({ provider: "greenhouse", slug: "acme" })).toEqual({ error: null, company: "Acme Corp" });
    expect(calls).toEqual(["https://boards-api.greenhouse.io/v1/boards/acme"]);
  });

  it("accepts a Lever board with no openings", async () => {
    const jb = await load();
    mockFetch(() => ({ body: [] }));
    expect(await jb.checkBoard({ provider: "lever", slug: "acme" })).toEqual({ error: null, company: null });
  });

  it.each([
    [404, "No public job board found"],
    [429, "Job board is rate-limiting requests; try again shortly"],
    [500, "Couldn't load job board"],
  ])("explains a %s", async (status, error) => {
    const jb = await load();
    mockFetch(() => ({ status }));
    expect(await jb.checkBoard({ provider: "ashby", slug: "acme" })).toEqual({ error, company: null });
  });
});
