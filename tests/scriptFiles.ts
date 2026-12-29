import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Every unpublished script: scripts/ and scripts/queue/. Empty between batches, so tests must allow that. */
export const unpublishedScripts = (): string[] =>
  ["scripts", join("scripts", "queue")].flatMap((dir) =>
    existsSync(dir)
      ? readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => join(dir, f))
      : [],
  );
