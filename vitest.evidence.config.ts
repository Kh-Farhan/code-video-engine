import { defineConfig } from "vitest/config";

/**
 * Runs one evidence test against one version of the code. Used only by
 * `pnpm queue evidence <slug>`, which sets both variables. `pnpm test` never
 * loads these tests: they are meant to fail on the AI's code.
 */
const subject = process.env.EVIDENCE_SUBJECT;
const test = process.env.EVIDENCE_TEST;
if (!subject || !test) throw new Error('Run evidence tests with "pnpm queue evidence <slug>"');

export default defineConfig({
  resolve: { alias: { "@subject": subject } },
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    include: [test],
    environment: "jsdom",
    // Testing Library unmounts between tests only when afterEach is global.
    globals: true,
  },
});
