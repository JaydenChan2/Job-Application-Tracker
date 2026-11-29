import { Router } from "express";
import { auth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";
import { optionalText, optionalUrl, requiredText } from "../lib/validate";

const router = Router();

router.post("/applications/:id/contacts", auth, asyncHandler(async (req, res) => {
  const application = await prisma.application.findFirst({
    where: { id: req.params.id, userId: req.userId },
  });
  if (!application) {
    return res.status(404).json({ error: "Application not found" });
  }

  const body = req.body ?? {};
  const contact = await prisma.contact.create({
    data: {
      applicationId: application.id,
      name: requiredText(body.name, "name", 200),
      relationship: requiredText(body.relationship, "relationship", 100),
      email: optionalText(body.email, "email", 320) ?? null,
      linkedinUrl: optionalUrl(body.linkedinUrl, "linkedinUrl") ?? null,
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
