// Job postings pulled from companies' public applicant-tracking-system boards.
//
// Instead of scraping job sites (brittle and usually against their terms), we
// read the public JSON APIs that Greenhouse, Lever and Ashby expose for every
// company careers page. They return the full description and the date each job
// was published, which is exactly what matching against a resume needs.
//
// Boards are cached in memory and shared by every user. A stale board is served
// as-is while it refreshes in the background; only a board that has never been
// fetched makes a request wait.

import { htmlToText } from "./html";
import { classifyJobType, greenhouseTypeLabels, JobType } from "./jobType";
import { postingSkills } from "./match";
import { requiredYears, roleLevel, RoleLevel } from "./predict";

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
  boardSlug: string;
  company: string;
  title: string;
  location: string | null;
  remote: boolean;
  url: string;
  postedAt: Date;
  description: string;
  salary: string | null;
  /** The board's own label, when it has one ("Full-time", "Internship"). */
  employmentType: string | null;
  /** Normalized type used for filtering. */
  jobType: JobType;
  // Precomputed once per posting so scoring many postings per request stays cheap.
  skills: Map<string, number>;
  requiredYears: number | null;
  level: RoleLevel;
  /** Provider's last-modified marker; unchanged postings are reused on refresh. */
  version: string;
}

export interface BoardStatus extends BoardRef {
  state: "ready" | "loading" | "error";
  postings: number;
  fetchedAt: string | null;
  error: string | null;
}

/** Oldest posting we keep. Suggestions can look back at most this far. */
export const MAX_AGE_DAYS = 14;
const TTL_MS = 2 * 60 * 60 * 1000;
const RETRY_FAILED_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_DESCRIPTION = 30_000;
const USER_AGENT = "JobTracker/1.0 (job suggestions)";

// A starting set of companies with public boards (verified 2026-11). Users add
// their own on top. Weighted toward employers that hire interns, co-ops and new grads.
export const DEFAULT_BOARDS: BoardRef[] = [
  ["greenhouse", "airbnb", "Airbnb"],
  ["greenhouse", "affirm", "Affirm"],
  ["greenhouse", "airtable", "Airtable"],
  ["greenhouse", "anthropic", "Anthropic"],
  ["greenhouse", "applovin", "AppLovin"],
  ["greenhouse", "asana", "Asana"],
  ["greenhouse", "betterment", "Betterment"],
  ["greenhouse", "block", "Block"],
  ["greenhouse", "brex", "Brex"],
  ["greenhouse", "chime", "Chime"],
  ["greenhouse", "cloudflare", "Cloudflare"],
  ["greenhouse", "coinbase", "Coinbase"],
  ["greenhouse", "coursera", "Coursera"],
  ["greenhouse", "databricks", "Databricks"],
  ["greenhouse", "datadog", "Datadog"],
  ["greenhouse", "discord", "Discord"],
  ["greenhouse", "dropbox", "Dropbox"],
  ["greenhouse", "duolingo", "Duolingo"],
  ["greenhouse", "elastic", "Elastic"],
  ["greenhouse", "epicgames", "Epic Games"],
  ["greenhouse", "faire", "Faire"],
  ["greenhouse", "figma", "Figma"],
  ["greenhouse", "flexport", "Flexport"],
  ["greenhouse", "gitlab", "GitLab"],
  ["greenhouse", "gusto", "Gusto"],
  ["greenhouse", "hootsuite", "Hootsuite"],
  ["greenhouse", "imc", "IMC Trading"],
  ["greenhouse", "instacart", "Instacart"],
  ["greenhouse", "intercom", "Intercom"],
  ["greenhouse", "janestreet", "Jane Street"],
  ["greenhouse", "jumptrading", "Jump Trading"],
  ["greenhouse", "klaviyo", "Klaviyo"],
  ["greenhouse", "lattice", "Lattice"],
  ["greenhouse", "lyft", "Lyft"],
  ["greenhouse", "mercury", "Mercury"],
  ["greenhouse", "mongodb", "MongoDB"],
  ["greenhouse", "okta", "Okta"],
  ["greenhouse", "oscar", "Oscar Health"],
  ["greenhouse", "peloton", "Peloton"],
  ["greenhouse", "pinterest", "Pinterest"],
  ["greenhouse", "point72", "Point72"],
  ["greenhouse", "questrade", "Questrade"],
  ["greenhouse", "reddit", "Reddit"],
  ["greenhouse", "riotgames", "Riot Games"],
  ["greenhouse", "robinhood", "Robinhood"],
  ["greenhouse", "roblox", "Roblox"],
  ["greenhouse", "samsara", "Samsara"],
  ["greenhouse", "scaleai", "Scale AI"],
  ["greenhouse", "sofi", "SoFi"],
  ["greenhouse", "squarespace", "Squarespace"],
  ["greenhouse", "stripe", "Stripe"],
  ["greenhouse", "tailscale", "Tailscale"],
  ["greenhouse", "toast", "Toast"],
  ["greenhouse", "twilio", "Twilio"],
  ["greenhouse", "vercel", "Vercel"],
  ["greenhouse", "verkada", "Verkada"],
  ["greenhouse", "waymo", "Waymo"],
  ["greenhouse", "webflow", "Webflow"],
  ["greenhouse", "zocdoc", "Zocdoc"],
  ["lever", "palantir", "Palantir"],
  ["lever", "spotify", "Spotify"],
  ["lever", "shieldai", "Shield AI"],
  ["lever", "whoop", "WHOOP"],
  ["lever", "zoox", "Zoox"],
  ["ashby", "1password", "1Password"],
  ["ashby", "benevity", "Benevity"],
  ["ashby", "cohere", "Cohere"],
  ["ashby", "deel", "Deel"],
  ["ashby", "elevenlabs", "ElevenLabs"],
  ["ashby", "koho", "KOHO"],
  ["ashby", "linear", "Linear"],
  ["ashby", "notion", "Notion"],
  ["ashby", "openai", "OpenAI"],
  ["ashby", "perplexity", "Perplexity"],
  ["ashby", "plaid", "Plaid"],
  ["ashby", "posthog", "PostHog"],
  ["ashby", "ramp", "Ramp"],
  ["ashby", "replit", "Replit"],
  ["ashby", "supabase", "Supabase"],
  ["ashby", "vanta", "Vanta"],
  ["ashby", "wealthsimple", "Wealthsimple"],
].map(([provider, slug, name]) => ({ provider: provider as Provider, slug, name }));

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

