import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    env: { JWT_SECRET: "test-secret", WARM_JOB_BOARDS: "false" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Server bootstrap and the Prisma client singleton aren't meaningful to unit test.
      exclude: ["src/index.ts", "src/lib/prisma.ts"],
      reporter: ["text", "json-summary"],
    },
  },
});
