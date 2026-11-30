import cors from "cors";
import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import applicationsRouter from "./routes/applications";
import authRouter from "./routes/auth";
import contactsRouter from "./routes/contacts";
import jobsRouter from "./routes/jobs";
import notesRouter from "./routes/notes";
import resumesRouter from "./routes/resumes";
import { ValidationError } from "./lib/validate";
import { warmDefaultBoards } from "./lib/jobBoards";

for (const name of ["DATABASE_URL", "JWT_SECRET"]) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

// FRONTEND_URL may be a comma-separated list, e.g.
// "https://my-app.vercel.app,http://localhost:3000". Trailing slashes are
// ignored because browsers never send them in the Origin header.
const allowedOrigins = (process.env.FRONTEND_URL ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header (curl, health checks) are allowed.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      console.warn(`CORS blocked request from origin ${origin}. Allowed: ${allowedOrigins.join(", ")}`);
      callback(null, false);
    },
  })
);
// Resume uploads carry a base64 file (up to 5 MB, ~6.7 MB encoded); everything else stays small.
app.use("/resumes", express.json({ limit: "8mb" }));
app.use(express.json({ limit: "200kb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRouter);
app.use("/applications", applicationsRouter);
app.use("/resumes", resumesRouter);
app.use("/jobs", jobsRouter);
app.use("/", contactsRouter);
app.use("/", notesRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ValidationError) {
    return res.status(400).json({ error: err.message });
  }
  // Client errors raised by middleware (e.g. malformed JSON body) carry a 4xx status.
  const status = (err as { status?: number })?.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return res.status(status).json({ error: "Invalid request" });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`Backend listening on port ${port}`);
  // Pre-load job postings so the first suggestions request is fast.
  if (process.env.WARM_JOB_BOARDS !== "false") warmDefaultBoards();
});