// ---------- Fetching ----------

class BoardNotFoundError extends Error {}
class RateLimitError extends Error {}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 404) throw new BoardNotFoundError("Board not found");
  if (res.status === 429) throw new RateLimitError("Rate limited");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Runs at most `limit` tasks at once. */
function limiter(limit: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= limit) await new Promise<void>((resolve) => queue.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

const boardLimit = limiter(4);

const SALARY =
  /(?:US|CA|C)?\$\s?\d{1,3}(?:[,.]\d{3})*(?:\.\d+)?\s?[kK]?\s*(?:-|–|—|to)\s*(?:US|CA|C)?\$?\s?\d{1,3}(?:[,.]\d{3})*(?:\.\d+)?\s?[kK]?(?:\s*(?:USD|CAD))?(?:\s*(?:\/|per)\s*(?:hour|hr|year|yr|annum))?/i;

function findSalary(text: string) {
  return SALARY.exec(text)?.[0].replace(/\s+/g, " ").trim() ?? null;
}

function cutoff(now = Date.now()) {
  return now - MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
}

type Draft = Omit<Posting, "skills" | "requiredYears" | "level" | "salary" | "jobType"> & {
  salary?: string | null;
  /** Extra employment-type labels from the board (e.g. Greenhouse custom fields). */
  typeLabels?: string[];
};

// The company's own name shouldn't count as a skill ("GitLab" => Git, "MongoDB", "Datadog").
function withoutCompany(text: string, company: string) {
  const name = company.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return name ? text.replace(new RegExp(`(?<![\\w+#])${name}(?![\\w+#])`, "gi"), " ") : text;
}

function finish({ typeLabels = [], ...d }: Draft): Posting {
  const description = d.description.slice(0, MAX_DESCRIPTION);
  return {
    ...d,
    jobType: classifyJobType({ title: d.title, labels: [d.employmentType, ...typeLabels], description }),
    description,
    salary: d.salary ?? findSalary(description),
    skills: postingSkills(withoutCompany(`${d.title}\n${description}`, d.company)),
    requiredYears: requiredYears(description),
    level: roleLevel(d.title),
  };
}

const looksRemote = (...parts: (string | null | undefined)[]) => parts.some((p) => p && /\bremote\b/i.test(p));

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at: string;
  first_published?: string | null;
  location?: { name?: string } | null;
  company_name?: string;
  content?: string;
  metadata?: { name?: string | null; value?: unknown }[] | null;
}

