import cors from "cors";
import "dotenv/config";
import express from "express";
import applicationsRouter from "./routes/applications";
import authRouter from "./routes/auth";
import contactsRouter from "./routes/contacts";
import notesRouter from "./routes/notes";

const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL ?? "http://localhost:3000" }));
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRouter);
app.use("/applications", applicationsRouter);
app.use("/", contactsRouter);
app.use("/", notesRouter);

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});
