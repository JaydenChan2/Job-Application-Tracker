// Job postings from companies' public Greenhouse, Lever and Ashby boards.
//
// The Java worker (worker/) fetches the boards on a schedule and stores recent
// postings in Postgres. This module reads them, and does the analysis that
// depends on the matching code (skills, level, job type) once per posting,
// keeping the result in memory so scoring many postings per request stays cheap.

import defaultBoards from "../data/default-boards.json";
import { classifyJobType, JobType } from "./jobType";
import { postingSkills } from "./match";
import { requiredYears, roleLevel, RoleLevel } from "./predict";
import { prisma } from "./prisma";

export const PROVIDERS = ["greenhouse", "lever", "ashby"] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface BoardRef {
  provider: Provider;
  slug: string;
  name: string;
}

export interface Posting {
  /** Unique across all boards: provider:slug:id */
  key: string;
  provider: Provider;
  company: string;
  title: string;
  location: string | null;
  remote: boolean;
  url: string;
  postedAt: Date;
  salary: string | null;
  /** The board's own label, when it has one ("Full-time", "Internship"). */
  employmentType: string | null;
  /** Normalized type used for filtering. */
  jobType: JobType;
  skills: Map<string, number>;
  requiredYears: number | null;
  level: RoleLevel;
  /** When the stored row last changed; unchanged postings aren't analyzed again. */
  updatedAt: Date;
}

export interface BoardStatus extends BoardRef {
  /** "loading" means the worker hasn't scanned the board yet. */
  state: "ready" | "loading" | "error";
  postings: number;
  fetchedAt: string | null;
  error: string | null;
}

/** Suggestions can look back at most this far. The worker keeps postings for as long. */
export const MAX_AGE_DAYS = 14;

// A starting set of companies with public boards, shared with the worker.
// Users add their own on top. Weighted toward employers that hire interns,
// co-ops and new grads.
export const DEFAULT_BOARDS = defaultBoards as BoardRef[];

export const boardKey = (b: { provider: string; slug: string }) => `${b.provider}:${b.slug.toLowerCase()}`;

/** Public careers page for a board (shown to users). */
export function boardUrl(b: { provider: Provider; slug: string }) {
  const slug = encodeURIComponent(b.slug);
  switch (b.provider) {
    case "greenhouse":
      return `https://job-boards.greenhouse.io/${slug}`;
    case "lever":
      return `https://jobs.lever.co/${slug}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${slug}`;
  }
}

const SLUG = /^[a-z0-9][a-z0-9._-]{0,99}$/i;

/**
 * Accepts a careers-page URL (boards.greenhouse.io/acme, jobs.lever.co/acme,
 * jobs.ashbyhq.com/acme, …?for=acme) or "provider:slug". Returns null if unrecognised.
 */
