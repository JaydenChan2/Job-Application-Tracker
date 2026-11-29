import { Router } from "express";
import { auth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";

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

router.use(auth);

router.get("/", asyncHandler(async (req, res) => {
  const applications = await prisma.application.findMany({
    where: { userId: req.userId },
    orderBy: { createdAt: "desc" },
  });
  res.json(applications);
}));

router.post("/", asyncHandler(async (req, res) => {
  const { company, role, jobUrl, deadline, status } = req.body ?? {};

  if (typeof company !== "string" || !company || typeof role !== "string" || !role) {
    return res.status(400).json({ error: "company and role are required" });
  }
  if (status !== undefined && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(", ")}` });
  }

  const application = await prisma.application.create({
    data: {
      userId: req.userId!,
      company,
      role,
      jobUrl: jobUrl ?? null,
      deadline: deadline ? new Date(deadline) : null,
      ...(status ? { status } : {}),
    },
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

  const { company, role, status, jobUrl, deadline } = req.body ?? {};

  if (status !== undefined && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(", ")}` });
  }

  const data: Record<string, unknown> = {};
  if (company !== undefined) data.company = company;
  if (role !== undefined) data.role = role;
  if (jobUrl !== undefined) data.jobUrl = jobUrl;
  if (deadline !== undefined) data.deadline = deadline ? new Date(deadline) : null;
  if (status !== undefined) data.status = status;

  const statusChanged = status !== undefined && status !== existing.status;

  const [application] = await prisma.$transaction([
    prisma.application.update({ where: { id: existing.id }, data }),
    ...(statusChanged
      ? [
          prisma.statusHistory.create({
            data: { applicationId: existing.id, oldStatus: existing.status, newStatus: status },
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
