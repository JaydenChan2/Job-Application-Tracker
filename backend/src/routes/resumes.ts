import { createHash } from "crypto";
import { Router } from "express";
import { auth } from "../middleware/auth";
import { asyncHandler } from "../lib/asyncHandler";
import { prisma } from "../lib/prisma";
import { extractResumeText } from "../lib/resumeText";
import { optionalText, requiredText, ValidationError } from "../lib/validate";

const router = Router();
router.use(auth);

const summary = { id: true, name: true, createdAt: true } as const;

const displayName = (fileName: string) => fileName.replace(/\.[a-z0-9]+$/i, "").trim().slice(0, 200) || "Resume";

// List resumes with how many applications use each and their average match.
router.get("/", asyncHandler(async (req, res) => {
  const [resumes, stats] = await Promise.all([
    prisma.resume.findMany({ where: { userId: req.userId }, select: summary, orderBy: { createdAt: "desc" } }),
    prisma.application.groupBy({
      by: ["resumeId"],
      where: { userId: req.userId, resumeId: { not: null } },
      _count: { _all: true },
      _avg: { matchScore: true },
    }),
  ]);
  const byId = new Map(stats.map((s) => [s.resumeId, s]));
  res.json(
    resumes.map((r) => ({
      ...r,
      applicationCount: byId.get(r.id)?._count._all ?? 0,
      averageMatch: byId.get(r.id)?._avg.matchScore != null ? Math.round(byId.get(r.id)!._avg.matchScore!) : null,
    }))
  );
}));

// Upload: { fileName, contentType?, data: base64 }. Same content uploaded
// twice returns the existing resume instead of creating a duplicate.
router.post("/", asyncHandler(async (req, res) => {
  const fileName = requiredText(req.body?.fileName, "fileName", 255);
  const data = req.body?.data;
  if (typeof data !== "string" || !data) throw new ValidationError("data (base64 file contents) is required");
  const contentType = optionalText(req.body?.contentType, "contentType", 200) ?? undefined;
  const name = optionalText(req.body?.name, "name", 200) ?? displayName(fileName);

  const text = await extractResumeText(Buffer.from(data, "base64"), fileName, contentType);
  // Ignore whitespace/case so the PDF and DOCX exports of one resume count as the same.
  const contentHash = createHash("sha256").update(text.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");

  const existing = await prisma.resume.findUnique({
    where: { userId_contentHash: { userId: req.userId!, contentHash } },
    select: summary,
  });
  if (existing) return res.json({ ...existing, duplicate: true });

  const resume = await prisma.resume.create({
    data: { userId: req.userId!, name, text, contentHash },
    select: summary,
  });
  res.status(201).json(resume);
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const resume = await prisma.resume.findFirst({
    where: { id: req.params.id, userId: req.userId },
    select: { ...summary, text: true },
  });
  if (!resume) return res.status(404).json({ error: "Resume not found" });
  res.json(resume);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const existing = await prisma.resume.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!existing) return res.status(404).json({ error: "Resume not found" });
  const resume = await prisma.resume.update({
    where: { id: existing.id },
    data: { name: requiredText(req.body?.name, "name", 200) },
    select: summary,
  });
  res.json(resume);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const existing = await prisma.resume.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!existing) return res.status(404).json({ error: "Resume not found" });
  // Applications keep existing but lose their (now meaningless) match.
  await prisma.$transaction([
    prisma.application.updateMany({
      where: { resumeId: existing.id },
      data: { resumeId: null, matchScore: null, matchedKeywords: [], missingKeywords: [] },
    }),
    prisma.resume.delete({ where: { id: existing.id } }),
  ]);
  res.status(204).send();
}));

export default router;
