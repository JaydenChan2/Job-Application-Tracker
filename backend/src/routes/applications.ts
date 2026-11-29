import { Router } from "express";
import { auth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";
import { matchResume } from "../lib/match";
import { buildModel, predict, PredictInput, summarize } from "../lib/predict";
import {
  optionalDate,
  optionalText,
  optionalUrl,
  requiredText,
  ValidationError,
} from "../lib/validate";

const router = Router();

const VALID_STATUSES = [
  "applied",
  "oa",
  "phone_screen",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
] as const;

function parseStatus(value: unknown) {
  if (value === undefined) return undefined;
  if (!VALID_STATUSES.includes(value as (typeof VALID_STATUSES)[number])) {
    throw new ValidationError(`status must be one of: ${VALID_STATUSES.join(", ")}`);
  }
  return value as string;
}

// Parses the editable application fields. For a PATCH (`partial`), absent
// fields come back as `undefined`, which Prisma treats as "leave unchanged".
function parseApplicationInput(body: Record<string, unknown>, partial: boolean) {
  const appliedAt = optionalDate(body.appliedAt, "appliedAt");
  if (appliedAt === null) {
    throw new ValidationError("appliedAt cannot be empty");
  }
  const data = {
    company: partial && body.company === undefined ? undefined : requiredText(body.company, "company", 200),
    role: partial && body.role === undefined ? undefined : requiredText(body.role, "role", 200),
    status: parseStatus(body.status),
    jobUrl: optionalUrl(body.jobUrl, "jobUrl"),
    location: optionalText(body.location, "location", 200),
    salary: optionalText(body.salary, "salary", 100),
    jobDescription: optionalText(body.jobDescription, "jobDescription", 50_000),
    appliedAt: appliedAt ?? undefined,
    deadline: optionalDate(body.deadline, "deadline"),
    followUpAt: optionalDate(body.followUpAt, "followUpAt"),
    resumeId: optionalText(body.resumeId, "resumeId", 100),
  };
  return data;
}

// Keyword match for a resume + job description, or cleared fields if either is missing.
async function matchFields(userId: string, resumeId: string | null, jobDescription: string | null) {
  const empty = { matchScore: null, matchedKeywords: [], missingKeywords: [] };
  if (!resumeId) return empty;
  const resume = await prisma.resume.findFirst({ where: { id: resumeId, userId }, select: { text: true } });
  if (!resume) throw new ValidationError("resumeId does not match one of your resumes");
  if (!jobDescription) return empty;
  const { score, matched, missing } = matchResume(resume.text, jobDescription);
  return { matchScore: score, matchedKeywords: matched, missingKeywords: missing };
}

const withResume = { resume: { select: { id: true, name: true } } } as const;

// Everything the interview predictor needs for each of a user's applications.
async function predictInputs(userId: string): Promise<PredictInput[]> {
  const [applications, resumes] = await Promise.all([
    prisma.application.findMany({
      where: { userId },
      select: {
        id: true,
        role: true,
        status: true,
        appliedAt: true,
        updatedAt: true,
        jobDescription: true,
        resumeId: true,
        contacts: { select: { relationship: true } },
        statusHistory: { select: { newStatus: true } },
      },
    }),
    prisma.resume.findMany({ where: { userId }, select: { id: true, text: true } }),
  ]);
  const text = new Map(resumes.map((r) => [r.id, r.text]));
  return applications.map((a) => ({
    ...a,
    resumeText: a.resumeId ? text.get(a.resumeId) ?? null : null,
    contactRelationships: a.contacts.map((c) => c.relationship),
    statusHistory: a.statusHistory.map((h) => h.newStatus),
  }));
}

router.use(auth);

router.get("/", asyncHandler(async (req, res) => {
  const applications = await prisma.application.findMany({
    where: { userId: req.userId },
    orderBy: { createdAt: "desc" },
    // Past statuses let the dashboard count e.g. "reached interview" even if
    // the application was later rejected.
    include: { statusHistory: { select: { newStatus: true } }, ...withResume },
  });
  // One model per request, trained on the outcomes of the user's past applications.
  const inputs = await predictInputs(req.userId!);
  const model = buildModel(inputs);
  const byId = new Map(inputs.map((i) => [i.id, i]));
  res.json(
    applications.map((a) => ({
      ...a,
      interviewChance: byId.has(a.id) ? summarize(predict(byId.get(a.id)!, model)) : null,
    }))
  );
}));

router.post("/", asyncHandler(async (req, res) => {
  const data = parseApplicationInput(req.body ?? {}, false);

  const match = await matchFields(req.userId!, data.resumeId ?? null, data.jobDescription ?? null);
  const application = await prisma.application.create({
    data: { ...data, ...match, company: data.company!, role: data.role!, userId: req.userId! },
    include: withResume,
  });

  res.status(201).json(application);
}));

// Recompute every match (e.g. after the keyword list is improved).
router.post("/rescore", asyncHandler(async (req, res) => {
  const applications = await prisma.application.findMany({
    where: { userId: req.userId, resumeId: { not: null } },
    select: { id: true, resumeId: true, jobDescription: true },
  });
  for (const a of applications) {
    await prisma.application.update({
      where: { id: a.id },
      data: await matchFields(req.userId!, a.resumeId, a.jobDescription),
    });
  }
  res.json({ rescored: applications.length });
}));

// Full interview-chance breakdown for one application.
router.get("/:id/prediction", asyncHandler(async (req, res) => {
  const inputs = await predictInputs(req.userId!);
  const target = inputs.find((a) => a.id === req.params.id);
  if (!target) return res.status(404).json({ error: "Application not found" });
  // Same model as the list view, so the numbers agree.
  res.json(predict(target, buildModel(inputs)));
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const application = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
    include: {
      ...withResume,
      contacts: true,
      notes: { orderBy: { createdAt: "desc" } },
      statusHistory: { orderBy: { changedAt: "desc" } },
    },
  });

  if (!application) {
    return res.status(404).json({ error: "Application not found" });
  }

  res.json(application);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const existing = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
  });
  if (!existing) {
    return res.status(404).json({ error: "Application not found" });
  }

  const data = parseApplicationInput(req.body ?? {}, true);
  const newStatus = data.status;

  // Re-score when the resume or job description changes.
  const match =
    data.resumeId !== undefined || data.jobDescription !== undefined
      ? await matchFields(
          req.userId!,
          data.resumeId !== undefined ? data.resumeId : existing.resumeId,
          data.jobDescription !== undefined ? data.jobDescription : existing.jobDescription
        )
      : {};
  const statusChanged = newStatus !== undefined && newStatus !== existing.status;

  const [application] = await prisma.$transaction([
    prisma.application.update({ where: { id: existing.id }, data: { ...data, ...match }, include: withResume }),
    ...(statusChanged
      ? [
          prisma.statusHistory.create({
            data: { applicationId: existing.id, oldStatus: existing.status, newStatus },
          }),
        ]
      : []),
  ]);

  res.json(application);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const existing = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
  });
  if (!existing) {
    return res.status(404).json({ error: "Application not found" });
  }

  await prisma.application.delete({ where: { id: existing.id } });
  res.status(204).send();
}));

export default router;
