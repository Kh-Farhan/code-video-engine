import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { measuredTimeline } from "../cli/narrationLint";
import { pipelinePaths } from "../cli/paths";
import { stripNarrationMarkup } from "../schema/audioTags";
import { parseManifest } from "../schema/manifest";
import type { Script } from "../schema/script";
import { queueTiming, timingProblems, type QueueEntry } from "./check";
import { EVIDENCE_DIR, QUEUE_DIR } from "./evidence";

/** Page that links the week's videos to their upload kits. */
export const BATCH_PAGE = join("out", "batch.html");

const git = (root: string, args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const lines = (s: string) => s.split("\n").filter(Boolean);

/** Refresh the default branch from GitHub. False when that failed and the last known state is used. */
export const fetchDefaultBranch = (root = ".", branch = "main"): boolean => {
  try {
    git(root, ["fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
    return true;
  } catch {
    return false;
  }
};

export type MergeState = {
  /** Files per slug that differ from the default branch: not merged, or changed since. */
  changed: Map<string, string[]>;
  /** Merged scripts that this checkout does not have, usually because it is behind. */
  missing: string[];
};

/** Compare queued scripts and their evidence with the default branch: only merged work may be rendered as a batch. */
export const mergeState = (slugs: readonly string[], root = ".", ref = "origin/main"): MergeState => {
  try {
    git(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  } catch {
    throw new Error(`cannot find ${ref}, so there is no way to tell which scripts are merged: run "git fetch origin main"`);
  }
  const differing = [
    ...lines(git(root, ["diff", "--name-only", "--no-renames", ref, "--", QUEUE_DIR, EVIDENCE_DIR])),
    ...lines(git(root, ["ls-files", "--others", "--exclude-standard", "--", QUEUE_DIR, EVIDENCE_DIR])),
  ];
  const changed = new Map<string, string[]>();
  for (const slug of slugs) {
    const own = [...new Set(differing)].filter((f) => f === `${QUEUE_DIR}/${slug}.yaml` || f.startsWith(`${EVIDENCE_DIR}/${slug}/`));
    if (own.length > 0) changed.set(slug, own);
  }
  const missing = lines(git(root, ["ls-tree", "--name-only", ref, `${QUEUE_DIR}/`]))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => f.slice(QUEUE_DIR.length + 1, -".yaml".length))
    .filter((s) => !existsSync(join(root, QUEUE_DIR, `${s}.yaml`)));
  return { changed, missing };
};

/** Characters sent to the voice, about what a paid provider bills. */
export const narrationCharacters = (script: Pick<Script, "scenes">): number =>
  script.scenes.reduce((n, s) => n + stripNarrationMarkup(s.narration).length, 0);

const recordPath = (slug: string) => join(pipelinePaths(slug).outDir, "batch.json");
const recordFor = (path: string, provider: string) => ({ provider, script: createHash("sha256").update(readFileSync(path)).digest("hex") });

/** True when this exact script was already rendered with this voice provider, so a stopped batch can continue. */
export const alreadyRendered = ({ slug, path }: Pick<QueueEntry, "slug" | "path">, provider: string): boolean => {
  if (!existsSync(recordPath(slug)) || !existsSync(pipelinePaths(slug).video("short"))) return false;
  try {
    return JSON.stringify(JSON.parse(readFileSync(recordPath(slug), "utf8"))) === JSON.stringify(recordFor(path, provider));
  } catch {
    return false;
  }
};

export type RenderResult = { ok: boolean; log: string; billedCharacters?: number };

/** Run the normal render command for one script, with its output in out/<slug>/render.log. */
export const renderQueued = (
  { slug, path }: Pick<QueueEntry, "slug" | "path">,
  { provider, browserExecutable }: { provider: string; browserExecutable?: string },
): Promise<RenderResult> => {
  const log = join(pipelinePaths(slug).outDir, "render.log");
  mkdirSync(dirname(log), { recursive: true });
  // A render that stops halfway must not look finished.
  rmSync(recordPath(slug), { force: true });
  const args = ["src/cli/index.ts", "render", path, "--preset", "short", "--provider", provider];
  if (browserExecutable) args.push("--browser-executable", browserExecutable);
  return new Promise((resolve, reject) => {
    const out = createWriteStream(log);
    // execArgv carries tsx's loader, so this works without a shell on every platform.
    const child = spawn(process.execPath, [...process.execArgv, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on("error", reject);
    child.on("close", (code) =>
      out.end(() => {
        const ok = code === 0 && existsSync(pipelinePaths(slug).video("short"));
        if (ok) writeFileSync(recordPath(slug), JSON.stringify(recordFor(path, provider)));
        const billed = [...readFileSync(log, "utf8").matchAll(/(\d+) characters billed/g)].map((m) => Number(m[1]));
        resolve({ ok, log, ...(billed.length > 0 ? { billedCharacters: billed.reduce((a, b) => a + b, 0) } : {}) });
      }),
    );
  });
};

/** The queue's time limits, checked again on the real voice instead of the word count. */
export const voicedLength = ({ slug, script, evidence }: QueueEntry): { seconds?: number; problems: string[] } => {
  const path = pipelinePaths(slug).manifest;
  if (!script || !evidence || !existsSync(path)) return { problems: [] };
  const manifest = parseManifest(JSON.parse(readFileSync(path, "utf8")));
  const timeline = manifest.success ? measuredTimeline(script, manifest.data) : undefined;
  if (!timeline) return { problems: [] };
  // The last scene's frames already include the tail.
  const timing = queueTiming(script, timeline, 0);
  return { seconds: timing.total, problems: timingProblems(timing, evidence.series) };
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type BatchItem = { slug: string; title: string; silent: boolean; seconds?: number; problems: string[] };

/** One local page for the week: each video, what to check, and its upload kit. */
export const batchPage = (items: readonly BatchItem[]): string => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>This week's videos</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 72rem; padding: 0 1rem; }
  main { display: grid; gap: 2rem; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); }
  video { aspect-ratio: 9 / 16; background: #000; width: 100%; }
  h2 { font-size: 1.05rem; margin: 0.5rem 0; }
  .check { color: #a32017; }
</style>
<h1>This week's videos</h1>
<main>
${items
  .map(
    (v) => `<article>
<video controls preload="metadata" src="${escape(`${v.slug}/${v.slug}-short.mp4`)}"></video>
<h2>${escape(v.title)}</h2>
<p>${v.seconds === undefined ? "" : `${v.seconds.toFixed(1)}s. `}<a href="${escape(`${v.slug}/upload.html`)}">Upload kit</a></p>
${[...(v.silent ? ["Silent preview: do not publish"] : []), ...v.problems].map((p) => `<p class="check">${escape(p)}</p>`).join("\n")}
<p><code>pnpm queue published ${escape(v.slug)}</code></p>
</article>`,
  )
  .join("\n")}
</main>
</html>
`;
