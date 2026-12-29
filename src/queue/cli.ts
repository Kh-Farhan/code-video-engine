import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadMetadataConfig } from "../metadata";
import { isTtsProviderName, ttsProviderNames } from "../tts";
import { alreadyRendered, batchPage, BATCH_PAGE, fetchDefaultBranch, mergeState, narrationCharacters, renderQueued, voicedLength, type BatchItem } from "./batch";
import { checkScript, queuedScripts } from "./check";
import { evidenceDir } from "./evidence";
import { runEvidence } from "./runEvidence";
import { markPublished, publishPlatforms, PUBLISH_LOG, readPublishLog } from "./publishLog";
import { writeInstagramVideo } from "./instagramVideo";
import { planPosts, POSTS_FILE } from "./posts";
import { queueTable } from "./table";
import { coveredTopics, nextNumber, PUBLISH_LOG_PATHS } from "./topics";

const usage = `Usage:
  pnpm queue topics                          Topics already covered, and the next free script number
  pnpm queue evidence <slug>                 Run the evidence test on the AI's code (must fail) and the fix (must pass), write result.json
  pnpm queue check [<slug> ...]              Check queued scripts (all by default). Any problem is an error
  pnpm queue table --repo <owner/name> [<slug> ...]   Markdown table for the pull request, linked to the current commit
  pnpm queue batch [<slug> ...] [--yes]      Show what the week's batch would render and how many characters it would voice.
                                             --yes renders it: ElevenLabs credits are spent. --provider mock is silent and free.
                                             --force renders again what is already rendered. --browser-executable <path> as in render
  pnpm queue posts [<slug> ...] --from YYYY-MM-DD --at HH:MM --tz <Area/City>
                                             Plan one post a day from the rendered videos, into ${POSTS_FILE}. Posts nothing: /post-week does
  pnpm queue published <slug> [--on YYYY-MM-DD] [--youtube <url>] [--instagram <url>] [--tiktok <url>]
                                             Add the video to ${PUBLISH_LOG} and move its script to the archive`;

const pick = (slugs: readonly string[]) => {
  const paths = queuedScripts();
  const unknown = slugs.filter((s) => !paths.some((p) => p.endsWith(`/${s}.yaml`)));
  if (unknown.length > 0) throw new Error(`not in scripts/queue/: ${unknown.join(", ")}`);
  const { topics } = coveredTopics();
  return paths.filter((p) => slugs.length === 0 || slugs.some((s) => p.endsWith(`/${s}.yaml`))).map((p) => checkScript(p, topics));
};

type BatchOptions = { yes?: boolean; force?: boolean; provider?: string; "browser-executable"?: string };

const batch = async (slugs: readonly string[], options: BatchOptions): Promise<number> => {
  const provider = options.provider ?? "elevenlabs";
  if (!isTtsProviderName(provider)) throw new Error(`Unknown provider "${provider}". Use one of: ${ttsProviderNames.join(", ")}.`);
  if (!fetchDefaultBranch()) console.log("Could not reach GitHub: using the last known state of main.");
  const published = new Set(readPublishLog().videos.map((v) => v.slug));
  const entries = pick(slugs).filter((e) => !published.has(e.slug));
  const { changed, missing } = mergeState(entries.map((e) => e.slug));
  const notHere = missing.filter((s) => !published.has(s));
  if (notHere.length > 0) console.log(`Merged but not in this folder (run "git pull"): ${notHere.join(", ")}`);
  if (entries.length === 0) {
    console.log("Nothing to render: scripts/queue/ has no unpublished scripts.");
    return 0;
  }

  const blocked = entries.filter((e) => e.problems.length > 0 || changed.has(e.slug));
  for (const e of blocked) {
    console.error(`FAIL  ${e.slug}`);
    for (const p of e.problems) console.error(`      - ${p}`);
    for (const f of changed.get(e.slug) ?? []) console.error(`      - ${f} is not the version on main: merge it first, or run "git pull"`);
  }
  if (blocked.length > 0) {
    console.error("Nothing was rendered.");
    return 1;
  }

  const todo = entries.filter((e) => options.force || !alreadyRendered(e, provider));
  const characters = todo.reduce((n, e) => n + narrationCharacters(e.script!), 0);
  for (const e of entries) console.log(`${todo.includes(e) ? "render " : "done   "} ${e.slug}  ${narrationCharacters(e.script!)} characters`);
  if (todo.length > 0) {
    const cost = provider === "elevenlabs" ? `up to about ${characters} characters of ElevenLabs credits (lines already voiced on this computer are not billed again)` : `${provider} voice`;
    console.log(`\n${todo.length} to render, ${cost}.`);
    if (!options.yes) {
      console.log("Nothing was rendered. Add --yes to start.");
      return 0;
    }
  }

  const failed: string[] = [];
  for (const [i, e] of todo.entries()) {
    console.log(`\n[${i + 1}/${todo.length}] ${e.slug}`);
    const r = await renderQueued(e, { provider, ...(options["browser-executable"] ? { browserExecutable: options["browser-executable"] } : {}) });
    console.log(`  ${r.ok ? "rendered" : "FAILED"}, log: ${r.log}`);
    if (r.billedCharacters !== undefined) console.log(`  ${r.billedCharacters} characters billed`);
    if (!r.ok) failed.push(e.slug);
  }

  const items: BatchItem[] = entries
    .filter((e) => !failed.includes(e.slug))
    .map((e) => ({ slug: e.slug, title: e.script!.meta?.youtubeTitle ?? e.script!.title, silent: provider === "mock", ...voicedLength(e) }));
  mkdirSync(dirname(BATCH_PAGE), { recursive: true });
  writeFileSync(BATCH_PAGE, batchPage(items));
  console.log("");
  for (const v of items) for (const p of v.problems) console.log(`check ${v.slug}: ${p}`);
  if (failed.length > 0) console.error(`Failed: ${failed.join(", ")}. Run the same command again to retry only these.`);
  console.log(`Open ${BATCH_PAGE} to watch ${items.length} video(s) and copy the upload text.`);
  return failed.length > 0 ? 1 : 0;
};

