import { Router } from "express";
import { auth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";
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
  };
  return data;
}

router.use(auth);

router.get("/", asyncHandler(async (req, res) => {
  const applications = await prisma.application.findMany({
    where: { userId: req.userId },
    orderBy: { createdAt: "desc" },
    // Past statuses let the dashboard count e.g. "reached interview" even if
    // the application was later rejected.
    include: { statusHistory: { select: { newStatus: true } } },
  });
  res.json(applications);
}));

router.post("/", asyncHandler(async (req, res) => {
  const data = parseApplicationInput(req.body ?? {}, false);

  const application = await prisma.application.create({
    data: { ...data, company: data.company!, role: data.role!, userId: req.userId! },
  });

  res.status(201).json(application);
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const application = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
    include: {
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
  const statusChanged = newStatus !== undefined && newStatus !== existing.status;

  const [application] = await prisma.$transaction([
    prisma.application.update({ where: { id: existing.id }, data }),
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
