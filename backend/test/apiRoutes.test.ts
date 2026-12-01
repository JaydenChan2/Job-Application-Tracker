import bcrypt from "bcrypt";
import { readFileSync } from "fs";
import jwt from "jsonwebtoken";
import { join } from "path";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every Prisma model method the routes use, as mocks.
const db = vi.hoisted(() => {
  const model = () => ({
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    groupBy: vi.fn(),
  });
  return {
    user: model(),
    application: model(),
    resume: model(),
    contact: model(),
    note: model(),
    statusHistory: model(),
    $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
});
vi.mock("../src/lib/prisma", () => ({ prisma: db }));

const { default: app } = await import("../src/app");

const USER = "user-1";
const token = jwt.sign({ userId: USER }, process.env.JWT_SECRET!);
const authed = (req: request.Test) => req.set("Authorization", `Bearer ${token}`);
const RESUME_TEXT = "Jane Doe. Python, TypeScript, React, PostgreSQL, Docker, AWS. Intern at Acme, May 2025 - Aug 2025.";
const JD = "Python, TypeScript, React, Kubernetes and Go services.";

const application = (overrides: Record<string, unknown> = {}) => ({
  id: "app-1",
  userId: USER,
  company: "Acme",
  role: "Software Engineering Intern",
  status: "applied",
  appliedAt: new Date(),
  updatedAt: new Date(),
  jobDescription: JD,
  resumeId: "r1",
  contacts: [],
  statusHistory: [],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops));
});

describe("app", () => {
  it("has a health check", async () => {
    expect((await request(app).get("/health")).body).toEqual({ ok: true });
  });

  it("404s unknown routes", async () => {
    expect((await request(app).get("/nope")).status).toBe(404);
  });

  it("turns malformed JSON into a 400", async () => {
    const res = await request(app).post("/auth/login").set("Content-Type", "application/json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid request" });
  });

  it("hides internal errors", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    db.application.findFirst.mockRejectedValue(new Error("db down"));
    const res = await authed(request(app).get("/applications/x"));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
  });

  it("only allows the configured frontend origin", async () => {
    vi.spyOn(console, "warn").mockImplementationOnce(() => {});
    const allowed = await request(app).get("/health").set("Origin", "http://localhost:3000");
    const blocked = await request(app).get("/health").set("Origin", "https://evil.example");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("rejects bad and expired tokens", async () => {
    const expired = jwt.sign({ userId: USER, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    for (const t of ["garbage", expired, jwt.sign({ userId: USER }, "wrong-secret")]) {
      expect((await request(app).get("/applications").set("Authorization", `Bearer ${t}`)).status).toBe(401);
    }
  });
});

describe("auth", () => {
  it("registers with a normalized email and a hashed password", async () => {
    db.user.findFirst.mockResolvedValue(null);
    db.user.create.mockImplementation(async ({ data }) => ({ id: "u1", ...data }));

    const res = await request(app).post("/auth/register").send({ email: "  Me@Example.COM ", password: "longenough" });

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: "u1", email: "me@example.com" });
    expect((jwt.verify(res.body.token, process.env.JWT_SECRET!) as { userId: string }).userId).toBe("u1");
    const { passwordHash } = db.user.create.mock.calls[0][0].data;
    expect(passwordHash).not.toBe("longenough");
    expect(await bcrypt.compare("longenough", passwordHash)).toBe(true);
  });

  it.each([
    [{ email: "a@b.c" }, 400],
    [{ email: "a@b.c", password: "short" }, 400],
    [{ password: "longenough" }, 400],
  ])("validates registration %j", async (body, status) => {
    expect((await request(app).post("/auth/register").send(body)).status).toBe(status);
  });

  it("refuses duplicate accounts", async () => {
    db.user.findFirst.mockResolvedValue({ id: "u1" });
    expect((await request(app).post("/auth/register").send({ email: "a@b.c", password: "longenough" })).status).toBe(409);
  });

  it("logs in with the right password only", async () => {
    db.user.findFirst.mockResolvedValue({ id: "u1", email: "a@b.c", passwordHash: await bcrypt.hash("correct-horse", 4) });
    expect((await request(app).post("/auth/login").send({ email: "A@B.C", password: "correct-horse" })).status).toBe(200);
    expect((await request(app).post("/auth/login").send({ email: "a@b.c", password: "wrong-pass" })).status).toBe(401);
  });

  it("gives the same error for unknown emails", async () => {
    db.user.findFirst.mockResolvedValue(null);
    const res = await request(app).post("/auth/login").send({ email: "x@y.z", password: "whatever1" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid email or password");
    expect((await request(app).post("/auth/login").send({})).status).toBe(400);
  });
});

describe("account", () => {
  it("returns the logged-in user's details and totals", async () => {
    const createdAt = new Date("2026-01-15T00:00:00Z");
    db.user.findUnique.mockResolvedValue({
      id: USER,
      email: "me@example.com",
      createdAt,
      _count: { applications: 12, resumes: 2, jobBoards: 1 },
    });
    const res = await authed(request(app).get("/auth/me"));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: USER,
      email: "me@example.com",
      createdAt: createdAt.toISOString(),
      stats: { applications: 12, resumes: 2, jobBoards: 1 },
    });
    expect(db.user.findUnique.mock.calls[0][0].where).toEqual({ id: USER });
    expect(res.body).not.toHaveProperty("passwordHash");
  });

  it("requires a login and a still-existing account", async () => {
    expect((await request(app).get("/auth/me")).status).toBe(401);
    db.user.findUnique.mockResolvedValue(null);
    expect((await authed(request(app).get("/auth/me"))).status).toBe(401);
  });

  it("changes the password when the current one is right", async () => {
    db.user.findUnique.mockResolvedValue({ id: USER, passwordHash: await bcrypt.hash("old-password", 4) });
    const res = await authed(request(app).post("/auth/password")).send({ currentPassword: "old-password", newPassword: "new-password" });
    expect(res.status).toBe(204);
    const { passwordHash } = db.user.update.mock.calls[0][0].data;
    expect(await bcrypt.compare("new-password", passwordHash)).toBe(true);
  });

  it.each([
    [{ currentPassword: "wrong-password", newPassword: "new-password" }, /incorrect/],
    [{ currentPassword: "old-password", newPassword: "short" }, /at least 8/],
    [{ newPassword: "new-password" }, /required/],
  ])("rejects bad password changes %j", async (body, message) => {
    db.user.findUnique.mockResolvedValue({ id: USER, passwordHash: await bcrypt.hash("old-password", 4) });
    const res = await authed(request(app).post("/auth/password")).send(body);
    expect(res.status).toBe(400); // never 401, which would log the user out
    expect(res.body.error).toMatch(message);
    expect(db.user.update).not.toHaveBeenCalled();
  });
});

