import { Router } from "express";
import { auth } from "../middleware/auth";
import { asyncHandler } from "../lib/asyncHandler";
import { prisma } from "../lib/prisma";
import {
  BoardRef,
  boardKey,
  boardStatuses,
  boardUrl,
  checkBoard,
  DEFAULT_BOARDS,
  findPosting,
  loadPostings,
  MAX_AGE_DAYS,
  parseBoardInput,
  Posting,
  Provider,
} from "../lib/jobBoards";
import { JOB_TYPES, JobType } from "../lib/jobType";
import { matchResume, resumeSkills, scoreSkills } from "../lib/match";
import { estimateResumeYears, isStudent } from "../lib/predict";
import { optionalText, requiredText, ValidationError } from "../lib/validate";

const router = Router();
router.use(auth);

const DAY = 24 * 60 * 60 * 1000;
// A percentage over a handful of keywords is noise (2 of 3 = 67%), so a
// suggestion needs a posting with enough recognised skills and several hits.
const MIN_POSTING_SKILLS = 5;
const MIN_MATCHED_SKILLS = 3;

function intParam(value: unknown, field: string, min: number, max: number, fallback: number) {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`${field} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** Same role at the same company, regardless of location. */
const roleKey = (company: string, title: string) => `${norm(company)}|${norm(title)}`.slice(0, 400);
const normUrl = (url: string) => url.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");

interface Profile {
  student: boolean;
  years: number | null;
}

/**
 * Whether a role is realistic for the candidate, and why. Roles far above the
 * candidate's experience are hidden: a keyword match doesn't help much if the
 * posting wants a staff engineer with 8 years of experience.
 */
function levelFit(p: Posting, profile: Profile): { ok: boolean; reason: string | null } {
  const years = profile.years ?? 0;
  if (p.level === "senior" && (profile.student || years < 5)) {
    return { ok: false, reason: null };
  }
  if (p.requiredYears !== null) {
    const slack = profile.student ? 1 : 2;
    if (p.requiredYears > years + slack) return { ok: false, reason: null };
  }
  if (p.level === "intern") {
    // Internships usually require being enrolled; skip them for experienced candidates.
    if (!profile.student && years >= 2) return { ok: false, reason: null };
    return { ok: true, reason: profile.student ? "Internship / co-op — fits a current student" : "Internship / co-op" };
  }
  if (p.level === "entry") return { ok: true, reason: "Entry-level / new-grad role" };
  if (p.requiredYears !== null) {
    return {
      ok: true,
      reason: `Asks for ${p.requiredYears}+ yrs${profile.years !== null ? `; your resume shows ~${Math.round(years)}` : ""}`,
    };
  }
  return { ok: true, reason: null };
}

function locationMatches(p: Posting, terms: string[], remoteOnly: boolean) {
  if (remoteOnly && !p.remote) return false;
  if (!terms.length) return true;
  const where = `${p.location ?? ""} ${p.remote ? "remote" : ""}`.toLowerCase();
  return terms.some((t) => where.includes(t));
}

async function userBoards(userId: string): Promise<BoardRef[]> {
  const custom = await prisma.jobBoard.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  const seen = new Set(DEFAULT_BOARDS.map(boardKey));
  const extra = custom
    .map((b) => ({ provider: b.provider as Provider, slug: b.slug, name: b.name }))
    .filter((b) => !seen.has(boardKey(b)));
  return [...DEFAULT_BOARDS, ...extra];
}

/**
 * Recent postings from company job boards that match the given resume.
 *
 * Query: resumeId (default: newest resume), days (1-14, default 7),
 * minScore (0-100, default 60), location (comma-separated, any match),
 * remote=1, level=fit|any (default fit), types (comma-separated: internship,
 * full_time, part_time, contract; default all).
 */
router.get("/suggestions", asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const days = intParam(req.query.days, "days", 1, MAX_AGE_DAYS, 7);
  const minScore = intParam(req.query.minScore, "minScore", 0, 100, 60);
  const remoteOnly = req.query.remote === "1" || req.query.remote === "true";
  const levelMode = req.query.level === "any" ? "any" : "fit";
  const terms =
    typeof req.query.location === "string"
      ? req.query.location.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10)
      : [];

  const types = new Set<JobType>();
  if (typeof req.query.types === "string" && req.query.types) {
    for (const t of req.query.types.split(",").map((x) => x.trim())) {
      if (!JOB_TYPES.includes(t as JobType)) {
        throw new ValidationError(`types must be a comma-separated list of: ${JOB_TYPES.join(", ")}`);
      }
      types.add(t as JobType);
    }
  }

  const resumeId = typeof req.query.resumeId === "string" && req.query.resumeId ? req.query.resumeId : undefined;
  const resume = await prisma.resume.findFirst({
    where: { userId, ...(resumeId ? { id: resumeId } : {}) },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, text: true },
  });
  if (!resume) {
    return res.status(resumeId ? 404 : 400).json({
      error: resumeId ? "Resume not found" : "Upload a resume to get job suggestions",
    });
  }

  const [boards, applications, dismissed] = await Promise.all([
    userBoards(userId),
    prisma.application.findMany({ where: { userId }, select: { company: true, role: true, jobUrl: true } }),
    prisma.dismissedJob.findMany({ where: { userId }, select: { jobKey: true } }),
  ]);
  const { postings, boards: boardStatus } = await loadPostings(boards);

  const have = resumeSkills(resume.text);
  const profile: Profile = { student: isStudent(resume.text), years: estimateResumeYears(resume.text) };
  const trackedUrls = new Set(applications.filter((a) => a.jobUrl).map((a) => normUrl(a.jobUrl!)));
  const trackedRoles = new Set(applications.map((a) => roleKey(a.company, a.role)));
  const dismissedKeys = new Set(dismissed.map((d) => d.jobKey));

  const now = Date.now();
  const since = now - days * DAY;
  const counts = { scanned: postings.length, recent: 0, levelFiltered: 0, matched: 0, alreadyTracked: 0, dismissed: 0 };

  // Group the same role posted in several locations into one suggestion.
  const groups = new Map<string, { posting: Posting; score: number; matched: string[]; missing: string[]; reasons: string[]; fitsLevel: boolean; locations: Set<string> }>();

  for (const p of postings) {
    if (p.postedAt.getTime() < since) continue;
    counts.recent++;
    const key = roleKey(p.company, p.title);
    if (trackedUrls.has(normUrl(p.url)) || trackedRoles.has(key)) {
      counts.alreadyTracked++;
      continue;
    }
    if (dismissedKeys.has(key)) {
      counts.dismissed++;
      continue;
    }
    if (types.size && !types.has(p.jobType)) continue;
    if (!locationMatches(p, terms, remoteOnly)) continue;
    const fit = levelFit(p, profile);
    if (levelMode === "fit" && !fit.ok) {
      counts.levelFiltered++;
      continue;
    }
    if (p.skills.size < MIN_POSTING_SKILLS) continue;
    const match = scoreSkills(p.skills, have);
    if (match.score === null || match.score < minScore || match.matched.length < MIN_MATCHED_SKILLS) continue;

    const existing = groups.get(key);
    if (existing) {
      if (p.location) existing.locations.add(p.location);
      if (p.postedAt > existing.posting.postedAt) existing.posting = p;
      continue;
    }
    counts.matched++;
    const reasons = [`${match.matched.length} of ${match.matched.length + match.missing.length} skills in the posting are on your resume`];
    if (fit.reason) reasons.push(fit.reason);
    groups.set(key, {
      posting: p,
      score: match.score,
      matched: match.matched,
      missing: match.missing,
      reasons,
      fitsLevel: fit.ok,
      locations: new Set(p.location ? [p.location] : []),
    });
  }

  const suggestions = [...groups.entries()]
    .map(([roleKey, g]) => ({
      key: g.posting.key,
      roleKey,
      company: g.posting.company,
      title: g.posting.title,
      locations: [...g.locations],
      remote: g.posting.remote,
      url: g.posting.url,
      postedAt: g.posting.postedAt.toISOString(),
      salary: g.posting.salary,
      employmentType: g.posting.employmentType,
      jobType: g.posting.jobType,
      level: g.posting.level,
      requiredYears: g.posting.requiredYears,
      score: g.score,
      matchedKeywords: g.matched,
      missingKeywords: g.missing,
      reasons: g.reasons,
      fitsLevel: g.fitsLevel,
      source: g.posting.provider,
    }))
    .sort((a, b) => b.score - a.score || b.postedAt.localeCompare(a.postedAt))
    .slice(0, 300);

  res.json({
    resume: { id: resume.id, name: resume.name },
    criteria: { days, minScore, remoteOnly, location: terms, level: levelMode, types: [...types] },
    profile: { student: profile.student, resumeYears: profile.years, skills: [...have].sort() },
    stats: {
      ...counts,
      boards: boardStatus.length,
      boardsReady: boardStatus.filter((b) => b.state === "ready").length,
      boardsLoading: boardStatus.filter((b) => b.state === "loading").length,
      boardsFailed: boardStatus.filter((b) => b.state === "error").length,
    },
    suggestions,
  });
}));

// Add a suggestion to the user's applications (with the full job description,
// linked to the resume it was matched against).
router.post("/track", asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const key = requiredText(req.body?.key, "key", 500);
  const resumeId = optionalText(req.body?.resumeId, "resumeId", 100);
  const posting = await findPosting(key);
  if (!posting) {
    return res.status(410).json({ error: "That posting is no longer available. Refresh suggestions and try again." });
  }
  const resume = resumeId
    ? await prisma.resume.findFirst({ where: { id: resumeId, userId }, select: { id: true, text: true } })
    : null;
  if (resumeId && !resume) throw new ValidationError("resumeId does not match one of your resumes");

  const match = resume ? matchResume(resume.text, posting.description) : null;
  const application = await prisma.application.create({
    data: {
      userId,
      company: posting.company.slice(0, 200),
      role: posting.title.slice(0, 200),
      status: "applied",
      jobUrl: posting.url.slice(0, 2000),
      location: posting.location?.slice(0, 200) ?? (posting.remote ? "Remote" : null),
      salary: posting.salary?.slice(0, 100) ?? null,
      jobDescription: posting.description.slice(0, 50_000),
      resumeId: resume?.id ?? null,
      matchScore: match?.score ?? null,
      matchedKeywords: match?.matched ?? [],
      missingKeywords: match?.missing ?? [],
    },
    include: { resume: { select: { id: true, name: true } } },
  });
  res.status(201).json(application);
}));

router.post("/dismissed", asyncHandler(async (req, res) => {
  const jobKey = requiredText(req.body?.roleKey, "roleKey", 400);
  await prisma.dismissedJob.upsert({
    where: { userId_jobKey: { userId: req.userId!, jobKey } },
    create: { userId: req.userId!, jobKey },
    update: {},
  });
  res.status(204).send();
}));

router.delete("/dismissed", asyncHandler(async (req, res) => {
  const jobKey = requiredText(req.body?.roleKey, "roleKey", 400);
  await prisma.dismissedJob.deleteMany({ where: { userId: req.userId!, jobKey } });
  res.status(204).send();
}));

// Clear every dismissal (so hidden roles show up again).
router.delete("/dismissed/all", asyncHandler(async (req, res) => {
  const { count } = await prisma.dismissedJob.deleteMany({ where: { userId: req.userId! } });
  res.json({ restored: count });
}));

router.get("/boards", asyncHandler(async (req, res) => {
  const custom = await prisma.jobBoard.findMany({ where: { userId: req.userId }, orderBy: { createdAt: "asc" } });
  const boards = await boardStatuses([
    ...DEFAULT_BOARDS,
    ...custom.map((b) => ({ provider: b.provider as Provider, slug: b.slug, name: b.name })),
  ]);
  const statusByKey = new Map(boards.map((b) => [boardKey(b), b]));
  const describe = (b: BoardRef) => {
    const s = statusByKey.get(boardKey(b));
    return { ...b, url: boardUrl(b), state: s?.state ?? "loading", postings: s?.postings ?? 0, error: s?.error ?? null };
  };
  res.json({
    defaults: DEFAULT_BOARDS.map(describe),
    custom: custom.map((b) => ({ id: b.id, ...describe({ provider: b.provider as Provider, slug: b.slug, name: b.name }) })),
  });
}));

// Body: { url } — a careers page URL (Greenhouse, Lever or Ashby) — and an optional display name.
router.post("/boards", asyncHandler(async (req, res) => {
  const userId = req.userId!;
  const input = requiredText(req.body?.url, "url", 500);
  const parsed = parseBoardInput(input);
  if (!parsed) {
    throw new ValidationError(
      "Paste a Greenhouse, Lever or Ashby careers page link, e.g. https://job-boards.greenhouse.io/acme or https://jobs.lever.co/acme"
    );
  }
  if (DEFAULT_BOARDS.some((b) => boardKey(b) === boardKey(parsed))) {
    throw new ValidationError("That company is already in the built-in list");
  }
  const existing = await prisma.jobBoard.findFirst({
    where: { userId, provider: parsed.provider, slug: { equals: parsed.slug, mode: "insensitive" } },
  });
  if (existing) throw new ValidationError("You've already added that job board");

  const givenName = optionalText(req.body?.name, "name", 100);
  const fallbackName = parsed.slug.replace(/[-_.]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const { error, company } = await checkBoard(parsed);
  if (error) {
    throw new ValidationError(`Couldn't load ${boardUrl(parsed)}: ${error}`);
  }
  const board = await prisma.jobBoard.create({
    data: { userId, provider: parsed.provider, slug: parsed.slug, name: givenName ?? company ?? fallbackName },
  });
  // Usually "loading" until the next scan, unless another user already added it.
  const [status] = await boardStatuses([{ ...parsed, name: board.name }]);
  res.status(201).json({
    id: board.id,
    provider: board.provider,
    slug: board.slug,
    name: board.name,
    url: boardUrl(parsed),
    state: status.state,
    postings: status.postings,
    error: status.error,
  });
}));

router.delete("/boards/:id", asyncHandler(async (req, res) => {
  const { count } = await prisma.jobBoard.deleteMany({ where: { id: req.params.id, userId: req.userId } });
  if (!count) return res.status(404).json({ error: "Job board not found" });
  res.status(204).send();
}));

export default router;
