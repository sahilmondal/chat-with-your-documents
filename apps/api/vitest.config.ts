import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 120000,
    hookTimeout: 60000,
    // DB tests share one PGlite instance via helpers; run files serially.
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    sequence: { shuffle: false },
  },
});