describe("applications", () => {
  it("lists applications with an interview-chance estimate", async () => {
    db.application.findMany
      .mockResolvedValueOnce([application(), application({ id: "app-2", status: "interview" })])
      .mockResolvedValueOnce([application(), application({ id: "app-2", status: "interview" })]);
    db.resume.findMany.mockResolvedValue([{ id: "r1", text: RESUME_TEXT }]);

    const res = await authed(request(app).get("/applications"));

    expect(res.status).toBe(200);
    expect(res.body[0].interviewChance).toMatchObject({ state: "estimate" });
    expect(res.body[1].interviewChance).toEqual({ state: "reached" });
  });

  it("creates an application scored against the chosen resume", async () => {
    db.resume.findFirst.mockResolvedValue({ text: RESUME_TEXT });
    db.application.create.mockImplementation(async ({ data }) => ({ id: "new", ...data }));

    const res = await authed(request(app).post("/applications")).send({
      company: " Acme ",
      role: "Intern",
      jobUrl: "acme.com/jobs/1",
      jobDescription: JD,
      resumeId: "r1",
    });

    expect(res.status).toBe(201);
    const data = db.application.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ company: "Acme", jobUrl: "https://acme.com/jobs/1", userId: USER, matchScore: 60 });
    expect(data.matchedKeywords).toEqual(["Python", "React", "TypeScript"]);
    expect(data.missingKeywords).toEqual(["Go", "Kubernetes"]);
  });

  it.each([
    [{ role: "Intern" }, /company is required/],
    [{ company: "A", role: "B", status: "hired" }, /status must be one of/],
    [{ company: "A", role: "B", jobUrl: "javascript:alert(1)" }, /valid http/],
    [{ company: "A", role: "B", deadline: "not a date" }, /valid date/],
    [{ company: "A", role: "B", appliedAt: null }, /cannot be empty/],
    [{ company: "A".repeat(201), role: "B" }, /at most 200/],
    [{ company: 5, role: "B" }, /must be a string/],
  ])("validates %j", async (body, message) => {
    const res = await authed(request(app).post("/applications")).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });

  it("rejects another user's resume", async () => {
    db.resume.findFirst.mockResolvedValue(null);
    const res = await authed(request(app).post("/applications")).send({ company: "A", role: "B", resumeId: "theirs" });
    expect(res.status).toBe(400);
  });

  it("returns one application with its details, or 404", async () => {
    db.application.findFirst.mockResolvedValueOnce(application()).mockResolvedValueOnce(null);
    expect((await authed(request(app).get("/applications/app-1"))).body.id).toBe("app-1");
    expect((await authed(request(app).get("/applications/other"))).status).toBe(404);
    expect(db.application.findFirst.mock.calls[0][0].where).toEqual({ id: "app-1", userId: USER });
  });

  it("records status changes in the history", async () => {
    db.application.findFirst.mockResolvedValue(application());
    db.application.update.mockResolvedValue(application({ status: "interview" }));
    db.statusHistory.create.mockResolvedValue({});

    await authed(request(app).patch("/applications/app-1")).send({ status: "interview" }).expect(200);
    expect(db.statusHistory.create).toHaveBeenCalledWith({
      data: { applicationId: "app-1", oldStatus: "applied", newStatus: "interview" },
    });

    db.statusHistory.create.mockClear();
    await authed(request(app).patch("/applications/app-1")).send({ status: "applied", location: "Remote" }).expect(200);
    expect(db.statusHistory.create).not.toHaveBeenCalled();
  });

  it("re-scores when the job description changes", async () => {
    db.application.findFirst.mockResolvedValue(application());
    db.resume.findFirst.mockResolvedValue({ text: RESUME_TEXT });
    db.application.update.mockResolvedValue(application());

    await authed(request(app).patch("/applications/app-1")).send({ jobDescription: "Python, React, TypeScript, AWS." }).expect(200);
    expect(db.application.update.mock.calls[0][0].data.matchScore).toBe(100);

    await authed(request(app).patch("/applications/app-1")).send({ resumeId: null }).expect(200);
    expect(db.application.update.mock.calls[1][0].data).toMatchObject({ resumeId: null, matchScore: null });
  });

  it("re-scores every application on request", async () => {
    db.application.findMany.mockResolvedValue([{ id: "a", resumeId: "r1", jobDescription: JD }, { id: "b", resumeId: "r1", jobDescription: null }]);
    db.resume.findFirst.mockResolvedValue({ text: RESUME_TEXT });
    const res = await authed(request(app).post("/applications/rescore"));
    expect(res.body).toEqual({ rescored: 2 });
    expect(db.application.update).toHaveBeenCalledTimes(2);
  });

  it("explains the prediction for one application", async () => {
    db.application.findMany.mockResolvedValue([application()]);
    db.resume.findMany.mockResolvedValue([{ id: "r1", text: RESUME_TEXT }]);
    const res = await authed(request(app).get("/applications/app-1/prediction"));
    expect(res.body).toMatchObject({ state: "estimate", basis: { hasResume: true, hasDescription: true } });
    expect((await authed(request(app).get("/applications/missing/prediction"))).status).toBe(404);
  });

  it("deletes only the user's own applications", async () => {
    db.application.findFirst.mockResolvedValueOnce(application()).mockResolvedValueOnce(null);
    expect((await authed(request(app).delete("/applications/app-1"))).status).toBe(204);
    expect((await authed(request(app).delete("/applications/other"))).status).toBe(404);
    expect(db.application.delete).toHaveBeenCalledTimes(1);
  });

  it("404s edits to applications the user doesn't own", async () => {
    db.application.findFirst.mockResolvedValue(null);
    expect((await authed(request(app).patch("/applications/other")).send({ status: "offer" })).status).toBe(404);
  });
});

