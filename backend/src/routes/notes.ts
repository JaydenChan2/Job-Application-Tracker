import { Router } from "express";
import { auth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";

const router = Router();

router.post("/applications/:id/notes", auth, asyncHandler(async (req, res) => {
  const application = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
  });
  if (!application) {
    return res.status(404).json({ error: "Application not found" });
  }

  const { content } = req.body ?? {};
  if (typeof content !== "string" || !content) {
    return res.status(400).json({ error: "content is required" });
  }

  const note = await prisma.note.create({
    data: { applicationId: application.id, content },
  });

  res.status(201).json(note);
}));

router.delete("/notes/:id", auth, asyncHandler(async (req, res) => {
  const note = await prisma.note.findFirst({
    where: { id: req.params.id, application: { userId: req.userId } },
  });
  if (!note) {
    return res.status(404).json({ error: "Note not found" });
  }

  await prisma.note.delete({ where: { id: note.id } });
  res.status(204).send();
}));

export default router;
