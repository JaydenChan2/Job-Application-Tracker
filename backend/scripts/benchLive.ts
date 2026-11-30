// Real end-to-end scan of the built-in company job boards (uses the network).
// Usage: npm run bench:live
import { DEFAULT_BOARDS, loadPostings } from "../src/lib/jobBoards";

(async () => {
  const start = performance.now();
  const cold = await loadPostings(DEFAULT_BOARDS, { maxWaitMs: 180_000 });
  const coldMs = performance.now() - start;

  const warmSamples: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    await loadPostings(DEFAULT_BOARDS);
    warmSamples.push(performance.now() - t);
  }
  warmSamples.sort((a, b) => a - b);

  const ready = cold.boards.filter((b) => b.state === "ready").length;
  const week = Date.now() - 7 * 86_400_000;
  console.log(`Live scan of ${DEFAULT_BOARDS.length} company job boards (Greenhouse, Lever, Ashby)\n`);
  console.log(`  Boards loaded           ${ready} of ${cold.boards.length}`);
  console.log(`  Postings (last 14 days) ${cold.postings.length.toLocaleString()}`);
  console.log(`  Postings (last 7 days)  ${cold.postings.filter((p) => p.postedAt.getTime() >= week).length.toLocaleString()}`);
  console.log(`  Cold scan               ${(coldMs / 1000).toFixed(1)} s`);
  console.log(`  Warm (cached) lookup    median ${warmSamples[10].toFixed(2)} ms`);
  console.log(`  Heap used               ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`);
  for (const b of cold.boards.filter((x) => x.state !== "ready")) console.log(`  ! ${b.name}: ${b.error ?? b.state}`);
  process.exit(0);
})();