describe("contacts and notes", () => {
  it("adds a contact to the user's application", async () => {
    db.application.findFirst.mockResolvedValue(application());
    db.contact.create.mockImplementation(async ({ data }) => ({ id: "c1", ...data }));
    const res = await authed(request(app).post("/applications/app-1/contacts")).send({
      name: "Sam",
      relationship: "referral",
      linkedinUrl: "linkedin.com/in/sam",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ applicationId: "app-1", linkedinUrl: "https://linkedin.com/in/sam", email: null });
  });

  it("validates contacts and checks ownership", async () => {
    db.application.findFirst.mockResolvedValueOnce(application()).mockResolvedValueOnce(null);
    expect((await authed(request(app).post("/applications/app-1/contacts")).send({ name: "Sam" })).status).toBe(400);
    expect((await authed(request(app).post("/applications/other/contacts")).send({ name: "Sam", relationship: "x" })).status).toBe(404);
  });

  it("deletes contacts only through the user's applications", async () => {
    db.contact.findFirst.mockResolvedValueOnce({ id: "c1" }).mockResolvedValueOnce(null);
    expect((await authed(request(app).delete("/contacts/c1"))).status).toBe(204);
    expect((await authed(request(app).delete("/contacts/c2"))).status).toBe(404);
    expect(db.contact.findFirst.mock.calls[0][0].where).toEqual({ id: "c1", application: { userId: USER } });
  });

  it("adds and deletes notes", async () => {
    db.application.findFirst.mockResolvedValueOnce(application()).mockResolvedValueOnce(null);
    db.note.create.mockImplementation(async ({ data }) => ({ id: "n1", ...data }));
    expect((await authed(request(app).post("/applications/app-1/notes")).send({ content: "  Prep  " })).body.content).toBe("Prep");
    expect((await authed(request(app).post("/applications/other/notes")).send({ content: "x" })).status).toBe(404);

    db.note.findFirst.mockResolvedValueOnce({ id: "n1" }).mockResolvedValueOnce(null);
    expect((await authed(request(app).delete("/notes/n1"))).status).toBe(204);
    expect((await authed(request(app).delete("/notes/n2"))).status).toBe(404);
  });

  it("requires note content", async () => {
    db.application.findFirst.mockResolvedValue(application());
    expect((await authed(request(app).post("/applications/app-1/notes")).send({ content: "   " })).status).toBe(400);
  });
});

