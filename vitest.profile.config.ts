import { defineConfig } from "vitest/config";

/**
 * Profiling runs apart from the suite. It runs a real Pi over a long session and
 * reports timings, which is slow and machine-dependent: a report, not an assertion
 * a stranger's laptop should be blamed for.
 */
export default defineConfig({
  test: {
    include: ["test/**/*.profile.test.ts"],
    testTimeout: 300_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
});
