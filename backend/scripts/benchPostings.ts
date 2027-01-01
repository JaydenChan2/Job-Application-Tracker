// How long suggestions wait for postings after a server restart (cold) and
// afterwards (warm). Reads DATABASE_URL, so run the worker first to fill it.
// Usage: npm run bench:postings
import "dotenv/config";
import { DEFAULT_BOARDS, loadPostings } from "../src/lib/jobBoards";
import { prisma } from "../src/lib/prisma";

(async () => {
  await prisma.$connect();
  const start = performance.now();
  const { postings, boards } = await loadPostings(DEFAULT_BOARDS);
  const coldMs = performance.now() - start;

  const samples: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    await loadPostings(DEFAULT_BOARDS);
    samples.push(performance.now() - t);
  }
  samples.sort((a, b) => a - b);

  console.log(`  Boards scanned  ${boards.filter((b) => b.state === "ready").length} of ${boards.length}`);
  console.log(`  Postings        ${postings.length.toLocaleString()}`);
  console.log(`  Cold load       ${coldMs.toFixed(0)} ms`);
  console.log(`  Warm load       median ${samples[10].toFixed(1)} ms`);
  await prisma.$disconnect();
})();
