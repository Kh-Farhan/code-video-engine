import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  hashFile,
  isExperiment,
  loadEvidence,
  outcomeProblems,
  RESULT_FILE,
  testedFiles,
  type EvidenceResult,
  type TestOutcome,
} from "./evidence";

/** Absolute path of the file `@subject` stands for in an evidence test. */
export const SUBJECT_ENV = "EVIDENCE_SUBJECT";
/** Absolute path of the test file to run. */
export const TEST_ENV = "EVIDENCE_TEST";

type VitestJson = {
  testResults: {
    message?: string;
    assertionResults: { fullName: string; status: string; failureMessages?: string[] | null }[];
  }[];
};

const ANSI = /\u001b\[[0-9;]*m/g;

/** Only the assertion, without the DOM dump or stack: stable across machines. */
const firstLines = (message: string): string =>
  message
    .replace(ANSI, "")
    .split("\n")
    .filter((l) => !/^\s+at /.test(l))
    .slice(0, 6)
    .join("\n")
    .trim();

/** Runs the evidence test with `@subject` pointing at `subject`. Throws when the tests could not run at all. */
const runTests = async (test: string, subject: string): Promise<TestOutcome[]> => {
  const tmp = await mkdtemp(join(tmpdir(), "evidence-"));
  const report = join(tmp, "report.json");
  try {
    let log = "";
    await new Promise<void>((done, fail) => {
      const child = spawn(
        process.execPath,
        [resolve("node_modules/vitest/vitest.mjs"), "run", "--config", "vitest.evidence.config.ts", "--reporter=json", `--outputFile=${report}`],
        { env: { ...process.env, [SUBJECT_ENV]: subject, [TEST_ENV]: test }, stdio: ["ignore", "pipe", "pipe"] },
      );
      child.stdout.on("data", (d: Buffer) => (log += d.toString()));
      child.stderr.on("data", (d: Buffer) => (log += d.toString()));
      child.on("error", fail);
      child.on("close", () => done());
    });
    if (!existsSync(report)) throw new Error(`vitest did not run:\n${log.trim()}`);
    const json = JSON.parse(await readFile(report, "utf8")) as VitestJson;
    const tests = json.testResults.flatMap((r) => r.assertionResults);
    if (tests.length === 0) {
      const why = json.testResults.map((r) => r.message).filter(Boolean).join("\n") || log.trim();
      throw new Error(`no test ran against ${subject}. This is a setup error, not a bug in the AI's code:\n${why}`);
    }
    return tests.map((t): TestOutcome => {
      if (t.status === "passed") return { name: t.fullName, status: "passed" };
      if (t.status === "failed") {
        return { name: t.fullName, status: "failed", message: firstLines((t.failureMessages ?? []).join("\n")) };
      }
      throw new Error(`test "${t.fullName}" is ${t.status}: evidence tests may not be skipped`);
    });
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
};

/** Runs an evidence folder's test on both versions and, when it proves a bug, writes result.json. */
export const runEvidence = async (
  dir: string,
  { write = true }: { write?: boolean } = {},
): Promise<{ result: EvidenceResult; problems: string[] }> => {
  const { data, errors } = loadEvidence(dir);
  if (!data) throw new Error(errors.join("\n"));
  if (!isExperiment(data)) throw new Error(`${dir} is an AI tool drop: it has sources to check, not a before/after test`);
  const missing = testedFiles(data).filter((f) => !existsSync(join(dir, f)));
  if (missing.length > 0) throw new Error(`${dir} has no ${missing.join(", ")}`);
  const test = resolve(dir, data.tests);
  const [before, after] = await Promise.all([data.before, data.after].map((f) => runTests(test, resolve(dir, f))));
  const result: EvidenceResult = {
    before: before!,
    after: after!,
    hashes: Object.fromEntries(testedFiles(data).map((f) => [f, hashFile(join(dir, f))])),
  };
  const problems = outcomeProblems(result);
  if (!write) return { result, problems };
  const path = join(dir, RESULT_FILE);
  // Never leave an older passing result next to a run that failed.
  if (problems.length === 0) await writeFile(path, `${JSON.stringify(result, null, 2)}\n`);
  else await rm(path, { force: true });
  return { result, problems };
};
