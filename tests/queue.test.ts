import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { afterAll, describe, expect, it } from "vitest";
import { loadScriptFile } from "../src/cli/loadScript";
import { checkScript, duplicateProblems, evidenceProblems, linesNotIn, queuedScripts, scriptProblems } from "../src/queue/check";
import { evidenceSchema, loadEvidence, outcomeProblems, type Evidence } from "../src/queue/evidence";
import { runEvidence } from "../src/queue/runEvidence";
import { queueTable } from "../src/queue/table";
import { coveredTopics, nextNumber, topicsInLog } from "../src/queue/topics";
import { audioTags } from "../src/schema/audioTags";
import type { Script } from "../src/schema/script";

const FIXTURES = join("tests", "fixtures", "queue");
const EVIDENCE = join(FIXTURES, "evidence");
const BUG = join(EVIDENCE, "901-ai-bug-search-race");
const BUG_SCRIPT = join(FIXTURES, "scripts", "901-ai-bug-search-race.yaml");

const load = (): Script => {
  const r = loadScriptFile(BUG_SCRIPT);
  if (!r.success) throw new Error(r.errors.join("\n"));
  return r.data;
};
const evidence = (dir = BUG): Evidence => loadEvidence(dir).data!;
const browserAvailable = !!process.env.UI_BROWSER_EXECUTABLE || existsSync(chromium.executablePath());
const tmp = mkdtempSync(join(tmpdir(), "queue-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("every script in scripts/queue/", () => {
  const files = queuedScripts();
  const { topics } = coveredTopics();
  it.runIf(files.length > 0).each(files)("%s passes the queue gate", (path) => {
    expect(checkScript(path, topics).problems).toEqual([]);
  });

  it("every evidence folder belongs to a script", () => {
    const slugs = new Set(topics.map((t) => t.slug));
    const orphans = readdirSync(join("scripts", "evidence"), { withFileTypes: true }).filter((d) => d.isDirectory() && !slugs.has(d.name));
    expect(orphans.map((d) => d.name)).toEqual([]);
  });
});

describe("queue gate", () => {
  it("passes a script whose claims are all in its evidence", () => {
    expect(checkScript(BUG_SCRIPT, [], EVIDENCE).problems).toEqual([]);
  });

  const change = (edit: (s: Script) => void): string => {
    const s = structuredClone(load());
    edit(s);
    return scriptProblems(s, "ai-bug").join("\n");
  };
  const scene = (s: Script, i: number) => s.scenes[i]!;

  it("allows no audio tags, but keeps pause markers", () => {
    expect(change((s) => (scene(s, 2).narration = scene(s, 2).narration.replace("[pause:600]", "[pause:600] [excited]")))).toMatch(/audio tags \(\[excited\]\)/);
    expect(scene(load(), 2).narration).toContain("[pause:600]");
    expect(change(() => {})).toBe("");
  });

  it("no unpublished script uses audio tags", () => {
    for (const f of readdirSync("scripts").filter((n) => n.endsWith(".yaml"))) {
      const r = loadScriptFile(join("scripts", f));
      if (!r.success) throw new Error(r.errors.join("\n"));
      expect(r.data.scenes.flatMap((x) => audioTags(x.narration)), f).toEqual([]);
    }
  });

  it("requires a loop ending, eleven_v4 and the length limit", () => {
    expect(change((s) => (scene(s, 3).narration = "Mark old requests stale in the cleanup, so they are ignored."))).toMatch(/finished sentence/);
    expect(change((s) => (s.style = { ...s.style!, ttsModel: "eleven_v3" }))).toMatch(/eleven_v4/);
    const long = (s: Script) => (scene(s, 3).narration = `${"This sentence adds more words, and then a few more. ".repeat(7)}Skip it, and that's why`);
    expect(change(long)).toMatch(/keep it to 30s/);
    const s = structuredClone(load());
    long(s);
    expect(scriptProblems(s, "ai-tool-drop").join("\n")).toMatch(/keep it to 40s/);
  });

  it("turns lint warnings into errors", () => {
    expect(change((s) => (scene(s, 0).narration = "My search box suddenly showed me some very old results."))).toMatch(/first sentence is 10 words/);
  });

  it("rejects on-screen code and prompts that are not in the evidence", () => {
    const s = structuredClone(load());
    const code = s.scenes[1]!;
    if (code.type === "code") code.code = "fetch('/invented');";
    s.scenes.push({ type: "prompt", prompt: "Build something else.", narration: "x" });
    expect(evidenceProblems(s, evidence(), BUG).join("\n")).toMatch(/invented.*is not in generated\.tsx[\s\S]*not a prompt that was sent/);
    expect(linesNotIn("a(\n  b)\n// ...", ["a(\nb)"])).toEqual([]);
  });

  it("rejects evidence edited after its tests ran, or never run", () => {
    const dir = join(tmp, "901-ai-bug-search-race");
    cpSync(BUG, dir, { recursive: true });
    writeFileSync(join(dir, "generated.tsx"), `${readFileSync(join(dir, "generated.tsx"), "utf8")}\n// edited\n`);
    expect(evidenceProblems(load(), evidence(dir), dir).join("\n")).toMatch(/generated\.tsx changed after the tests ran/);
    rmSync(join(dir, "result.json"));
    expect(evidenceProblems(load(), evidence(dir), dir).join("\n")).toMatch(/result\.json is missing/);
  });

  it("holds tool drops to recent releases, sourced prices and no hype", () => {
    const dir = join(EVIDENCE, "904-ai-tool-drop-sample");
    const drop = evidence(dir) as Extract<Evidence, { series: "ai-tool-drop" }>;
    const s = structuredClone(load());
    const say = (text: string, e: Evidence = drop) => {
      s.scenes = [{ type: "title", heading: "x", narration: text }];
      return evidenceProblems(s, e, dir).join("\n");
    };
    expect(say("The new check command reads your files.")).toBe("");
    expect(say("This is a game changer.")).toMatch(/hype/);
    expect(say("It costs $20 per month.")).toMatch(/official pricing page/);
    expect(say("I asked an AI for a form.")).toMatch(/no prompt and output/);
    expect(say("It works.", { ...drop, releasedOn: "2026-11-01" })).toMatch(/last 30 days/);
    expect(evidenceSchema.safeParse({ ...drop, sources: [] }).success).toBe(false);
  });
});