async function fetchGreenhouse(board: BoardRef, previous: Map<string, Posting>) {
  const slug = encodeURIComponent(board.slug);
  const base = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`;
  // The list without descriptions is ~10x smaller than with them. Greenhouse
  // rate-limits bursts, so a refresh makes at most two requests per board: the
  // list, then either a few single-job requests or one request with all content.
  const { jobs } = await getJson<{ jobs: GreenhouseJob[] }>(base);
  const since = cutoff();
  const recent = jobs.filter((j) => Date.parse(j.first_published ?? j.updated_at) >= since);
  const company = jobs.find((j) => j.company_name)?.company_name ?? board.name;
  const keyOf = (job: GreenhouseJob) => `greenhouse:${board.slug.toLowerCase()}:${job.id}`;

  const stale = recent.filter((j) => previous.get(keyOf(j))?.version !== j.updated_at);
  const content = new Map<number, string>();
  if (stale.length > 3) {
    const full = await getJson<{ jobs: GreenhouseJob[] }>(`${base}?content=true`);
    for (const j of full.jobs) if (j.content) content.set(j.id, j.content);
  } else {
    for (const job of stale) {
      const full = await getJson<GreenhouseJob>(`${base}/${job.id}`).catch(() => null);
      if (full?.content) content.set(job.id, full.content);
    }
  }

  const postings = recent.map((job): Posting | null => {
    const key = keyOf(job);
    const cached = previous.get(key);
    const html = content.get(job.id);
    if (html === undefined) return cached ?? null;
    const location = job.location?.name?.trim() || null;
    return finish({
      key,
      provider: "greenhouse",
      boardSlug: board.slug,
      company,
      title: job.title.trim(),
      location,
      remote: looksRemote(location, job.title),
      url: job.absolute_url,
      postedAt: new Date(job.first_published ?? job.updated_at),
      description: htmlToText(html),
      employmentType: null,
      typeLabels: greenhouseTypeLabels(job.metadata),
      version: job.updated_at,
    });
  });
  return { company, postings: postings.filter((p): p is Posting => p !== null) };
}

interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt: number;
  updatedAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string } | null;
}

async function fetchLever(board: BoardRef) {
  const host = "https://api.lever.co";
  const jobs = await getJson<LeverJob[]>(`${host}/v0/postings/${encodeURIComponent(board.slug)}?mode=json`);
  const since = cutoff();
  const postings = jobs
    .filter((j) => j.createdAt >= since)
    .map((job) => {
      const location = job.categories?.allLocations?.join(" · ") || job.categories?.location || null;
      const range = job.salaryRange;
      const salary =
        range?.min && range?.max
          ? `${range.currency ?? ""} ${range.min.toLocaleString("en-US")} – ${range.max.toLocaleString("en-US")}${
              range.interval ? ` ${range.interval.replace(/-/g, " ")}` : ""
            }`.trim()
          : null;
      return finish({
        key: `lever:${board.slug.toLowerCase()}:${job.id}`,
        provider: "lever",
        boardSlug: board.slug,
        company: board.name,
        title: job.text.trim(),
        location,
        remote: job.workplaceType === "remote" || looksRemote(location),
        url: job.hostedUrl,
        postedAt: new Date(job.createdAt),
        description: [
          job.descriptionPlain ?? "",
          ...(job.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`),
          job.additionalPlain ?? "",
        ].join("\n\n"),
        salary,
        employmentType: job.categories?.commitment ?? null,
        version: String(job.updatedAt ?? job.createdAt),
      });
    });
  return { company: board.name, postings };
}

interface AshbyJob {
  id?: string;
  title: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  isListed?: boolean;
  publishedAt: string;
  jobUrl: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  employmentType?: string;
  compensation?: { compensationTierSummary?: string | null } | null;
}

const EMPLOYMENT_LABELS: Record<string, string> = {
  FullTime: "Full-time",
  PartTime: "Part-time",
  Intern: "Internship",
  Contract: "Contract",
  Temporary: "Temporary",
};