const posts = async (slugs: readonly string[], schedule: { from: string; at: string; timeZone: string }): Promise<number> => {
  const published = new Set(readPublishLog().videos.map((v) => v.slug));
  const already = slugs.filter((s) => published.has(s));
  if (already.length > 0) throw new Error(`already in ${PUBLISH_LOG}: ${already.join(", ")}`);
  const entries = pick(slugs).filter((e) => !published.has(e.slug));
  const { changed } = mergeState(entries.map((e) => e.slug));
  const problems = entries.flatMap((e) => {
    if (e.problems.length > 0 || changed.has(e.slug)) return [`${e.slug}: not the checked version on main (see "pnpm queue batch")`];
    // Only the real voice: a silent or trial-voice render must never be posted.
    if (!alreadyRendered(e, "elevenlabs")) return [`${e.slug}: no ElevenLabs video of this version (run "pnpm queue batch --yes")`];
    return [];
  });
  if (problems.length > 0) throw new Error(`nothing planned:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  if (entries.length === 0) throw new Error("no unpublished scripts in scripts/queue/");
  // One at a time: each encode already uses every core.
  for (const e of entries) {
    if (await writeInstagramVideo(e.slug)) console.log(`made the Instagram copy of ${e.slug}, with cover.png as its first frame`);
  }
  const plan = planPosts(entries.map((e) => ({ slug: e.slug, script: e.script! })), schedule, loadMetadataConfig());
  writeFileSync(POSTS_FILE, `${JSON.stringify(plan, null, 2)}\n`);
  for (const p of plan) console.log(`${p.localTime}  ${p.slug}\n    ${p.youtube.title}`);
  for (const e of entries) for (const p of voicedLength(e).problems) console.log(`check ${e.slug}: ${p}`);
  console.log(`\n${plan.length} planned in ${POSTS_FILE}. Nothing was posted.`);
  return 0;
};

const main = async (): Promise<number> => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      repo: { type: "string" },
      help: { type: "boolean" },
      yes: { type: "boolean" },
      force: { type: "boolean" },
      provider: { type: "string" },
      "browser-executable": { type: "string" },
      on: { type: "string" },
      from: { type: "string" },
      at: { type: "string" },
      tz: { type: "string" },
      youtube: { type: "string" },
      instagram: { type: "string" },
      tiktok: { type: "string" },
    },
  });
  const [command, ...slugs] = positionals;
  if (command === "topics") {
    const { log, topics } = coveredTopics();
    console.log(log ? `Publish log: ${log}` : `No publish log (looked for ${PUBLISH_LOG_PATHS.join(", ")}): using the scripts in the repo only.`);
    for (const t of topics) console.log(`${t.slug}\t${t.title}\t(${t.from})`);
    console.log(`Next number: ${nextNumber(topics)}`);
    return 0;
  }
  if (command === "evidence" && slugs.length === 1) {
    const { result, problems } = await runEvidence(evidenceDir(slugs[0]!));
    for (const side of ["before", "after"] as const) {
      console.log(`\n${side}:`);
      for (const t of result[side]) console.log(`  ${t.status}  ${t.name}${t.message ? `\n    ${t.message.replace(/\n/g, "\n    ")}` : ""}`);
    }
    for (const p of problems) console.error(`\nProblem: ${p}`);
    console.log(problems.length === 0 ? "\nThe test caught a real bug. Wrote result.json." : "\nNo result.json written.");
    return problems.length === 0 ? 0 : 1;
  }
  if (command === "check") {
    const entries = pick(slugs);
    for (const e of entries) {
      console.log(`${e.problems.length === 0 ? "ok  " : "FAIL"}  ${e.slug}`);
      for (const p of e.problems) console.log(`      - ${p}`);
    }
    const bad = entries.filter((e) => e.problems.length > 0).length;
    console.log(`${entries.length} queued, ${bad} with problems`);
    return bad > 0 ? 1 : 0;
  }
  if (command === "batch" && !values.help) return batch(slugs, values);
  if (command === "posts" && values.from && values.at && values.tz) return posts(slugs, { from: values.from, at: values.at, timeZone: values.tz });
  if (command === "published" && slugs.length === 1) {
    const slug = slugs[0]!;
    const links = Object.fromEntries(publishPlatforms.flatMap((p) => (values[p] ? [[p, values[p]]] : [])));
    const { moved } = markPublished({ slug, links, ...(values.on ? { on: values.on } : {}) });
    console.log(`${slug} is in ${PUBLISH_LOG}${moved ? " and its script is in scripts/archive/" : ""}. Commit both so other sessions see it.`);
    return 0;
  }
  if (command === "table" && values.repo) {
    const entries = pick(slugs);
    const bad = entries.filter((e) => e.problems.length > 0).map((e) => e.slug);
    if (bad.length > 0) throw new Error(`fix these first (pnpm queue check): ${bad.join(", ")}`);
    const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    console.log(queueTable(entries, (p) => `https://github.com/${values.repo}/tree/${commit}/${p}`));
    return 0;
  }
  console.log(usage);
  return values.help ? 0 : 1;
};

main().then(
  (code) => (process.exitCode = code),
  (err: unknown) => {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  },
);
