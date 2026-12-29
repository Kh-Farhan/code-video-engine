import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lintHook } from "../cli/hookLint";
import { loadScriptFile, slugFromPath } from "../cli/loadScript";
import { estimateTimeline, guessRevealSeconds, lintScript, lintStructure } from "../cli/narrationLint";
import { audioTags, stripNarrationMarkup } from "../schema/audioTags";
import type { Script } from "../schema/script";
import { NARRATION_TAIL_SECONDS } from "../theme";
import {
  EVIDENCE_DIR,
  evidenceDir,
  evidenceTexts,
  hashFile,
  loadEvidence,
  loadResult,
  outcomeProblems,
  QUEUE_DIR,
  testedFiles,
  TOOL_DROP_MAX_AGE_DAYS,
  type Evidence,
} from "./evidence";
import { PUBLISH_LOG_PATHS, topicKey, type Topic } from "./topics";

/**
 * The gate for scripts/queue/. Unlike `pnpm video validate`, where lint
 * findings are warnings, everything here is an error: `pnpm test` runs it on
 * every queued script, so a script that breaks a rule cannot be merged green.
 */

/** "Guess by about 7s": a little slack, because the timing is estimated from word counts. */
export const QUEUE_GUESS_BY_SECONDS = 7.5;
export const QUEUE_REVEAL_BY_SECONDS = 10;
export const QUEUE_MAX_SECONDS = 30;
export const QUEUE_TOOL_DROP_MAX_SECONDS = 40;
export const QUEUE_TTS_MODEL = "eleven_v4";
const REVEAL_TAG = "[excited]";

const HYPE = /\b(game[- ]?chang\w*|insane|mind[- ]?blow\w*|revolution\w*|blazing\w*|10x|magical|unbelievable|killer|next[- ]level|will replace)\b/i;
const PRICING = /[$€£]\s?\d|\b(free|pric(e|es|ing)|per month|a month|subscription|cheaper|paid plan)\b/i;
const ASKED_AN_AI = /\basked (an|the|my) (ai|assistant)\b/i;

const secs = (n: number) => `${n.toFixed(1)}s`;

export type QueueTiming = { guess?: number; reveal?: number; total: number };

export const queueTiming = (script: Script): QueueTiming => {
  const t = estimateTimeline(script);
  const i = script.scenes.findIndex((s) => s.type === "guess");
  const guess = script.scenes[i];
  return {
    ...(guess?.type === "guess" ? { guess: t.scenes[i]!.start, reveal: guessRevealSeconds(guess.cue, t.scenes[i]!) } : {}),
    total: t.scenes[t.scenes.length - 1]!.end + NARRATION_TAIL_SECONDS,
  };
};

