import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    // Evidence tests are meant to fail on the AI's code; `pnpm queue evidence` runs them.
    exclude: [...configDefaults.exclude, "tests/fixtures/**"],
    environment: "node",
  },
});