describe("evidence runs", () => {
  it("records a bug the test caught, and refuses code with no bug", { timeout: 60_000 }, async () => {
    const [bug, none] = await Promise.all([runEvidence(BUG, { write: false }), runEvidence(join(EVIDENCE, "903-no-bug"), { write: false })]);
    expect(bug.problems).toEqual([]);
    expect(bug.result.before.map((t) => t.status)).toEqual(["passed", "failed"]);
    expect(bug.result.before[1]!.message).toContain("Redis");
    expect(bug.result.after.every((t) => t.status === "passed")).toBe(true);
    expect(none.problems.join("\n")).toMatch(/no bug was found/);
  });

  it.skipIf(!browserAvailable)("runs browser tests against the code in Chromium", { timeout: 60_000 }, async () => {
    const { result, problems } = await runEvidence(join(EVIDENCE, "902-ai-build-dialog-focus"), { write: false });
    expect(problems).toEqual([]);
    expect(result.before.find((t) => t.status === "failed")!.name).toBe("never tabs to the page behind it");
  });

  it("does not take a broken test setup for a bug", () => {
    const failed = { name: "a", status: "failed" as const };
    expect(outcomeProblems({ before: [failed], after: [{ name: "a", status: "passed" }] }).join("\n")).toMatch(/every test fails/);
  });
});

describe("topics", () => {
  it("reads a publish log in any of the likely layouts", () => {
    const slugs = (log: unknown) => topicsInLog(log, "publish-log.json").map((t) => t.slug);
    expect(slugs([{ slug: "50-a", title: "A" }])).toEqual(["50-a"]);
    expect(slugs({ videos: [{ script: "scripts/50-a.yaml" }] })).toEqual(["50-a"]);
    expect(slugs({ "50-a": { youtube: { id: "x" } } })).toEqual(["50-a"]);
    expect(slugs({ published: ["scripts/50-a.yaml"] })).toEqual(["50-a"]);
  });

  it("flags a repeated topic under a new number, and continues the numbering", () => {
    const topics = [{ slug: "52-ai-bug-delete", title: "", from: "scripts" }];
    expect(duplicateProblems("71-ai-bug-delete", topics)[0]).toMatch(/already covered by 52-ai-bug-delete/);
    expect(duplicateProblems("71-ai-bug-other", topics)).toEqual([]);
    expect(nextNumber(topics)).toBe(53);
  });
});

it("makes the pull request table", () => {
  const table = queueTable([checkScript(BUG_SCRIPT, [], EVIDENCE)], (p) => `https://x/${p}`);
  expect(table).toMatch(/AI wrote this bug \| My search showed old results\. \| \d+\.\ds .* own test \| \[prompt, code, test result\]\(https:\/\/x\/scripts\/evidence\/901-ai-bug-search-race\)/);
});

describe("drafting stays manual and free", () => {
  const dir = join(".github", "workflows");
  const workflows = existsSync(dir) ? readdirSync(dir) : [];
  it("no workflow drafts scripts or calls the Anthropic API", () => {
    expect(workflows).not.toContain("draft-scripts.yml");
    for (const f of workflows) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/anthropic|claude-code-action|CLAUDE_CODE_OAUTH/i);
    expect(readFileSync("package.json", "utf8")).not.toMatch(/@anthropic-ai/);
  });
});