/** The writing rules: length, timing, tags, loop. Pure. */
export const scriptProblems = (script: Script, series: Evidence["series"]): string[] => {
  const problems = [
    ...lintHook(script).map((w) => w.message),
    ...lintScript(script).map((w) => w.message),
    ...lintStructure(script).map((w) => w.message),
  ];
  const { guess, reveal, total } = queueTiming(script);
  if (guess !== undefined && guess > QUEUE_GUESS_BY_SECONDS) problems.push(`the guess starts at ${secs(guess)}: start it by ${QUEUE_GUESS_BY_SECONDS}s`);
  if (reveal !== undefined && reveal > QUEUE_REVEAL_BY_SECONDS) problems.push(`the guess is answered at ${secs(reveal)}: answer it by ${QUEUE_REVEAL_BY_SECONDS}s`);
  const max = series === "ai-tool-drop" ? QUEUE_TOOL_DROP_MAX_SECONDS : QUEUE_MAX_SECONDS;
  if (total > max) problems.push(`runs ${secs(total)}: keep it to ${max}s`);

  if (script.style?.ttsProvider !== "elevenlabs" || script.style.ttsModel !== QUEUE_TTS_MODEL) {
    problems.push(`style must set ttsProvider: elevenlabs and ttsModel: ${QUEUE_TTS_MODEL}`);
  }
  const tagged = script.scenes.flatMap((s) => audioTags(s.narration).map((tag) => ({ s, tag })));
  const only = tagged[0];
  if (tagged.length !== 1 || only!.tag !== REVEAL_TAG || only!.s.type !== "guess") {
    problems.push(`use exactly one audio tag, ${REVEAL_TAG}, on the reveal in the guess scene (found ${tagged.map((t) => `${t.tag} in ${t.s.type}`).join(", ") || "none"})`);
  } else if (!only!.s.narration.slice(0, only!.s.narration.indexOf(REVEAL_TAG)).includes("?")) {
    problems.push(`${REVEAL_TAG} comes before the guess question: put it on the answer`);
  }

  const last = script.scenes[script.scenes.length - 1]!;
  if (/[.!?]["')]*$/.test(stripNarrationMarkup(last.narration))) {
    problems.push('the last line is a finished sentence: end on an open lead-in the hook completes, e.g. "..., and that\'s why"');
  }
  return problems;
};

const squash = (s: string) => s.replace(/\s+/g, "");
/** Lines that are only an elision or a comment carry no claim about the code. */
const codeLines = (code: string) =>
  code
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(\/\/|\/\*|#|\{\/\*|<!--)/.test(l) && !/^[.…]+$/.test(l));

/** On-screen lines that are not in any of `texts`. Whitespace is ignored, so code may be re-wrapped. */
export const linesNotIn = (code: string, texts: readonly string[]): string[] => {
  const hay = texts.map(squash);
  return codeLines(code).filter((l) => !hay.some((h) => h.includes(squash(l))));
};

const spokenAndShown = (script: Script): string =>
  JSON.stringify(script.scenes.map((s) => ({ ...s, narration: stripNarrationMarkup(s.narration) })));

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** The honesty rules: what is on screen and claimed must be in the evidence folder. */
export const evidenceProblems = (script: Script, evidence: Evidence, dir: string): string[] => {
  const problems: string[] = [];
  const notIn = (where: string, code: string, texts: readonly string[], source: string) => {
    for (const l of linesNotIn(code, texts)) problems.push(`${where}: "${l}" is not in ${source}`);
  };

  if (evidence.series === "ai-tool-drop") {
    const age = daysBetween(evidence.releasedOn, evidence.draftedOn);
    if (age < 0 || age > TOOL_DROP_MAX_AGE_DAYS) {
      problems.push(`released ${evidence.releasedOn}, drafted ${evidence.draftedOn}: a tool drop covers the last ${TOOL_DROP_MAX_AGE_DAYS} days`);
    }
    const text = spokenAndShown(script);
    const hype = HYPE.exec(text);
    if (hype) problems.push(`"${hype[0]}" is hype: say what it does instead`);
    const price = PRICING.exec(text);
    if (price && !evidence.sources.some((s) => s.kind === "pricing")) {
      problems.push(`"${price[0]}" is about pricing: cite the official pricing page (a source with kind "pricing") or cut it`);
    }
    if (ASKED_AN_AI.test(text)) problems.push("says an AI was asked to build something, but a tool drop has no prompt and output saved");
    const texts = evidenceTexts(dir);
    script.scenes.forEach((s, i) => {
      const blocks = s.type === "code" ? [s.code] : s.type === "compare" ? [s.wrong.code, s.right.code] : [];
      for (const code of blocks) if (code) notIn(`scene ${i + 1} (${s.type})`, code, texts, `any file in ${dir}`);
    });
    return problems;
  }

  const missing = testedFiles(evidence).filter((f) => !existsSync(join(dir, f)));
  if (missing.length > 0) return [`${dir} has no ${missing.join(", ")}`];
  const { data: result, errors } = loadResult(dir);
  if (!result) problems.push(...errors.map((e) => `${e} (run "pnpm queue evidence ${slugFromPath(dir)}")`));
  else {
    problems.push(...outcomeProblems(result));
    const stale = testedFiles(evidence).filter((f) => result.hashes[f] !== hashFile(join(dir, f)));
    if (stale.length > 0) problems.push(`${stale.join(", ")} changed after the tests ran: run "pnpm queue evidence ${slugFromPath(dir)}" again`);
  }

  const read = (f: string) => readFileSync(join(dir, f), "utf8");
  const before = [read(evidence.before)];
  const after = [read(evidence.after)];
  const prompts = evidence.prompts.map(read);
  const shown = script.scenes.filter((s) => s.type === "prompt");
  script.scenes.forEach((s, i) => {
    const where = `scene ${i + 1} (${s.type})`;
    if (s.type === "code") notIn(where, s.code, evidence.series === "ai-bug" ? before : [...before, ...after], evidence.series === "ai-bug" ? evidence.before : `${evidence.before} or ${evidence.after}`);
    if (s.type === "compare" && s.wrong.code) notIn(`${where}, wrong`, s.wrong.code, before, evidence.before);
    if (s.type === "compare" && s.right.code) notIn(`${where}, right`, s.right.code, after, evidence.after);
    if (s.type === "prompt" && !prompts.some((p) => squash(p).includes(squash(s.prompt)))) {
      problems.push(`${where}: this is not a prompt that was sent (see ${evidence.prompts.join(", ")})`);
    }
  });
  if (evidence.series === "ai-build" && shown.length === 0) problems.push("a Build it with AI script shows the prompt: add a prompt scene");
  return problems;
};

/** Topics that already cover this script, matched on the slug without its number. */
export const duplicateProblems = (slug: string, topics: readonly Topic[]): string[] =>
  topics
    .filter((t) => topicKey(t.slug) === topicKey(slug))
    // The queued file itself; and once merged and published, its own log entry.
    .filter((t) => !(t.slug === slug && (t.from === QUEUE_DIR || PUBLISH_LOG_PATHS.includes(t.from))))
    .map((t) => `already covered by ${t.slug} (${t.from})`);

export type QueueEntry = { slug: string; path: string; script?: Script; evidence?: Evidence; problems: string[] };

export const checkScript = (path: string, topics: readonly Topic[], evidenceRoot = EVIDENCE_DIR): QueueEntry => {
  const slug = slugFromPath(path);
  const entry: QueueEntry = { slug, path, problems: [] };
  if (!/^\d+(-[a-z0-9]+)+$/.test(slug)) entry.problems.push(`name it <number>-<kebab-case-topic>.yaml`);
  const parsed = loadScriptFile(path);
  if (parsed.success) entry.script = parsed.data;
  else entry.problems.push(...parsed.errors);
  const dir = evidenceDir(slug, evidenceRoot);
  const { data: evidence, errors } = loadEvidence(dir);
  if (evidence) entry.evidence = evidence;
  else entry.problems.push(...errors);
  if (entry.script && evidence) {
    entry.problems.push(...scriptProblems(entry.script, evidence.series), ...evidenceProblems(entry.script, evidence, dir));
  }
  entry.problems.push(...duplicateProblems(slug, topics));
  return entry;
};

export const queuedScripts = (dir = QUEUE_DIR): string[] =>
  existsSync(dir)
    ? readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => join(dir, f))
    : [];