export function parseBoardInput(input: string): { provider: Provider; slug: string } | null {
  const text = input.trim();
  const prefixed = /^(greenhouse|lever|ashby)\s*[:/]\s*([^\s/?#]+)$/i.exec(text);
  if (prefixed) {
    const slug = prefixed[2];
    return SLUG.test(slug) ? { provider: prefixed[1].toLowerCase() as Provider, slug } : null;
  }
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split("/").filter(Boolean)[0];
  let provider: Provider | null = null;
  let slug: string | null | undefined = null;
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    provider = "greenhouse";
    slug = url.searchParams.get("for") ?? (first === "embed" ? null : first);
  } else if (host === "jobs.lever.co") {
    provider = "lever";
    slug = first;
  } else if (host === "jobs.ashbyhq.com") {
    provider = "ashby";
    slug = first;
  }
  if (!provider || !slug) return null;
  slug = decodeURIComponent(slug);
  return SLUG.test(slug) ? { provider, slug } : null;
}

// ---------- Reading stored postings ----------

// The company's own name shouldn't count as a skill ("GitLab" => Git, "MongoDB", "Datadog").
function withoutCompany(text: string, company: string) {
  const name = company.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return name ? text.replace(new RegExp(`(?<![\\w+#])${name}(?![\\w+#])`, "gi"), " ") : text;
}

type Row = Awaited<ReturnType<typeof prisma.jobPosting.findMany>>[number];

// The description is only needed for the analysis, so it isn't kept in memory.
function analyze(row: Row): Posting {
  const { key, company, title, location, remote, url, postedAt, description, salary, employmentType, updatedAt } = row;
  return {
    key,
    provider: row.provider as Provider,
    company,
    title,
    location,
    remote,
    url,
    postedAt,
    salary,
    employmentType,
    updatedAt,
    jobType: classifyJobType({ title, labels: [employmentType, ...row.typeLabels], description }),
    skills: postingSkills(withoutCompany(`${title}\n${description}`, company)),
    requiredYears: requiredYears(description),
    level: roleLevel(title),
  };
}

interface CachedBoard {
  fetchedAt: number;
  postings: Map<string, Posting>;
}

const cache = new Map<string, CachedBoard>();
const READ_BATCH = 500;

/** Brings the cached boards up to date, reading only postings that changed since. */
async function refresh(scans: { boardKey: string; fetchedAt: Date | null }[]) {
  const stale = scans.filter((s) => s.fetchedAt && cache.get(s.boardKey)?.fetchedAt !== s.fetchedAt.getTime());
  if (!stale.length) return;

  const heads = await prisma.jobPosting.findMany({
    where: { boardKey: { in: stale.map((s) => s.boardKey) } },
    select: { key: true, boardKey: true, updatedAt: true },
  });
  const next = new Map(stale.map((s) => [s.boardKey, new Map<string, Posting>()]));
  const changed: string[] = [];
  for (const head of heads) {
    const known = cache.get(head.boardKey)?.postings.get(head.key);
    if (known && known.updatedAt.getTime() === head.updatedAt.getTime()) next.get(head.boardKey)!.set(head.key, known);
    else changed.push(head.key);
  }
  for (let i = 0; i < changed.length; i += READ_BATCH) {
    const rows = await prisma.jobPosting.findMany({ where: { key: { in: changed.slice(i, i + READ_BATCH) } } });
    for (const row of rows) next.get(row.boardKey)?.set(row.key, analyze(row));
  }
  for (const s of stale) cache.set(s.boardKey, { fetchedAt: s.fetchedAt!.getTime(), postings: next.get(s.boardKey)! });
}

// One refresh at a time, so simultaneous requests don't all analyze the same postings.
let queue: Promise<void> = Promise.resolve();
function refreshInTurn(scans: Parameters<typeof refresh>[0]) {
  const run = queue.then(() => refresh(scans));
  queue = run.catch(() => undefined);
  return run;
}

const findScans = (refs: BoardRef[]) => prisma.boardScan.findMany({ where: { boardKey: { in: refs.map(boardKey) } } });

function statuses(refs: BoardRef[], scans: Awaited<ReturnType<typeof findScans>>): BoardStatus[] {
  const byKey = new Map(scans.map((s) => [s.boardKey, s]));
  return refs.map((ref) => {
    const scan = byKey.get(boardKey(ref));
    return {
      ...ref,
      state: scan?.fetchedAt ? "ready" : scan?.error ? "error" : "loading",
      postings: scan?.postingCount ?? 0,
      fetchedAt: scan?.fetchedAt?.toISOString() ?? null,
      error: scan?.error ?? null,
    };
  });
}

/** How the latest scan of each board went. */
export async function boardStatuses(refs: BoardRef[]) {
  return statuses(refs, await findScans(refs));
}

/** Recent postings from the given boards, as of the worker's latest scan. */
export async function loadPostings(refs: BoardRef[]) {
  const scans = await findScans(refs);
  await refreshInTurn(scans);
  const keys = new Set(refs.map(boardKey));
  return {
    postings: [...keys].flatMap((key) => [...(cache.get(key)?.postings.values() ?? [])]),
    boards: statuses(refs, scans),
  };
}

/** A stored posting with its full description, or null once it's gone from the board. */
export function findPosting(key: string) {
  return prisma.jobPosting.findUnique({ where: { key } });
}

/** Analyze the default boards' postings so the first visitor doesn't wait for it. */
export async function warmPostings() {
  try {
    await loadPostings(DEFAULT_BOARDS);
  } catch (err) {
    console.warn("Couldn't pre-load job postings:", err instanceof Error ? err.message : err);
  }
}

// ---------- Checking a board a user adds ----------

const CHECK_TIMEOUT_MS = 20_000;

/** Cheapest public endpoint that 404s when the board doesn't exist. */
function checkUrl({ provider, slug }: { provider: Provider; slug: string }) {
  const s = encodeURIComponent(slug);
  switch (provider) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${s}`;
    case "lever":
      return `https://api.lever.co/v0/postings/${s}?mode=json&limit=1`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${s}`;
  }
}

/** Confirms a board exists. The worker loads its postings on the next scan. */
export async function checkBoard(board: { provider: Provider; slug: string }): Promise<{ error: string | null; company: string | null }> {
  const failed = (error: string) => ({ error, company: null });
  try {
    const res = await fetch(checkUrl(board), {
      headers: { Accept: "application/json", "User-Agent": "JobTracker/1.0 (job suggestions)" },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (res.status === 404) return failed("No public job board found");
    if (res.status === 429) return failed("Job board is rate-limiting requests; try again shortly");
    if (!res.ok) return failed("Couldn't load job board");
    // Greenhouse tells us the real company name; prefer it over the slug.
    const company = board.provider === "greenhouse" ? ((await res.json()) as { name?: string }).name?.trim() : null;
    return { error: null, company: company || null };
  } catch (err) {
    return failed(err instanceof Error && err.name === "TimeoutError" ? "Timed out" : "Couldn't load job board");
  }
}