async function fetchAshby(board: BoardRef) {
  const { jobs } = await getJson<{ jobs: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}?includeCompensation=true`
  );
  const since = cutoff();
  const postings = jobs
    .filter((j) => j.isListed !== false && Date.parse(j.publishedAt) >= since)
    .map((job) => {
      const locations = [job.location, ...(job.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean);
      const location = locations.join(" · ") || null;
      return finish({
        key: `ashby:${board.slug.toLowerCase()}:${job.id ?? job.jobUrl}`,
        provider: "ashby",
        boardSlug: board.slug,
        company: board.name,
        title: job.title.trim(),
        location,
        remote: job.isRemote === true || job.workplaceType === "Remote" || looksRemote(location),
        url: job.jobUrl,
        postedAt: new Date(job.publishedAt),
        description: job.descriptionPlain ?? htmlToText(job.descriptionHtml ?? ""),
        salary: job.compensation?.compensationTierSummary ?? null,
        employmentType: job.employmentType ? EMPLOYMENT_LABELS[job.employmentType] ?? job.employmentType : null,
        version: job.publishedAt,
      });
    });
  return { company: board.name, postings };
}

// ---------- Cache ----------

interface BoardEntry {
  ref: BoardRef;
  postings: Posting[];
  fetchedAt: number | null;
  failedAt: number | null;
  error: string | null;
  inflight: Promise<void> | null;
}

const boards = new Map<string, BoardEntry>();
const postingIndex = new Map<string, Posting>();

function entryFor(ref: BoardRef) {
  const key = boardKey(ref);
  let entry = boards.get(key);
  if (!entry) {
    entry = { ref, postings: [], fetchedAt: null, failedAt: null, error: null, inflight: null };
    boards.set(key, entry);
  }
  return entry;
}

function refresh(entry: BoardEntry): Promise<void> {
  if (entry.inflight) return entry.inflight;
  entry.inflight = boardLimit(async () => {
    const { ref } = entry;
    const previous = new Map(entry.postings.map((p) => [p.key, p]));
    try {
      const result =
        ref.provider === "greenhouse"
          ? await fetchGreenhouse(ref, previous)
          : ref.provider === "lever"
            ? await fetchLever(ref)
            : await fetchAshby(ref);
      for (const p of entry.postings) postingIndex.delete(p.key);
      entry.postings = result.postings;
      for (const p of entry.postings) postingIndex.set(p.key, p);
      entry.fetchedAt = Date.now();
      entry.error = null;
      entry.failedAt = null;
    } catch (err) {
      entry.failedAt = Date.now();
      entry.error =
        err instanceof BoardNotFoundError
          ? "No public job board found"
          : err instanceof RateLimitError
            ? "Job board is rate-limiting requests; will retry shortly"
            : err instanceof Error && err.name === "TimeoutError"
            ? "Timed out"
            : "Couldn't load job board";
    }
  }).finally(() => {
    entry.inflight = null;
  });
  return entry.inflight;
}

function needsRefresh(entry: BoardEntry, now: number) {
  if (entry.inflight) return false;
  if (entry.failedAt && now - entry.failedAt < RETRY_FAILED_MS) return false;
  return !entry.fetchedAt || now - entry.fetchedAt > TTL_MS;
}

function status(entry: BoardEntry): BoardStatus {
  return {
    ...entry.ref,
    state: entry.fetchedAt ? "ready" : entry.error ? "error" : "loading",
    postings: entry.postings.length,
    fetchedAt: entry.fetchedAt ? new Date(entry.fetchedAt).toISOString() : null,
    error: entry.error,
  };
}

/**
 * Recent postings from the given boards. Boards never fetched before are
 * awaited (up to `maxWaitMs`); stale ones refresh in the background.
 */
export async function loadPostings(refs: BoardRef[], { maxWaitMs = 45_000 } = {}) {
  const now = Date.now();
  const entries = refs.map(entryFor);
  const firstLoads: Promise<void>[] = [];
  for (const entry of entries) {
    if (needsRefresh(entry, now)) {
      const p = refresh(entry);
      if (!entry.fetchedAt) firstLoads.push(p);
    } else if (entry.inflight && !entry.fetchedAt) {
      firstLoads.push(entry.inflight);
    }
  }
  if (firstLoads.length) {
    await Promise.race([Promise.all(firstLoads), new Promise((resolve) => setTimeout(resolve, maxWaitMs))]);
  }
  return {
    postings: entries.flatMap((e) => e.postings),
    boards: entries.map(status),
  };
}

/** Fetch a single board now (used to validate a board a user adds). */
export async function checkBoard(ref: BoardRef) {
  const entry = entryFor(ref);
  entry.failedAt = null;
  if (!entry.fetchedAt || entry.error) await refresh(entry);
  // Greenhouse tells us the real company name; prefer it over the slug.
  const company = entry.postings[0]?.company;
  return { status: status(entry), company: ref.provider === "greenhouse" ? company ?? null : null };
}

export function findPosting(key: string) {
  return postingIndex.get(key) ?? null;
}

/** Start loading the default boards so the first visitor doesn't wait as long. */
export function warmDefaultBoards() {
  void loadPostings(DEFAULT_BOARDS, { maxWaitMs: 0 });
}
