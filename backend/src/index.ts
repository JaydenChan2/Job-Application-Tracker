import "dotenv/config";
import app from "./app";
import { warmPostings } from "./lib/jobBoards";

for (const name of ["DATABASE_URL", "JWT_SECRET"]) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`Backend listening on port ${port}`);
  // Analyze stored job postings so the first suggestions request is fast.
  if (process.env.WARM_JOB_BOARDS !== "false") void warmPostings();
});