describe("resumes", () => {
  const upload = (body: object) => authed(request(app).post("/resumes")).send(body);
  const pdf = readFileSync(join(__dirname, "fixtures", "resume.pdf")).toString("base64");

  it("lists resumes with usage stats", async () => {
    db.resume.findMany.mockResolvedValue([{ id: "r1", name: "Main", createdAt: new Date() }, { id: "r2", name: "Old", createdAt: new Date() }]);
    db.application.groupBy.mockResolvedValue([{ resumeId: "r1", _count: { _all: 3 }, _avg: { matchScore: 71.6 } }]);
    const res = await authed(request(app).get("/resumes"));
    expect(res.body.map((r: { applicationCount: number; averageMatch: number | null }) => [r.applicationCount, r.averageMatch])).toEqual([
      [3, 72],
      [0, null],
    ]);
  });

  it("uploads a PDF and names it after the file", async () => {
    db.resume.findUnique.mockResolvedValue(null);
    db.resume.create.mockImplementation(async ({ data }) => ({ id: "r1", name: data.name, createdAt: new Date() }));
    const res = await upload({ fileName: "Jane Doe Resume.pdf", data: pdf });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Jane Doe Resume");
    expect(db.resume.create.mock.calls[0][0].data.text).toContain("Software Engineer Intern");
  });

  it("returns the existing resume for a duplicate upload", async () => {
    db.resume.findUnique.mockResolvedValue({ id: "r1", name: "Main", createdAt: new Date() });
    const res = await upload({ fileName: "copy.pdf", data: pdf });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "r1", duplicate: true });
    expect(db.resume.create).not.toHaveBeenCalled();
  });

  it("validates uploads", async () => {
    expect((await upload({ fileName: "a.pdf" })).status).toBe(400);
    expect((await upload({ data: pdf })).status).toBe(400);
    expect((await upload({ fileName: "a.exe", data: pdf })).body.error).toMatch(/PDF, DOCX, or TXT/);
  });

  it("gets, renames and deletes resumes the user owns", async () => {
    db.resume.findFirst.mockResolvedValueOnce({ id: "r1", name: "Main", text: "..." }).mockResolvedValueOnce(null);
    expect((await authed(request(app).get("/resumes/r1"))).status).toBe(200);
    expect((await authed(request(app).get("/resumes/x"))).status).toBe(404);

    db.resume.findFirst.mockResolvedValueOnce({ id: "r1" }).mockResolvedValueOnce(null);
    db.resume.update.mockResolvedValue({ id: "r1", name: "New" });
    expect((await authed(request(app).patch("/resumes/r1")).send({ name: "New" })).body.name).toBe("New");
    expect((await authed(request(app).patch("/resumes/x")).send({ name: "New" })).status).toBe(404);

    db.resume.findFirst.mockResolvedValueOnce({ id: "r1" }).mockResolvedValueOnce(null);
    expect((await authed(request(app).delete("/resumes/r1"))).status).toBe(204);
    // Applications that used it keep existing but lose their match.
    expect(db.application.updateMany).toHaveBeenCalledWith({
      where: { resumeId: "r1" },
      data: { resumeId: null, matchScore: null, matchedKeywords: [], missingKeywords: [] },
    });
    expect((await authed(request(app).delete("/resumes/x"))).status).toBe(404);
  });
});
