import { Router } from "express";
import { auth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";

const router = Router();

router.post("/applications/:id/contacts", auth, asyncHandler(async (req, res) => {
  const application = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
  });
  if (!application) {
    return res.status(404).json({ error: "Application not found" });
  }

  const { name, email, linkedinUrl, relationship } = req.body ?? {};
  if (typeof name !== "string" || !name || typeof relationship !== "string" || !relationship) {
    return res.status(400).json({ error: "name and relationship are required" });
  }

  const contact = await prisma.contact.create({
    data: {
      applicationId: application.id,
      name,
      email: email ?? null,
      linkedinUrl: linkedinUrl ?? null,
      relationship,
    },
  });

  res.status(201).json(contact);
}));

router.delete("/contacts/:id", auth, asyncHandler(async (req, res) => {
  const contact = await prisma.contact.findFirst({
    where: { id: req.params.id, application: { userId: req.userId } },
  });
  if (!contact) {
    return res.status(404).json({ error: "Contact not found" });
  }

  await prisma.contact.delete({ where: { id: contact.id } });
  res.status(204).send();
}));

export default router;
