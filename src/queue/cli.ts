import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { checkScript, queuedScripts } from "./check";
import { evidenceDir } from "./evidence";
import { runEvidence } from "./runEvidence";
import { queueTable } from "./table";
import { coveredTopics, nextNumber, PUBLISH_LOG_PATHS } from "./topics";

const usage = `Usage:
  pnpm queue topics                          Topics already covered, and the next free script number
  pnpm queue evidence <slug>                 Run the evidence test on the AI's code (must fail) and the fix (must pass), write result.json
  pnpm queue check [<slug> ...]              Check queued scripts (all by default). Any problem is an error
  pnpm queue table --repo <owner/name> [<slug> ...]   Markdown table for the pull request, linked to the current commit`;

const pick = (slugs: readonly string[]) => {
  const paths = queuedScripts();
  const unknown = slugs.filter((s) => !paths.some((p) => p.endsWith(`/${s}.yaml`)));
  if (unknown.length > 0) throw new Error(`not in scripts/queue/: ${unknown.join(", ")}`);
  const { topics } = coveredTopics();
  return paths.filter((p) => slugs.length === 0 || slugs.some((s) => p.endsWith(`/${s}.yaml`))).map((p) => checkScript(p, topics));
};

const main = async (): Promise<number> => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { repo: { type: "string" }, help: { type: "boolean" } } });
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
