import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * Evidence behind a queued script: scripts/evidence/<slug>/evidence.json plus
 * the files it names. It is what makes "I asked an AI to build X" true and
 * what a reviewer reads before merging. Node only.
 */

export const ARCHIVE_DIR = "scripts/archive";
export const QUEUE_DIR = join("scripts", "queue");
export const EVIDENCE_DIR = join("scripts", "evidence");
export const RESULT_FILE = "result.json";

export const seriesNames = ["ai-bug", "ai-build", "ai-tool-drop"] as const;
export type Series = (typeof seriesNames)[number];
export const seriesLabels: Record<Series, string> = {
  "ai-bug": "AI wrote this bug",
  "ai-build": "Build it with AI",
  "ai-tool-drop": "AI tool drop",
};

/** A tool drop covers something released or updated at most this many days before it was drafted. */
export const TOOL_DROP_MAX_AGE_DAYS = 30;

const fileName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "must be a file name inside the evidence folder");
const isoDate = z.iso.date();

export const sourceSchema = z.strictObject({
  /** The factual claim the script makes, in one sentence. */
  claim: z.string().min(1),
  url: z.url({ protocol: /^https$/ }),
  kind: z.enum(["docs", "changelog", "release-notes", "pricing"]),
  /** The words on that page that support the claim, copied exactly. */
  quote: z.string().min(1),
  checkedOn: isoDate,
});

const common = {
  /** One line, used to avoid covering the same thing twice. */
  topic: z.string().min(1),
  draftedOn: isoDate,
};

/** Code an AI wrote, and one test file that fails on `before` and passes on `after`. */
const experiment = {
  /** Prompt files, exactly as sent. For vague vs specific: the vague one first. */
  prompts: z.array(fileName).min(1).max(2),
  /** Untouched AI output the test fails on. */
  before: fileName,
  /** The fixed version, or the output of the specific prompt. */
  after: fileName,
  tests: fileName.regex(/\.test\.tsx?$/, "must be a .test.ts or .test.tsx file"),
  sources: z.array(sourceSchema).default([]),
};

export const evidenceSchema = z.discriminatedUnion("series", [
  z.strictObject({ series: z.literal("ai-bug"), ...common, ...experiment }),
  z.strictObject({ series: z.literal("ai-build"), ...common, ...experiment }),
  z.strictObject({
    series: z.literal("ai-tool-drop"),
    ...common,
    tool: z.string().min(1),
    releasedOn: isoDate,
    sources: z.array(sourceSchema).min(1),
  }),
]);
export type Evidence = z.infer<typeof evidenceSchema>;
export type Experiment = Extract<Evidence, { before: string }>;

export const isExperiment = (e: Evidence): e is Experiment => e.series !== "ai-tool-drop";

const testOutcome = z.strictObject({ name: z.string(), status: z.enum(["passed", "failed"]), message: z.string().optional() });
export type TestOutcome = z.infer<typeof testOutcome>;

/** Written by `pnpm queue evidence`, never by hand. The hashes tie it to the files it tested. */
export const resultSchema = z.strictObject({
  before: z.array(testOutcome),
  after: z.array(testOutcome),
  hashes: z.record(z.string(), z.string()),
});
export type EvidenceResult = z.infer<typeof resultSchema>;

export const evidenceDir = (slug: string, root = EVIDENCE_DIR): string => join(root, slug);

export const hashFile = (path: string): string => createHash("sha256").update(readFileSync(path)).digest("hex");

const issues = (error: z.ZodError): string[] => error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);

const readJson = <T>(path: string, schema: z.ZodType<T>): { data?: T; errors: string[] } => {
  if (!existsSync(path)) return { errors: [`${path} is missing`] };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    return { errors: [`${path} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const r = schema.safeParse(raw);
  return r.success ? { data: r.data, errors: [] } : { errors: issues(r.error).map((e) => `${path}: ${e}`) };
};

export const loadEvidence = (dir: string) => readJson(join(dir, "evidence.json"), evidenceSchema);
export const loadResult = (dir: string) => readJson(join(dir, RESULT_FILE), resultSchema);

/** The files a result covers. */
export const testedFiles = (e: Experiment): string[] => [...e.prompts, e.before, e.after, e.tests];

/** What is wrong with a before/after test run. Empty when the test really caught something. */
export const outcomeProblems = ({ before, after }: Pick<EvidenceResult, "before" | "after">): string[] => {
  const problems: string[] = [];
  const names = (o: readonly TestOutcome[]) => o.map((t) => t.name).sort().join("\n");
  if (!before.some((t) => t.status === "failed")) problems.push("no test fails on the AI's code: no bug was found, so drop this idea");
  if (!before.some((t) => t.status === "passed")) {
    problems.push("every test fails on the AI's code: add a test of the basic behaviour that passes, so a broken test setup cannot look like a bug");
  }
  const stillFailing = after.filter((t) => t.status === "failed").map((t) => t.name);
  if (stillFailing.length > 0) problems.push(`still fails on the fixed code: ${stillFailing.join("; ")}`);
  if (names(before) !== names(after)) problems.push("the two runs did not run the same tests");
  return problems;
};

/** Text of every file in an evidence folder that on-screen code may come from. */
export const evidenceTexts = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== "evidence.json" && f.name !== RESULT_FILE)
    .map((f) => readFileSync(join(dir, f.name), "utf8"));
