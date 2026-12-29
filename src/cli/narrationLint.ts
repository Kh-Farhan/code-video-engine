import { cueWordIndices } from "../align/cues";
import { splitWords } from "../captions/text";
import { stripNarrationMarkup } from "../schema/audioTags";
import type { Manifest } from "../schema/manifest";
import { splitAtPauseMarkers } from "../schema/pauses";
import type { Script } from "../schema/script";
import { UNCUED_REVEAL_SHARE } from "../scenes/timing";
import { MOCK_WORDS_PER_MINUTE } from "../tts/mock";
import {
  endsClause,
  endsQuestion,
  endsSentence,
  pauseMarkerPositions,
  resolvePauses,
} from "../tts/pauses";

/**
 * Narration linter for `validate`: finds sentences a TTS voice will read in
 * one breath. Warnings only, never errors. Pure.
 */

/** Longest sentence that may go without a comma or marker. */
export const LINT_MAX_WORDS_WITHOUT_COMMA = 16;
/** Sentences longer than this need a pause before a clause word. */
export const LINT_CLAUSE_CHECK_MIN_WORDS = 10;
/** Words that usually start a new clause, so the voice should breathe before them. */
/** Longest question that still gets read with question intonation. */
export const LINT_MAX_QUESTION_WORDS = 10;
/** The example in every long-question warning. */
export const SHORT_QUESTION_EXAMPLE = {
  from: "So what does this code log to the console?",
  to: "So, does it log one, or three?",
} as const;
export const CLAUSE_WORDS = ["then", "so", "but", "which", "because", "instead"] as const;
/**
 * Words that lead into a clause word ("and then", "in which"): the pause
 * belongs before them, not between them and the clause word.
 */
const LEAD_INS = new Set(["and", "or", "in", "of", "on", "at", "by", "for", "from", "with", "to", "about", "into"]);
/** Clause words that are not a clause when followed by this word ("instead of"). */
const NOT_A_CLAUSE_BEFORE: Record<string, RegExp> = { instead: /^of\b/i };
/** ...or when they follow this word ("everyone but admins" means except). */
const NOT_A_CLAUSE_AFTER: Record<string, RegExp> = {
  but: /^(all|everyone|everybody|everything|anyone|anybody|anything|nothing|nobody|none|last)$/,
};

export type NarrationWarning = {
  /** 0-based scene index. */
  scene: number;
  sceneType: string;
  rule:
    | "long-sentence"
    | "clause-word"
    | "long-question"
    | "split-question"
    | "short-sentence"
    | "echoes-screen"
    | "fragment-run"
    | "outro-card"
    | "loop-repeat";
  /** The words in question, exactly as narrated. */
  phrase: string;
  /** The same phrase with the fix applied, or advice when no single fix fits. */
  suggestion: string;
  message: string;
};

/** Statements this short read as fragments. Short questions ("Ready?") are fine. */
export const LINT_MAX_FRAGMENT_WORDS = 3;
/** A narration sentence this similar to the scene's on-screen text just reads the screen aloud. */
export const LINT_ECHO_SIMILARITY = 0.8;
/** This many sentences in a row, each under LINT_CHOPPY_WORDS words, sound choppy. */
export const LINT_CHOPPY_RUN = 3;
export const LINT_CHOPPY_WORDS = 5;

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

type Sentence = {
  words: string[];
  /** pause (comma or marker) after word i */
  breakAfter: boolean[];
  /** a [pause] marker after word i */
  markerAfter: boolean[];
};

const sentencesOf = (narration: string): Sentence[] => {
  const words = splitWords(narration);
  const marked = new Set(pauseMarkerPositions(narration).map((m) => m.afterWord));
  const out: Sentence[] = [];
  const empty = (): Sentence => ({ words: [], breakAfter: [], markerAfter: [] });
  let current = empty();
  words.forEach((w, i) => {
    current.words.push(w);
    current.breakAfter.push(endsClause(w) || marked.has(i));
    current.markerAfter.push(marked.has(i));
    if (endsSentence(w) || i === words.length - 1) {
      out.push(current);
      current = empty();
    }
  });
  return out;
};

const quote = (words: readonly string[]) => `"${words.join(" ")}"`;

const NUMBER_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];

/** Lowercase letters and digits only, small numbers spelled out, so "5 times" matches "five times". */
export const normalizeForEcho = (text: string): string =>
  stripNarrationMarkup(text)
    .toLowerCase()
    .replace(/\b(\d+)\b/g, (d) => NUMBER_WORDS[Number(d)] ?? d)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const levenshtein = (a: string, b: string): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    prev = row;
  }
  return prev[b.length]!;
};

/** 0 to 1: how close two strings are after normalizeForEcho (1 is identical). */
export const echoSimilarity = (a: string, b: string): number => {
  const x = normalizeForEcho(a);
  const y = normalizeForEcho(b);
  const longest = Math.max(x.length, y.length);
  if (longest === 0) return 0;
  return 1 - levenshtein(x, y) / longest;
};

/** The words a scene puts on screen as a heading, keyword or text: the whole and each sentence. */
const screenTexts = (scene: Script["scenes"][number]): string[] => {
  const shown =
    scene.type === "title" ? scene.heading : scene.type === "keyword" ? scene.keyword : scene.type === "text" ? scene.text : undefined;
  if (!shown) return [];
  const parts = shown.split(/(?<=[.!?])\s+/).filter((p) => normalizeForEcho(p).length > 0);
  return parts.length > 1 ? [shown, ...parts] : [shown];
};

/** Warnings for one scene's narration. `onScreen` is the heading, keyword or text the scene shows. */
export const lintNarration = (
  narration: string,
  scene = 0,
  sceneType = "scene",
  onScreen: readonly string[] = [],
): NarrationWarning[] => {
  const warnings: NarrationWarning[] = [];
  const label = `scene ${scene + 1} (${sceneType})`;
  const sentences = sentencesOf(narration);

  // Runs of very short sentences ("New user. Old draft. Same state.").
  const inRun = new Set<number>();
  for (let i = 0; i < sentences.length; ) {
    let j = i;
    while (j < sentences.length && sentences[j]!.words.length < LINT_CHOPPY_WORDS) j++;
    if (j - i >= LINT_CHOPPY_RUN) {
      for (let k = i; k < j; k++) inRun.add(k);
      const phrase = sentences.slice(i, j).map((s) => s.words.join(" ")).join(" ");
      const suggestion = 'join them into one or two complete sentences with a subject and a verb, e.g. "Same spot. Same state." becomes "Same spot in the tree means the same state."';
      warnings.push({
        scene,
        sceneType,
        rule: "fragment-run",
        phrase,
        suggestion,
        message: `${label}: ${j - i} short sentences in a row sound choppy: "${phrase}". Suggest: ${suggestion}`,
      });
    }
    i = Math.max(j, i + 1);
  }

  sentences.forEach((s, index) => {
    const n = s.words.length;
    const internalBreak = s.breakAfter.slice(0, -1).some(Boolean);

    // Questions: TTS voices lose the question intonation over a long one,
    // and wh-questions ("what does it log?") fall at the end even when spoken
    // by a person. Short yes/no or either/or questions rise.
    if (endsQuestion(s.words[n - 1]!)) {
      if (n > LINT_MAX_QUESTION_WORDS) {
        const suggestion = `rephrase as a yes/no or either/or question of ${LINT_MAX_QUESTION_WORDS} words or fewer, e.g. "${SHORT_QUESTION_EXAMPLE.from}" becomes "${SHORT_QUESTION_EXAMPLE.to}"`;
        warnings.push({
          scene,
          sceneType,
          rule: "long-question",
          phrase: s.words.join(" "),
          suggestion,
          message: `${label}: ${n}-word question: ${quote(s.words)}. Questions over ${LINT_MAX_QUESTION_WORDS} words are read like statements. Suggest: ${suggestion}`,
        });
      }
      if (s.markerAfter.slice(0, -1).some(Boolean)) {
        const suggestion = "move the [pause] before or after the question, or use a comma inside it";
        warnings.push({
          scene,
          sceneType,
          rule: "split-question",
          phrase: s.words.join(" "),
          suggestion,
          message: `${label}: a [pause] marker splits the question ${quote(s.words)}, so the voice reads the part before it as a statement. Suggest: ${suggestion}`,
        });
      }
    }

    // Clause words with no pause before them (or before their lead-in).
    const clauseHits: { at: number; word: string }[] = [];
    if (n > LINT_CLAUSE_CHECK_MIN_WORDS) {
      // The last word ends the sentence ("looks done instead."), it starts nothing.
      for (let i = 1; i < n - 1; i++) {
        const word = bare(s.words[i]!);
        if (!(CLAUSE_WORDS as readonly string[]).includes(word)) continue;
        if (NOT_A_CLAUSE_BEFORE[word]?.test(s.words[i + 1]!)) continue;
        if (NOT_A_CLAUSE_AFTER[word]?.test(bare(s.words[i - 1]!))) continue;
        let at = i;
        while (at > 0 && LEAD_INS.has(bare(s.words[at - 1]!)) && (at === 1 || !s.breakAfter[at - 2])) at--;
        if (at === 0 || s.breakAfter[at - 1]) continue;
        clauseHits.push({ at, word });
      }
    }
    for (const { at, word } of clauseHits) {
      const from = Math.max(0, at - 3);
      const to = Math.min(n, at + 3);
      const phrase = s.words.slice(from, to);
      const fixed = s.words.slice(from, to).map((w, k) => (from + k === at - 1 ? `${w},` : w));
      warnings.push({
        scene,
        sceneType,
        rule: "clause-word",
        phrase: phrase.join(" "),
        suggestion: fixed.join(" "),
        message: `${label}: no pause before "${word}" in a ${n}-word sentence: ${quote(phrase)}. Suggest: ${quote(fixed)} (or [pause] if a comma reads wrong)`,
      });
    }

    if (n > LINT_MAX_WORDS_WITHOUT_COMMA && !internalBreak) {
      const hint = clauseHits[0];
      const suggestion = hint
        ? `add a comma before "${s.words[hint.at]}", or split it into two sentences`
        : "split it into two sentences, or add a comma or [pause] at the natural break";
      warnings.push({
        scene,
        sceneType,
        rule: "long-sentence",
        phrase: s.words.join(" "),
        suggestion,
        message: `${label}: ${n}-word sentence with no comma: ${quote(s.words)}. Suggest: ${suggestion}`,
      });
    }

    // Fragments: a statement of 3 words or fewer. Short questions are fine.
    // (A fragment inside a reported run is already covered by that warning.)
    if (n <= LINT_MAX_FRAGMENT_WORDS && !endsQuestion(s.words[n - 1]!) && !inRun.has(index)) {
      const suggestion = 'make it a complete sentence with a subject and a verb, or join it to its neighbour, e.g. "Fifteen has it. Sixteen doesn\'t." becomes "Next.js 15 has it, but 16 doesn\'t."';
      warnings.push({
        scene,
        sceneType,
        rule: "short-sentence",
        phrase: s.words.join(" "),
        suggestion,
        message: `${label}: ${n}-word sentence reads as a fragment: ${quote(s.words)}. Suggest: ${suggestion}`,
      });
    }

    // Reading the screen aloud: captions and the visual already say it.
    const spoken = s.words.join(" ");
    const echoed = onScreen.find((t) => echoSimilarity(spoken, t) >= LINT_ECHO_SIMILARITY);
    if (echoed !== undefined) {
      const suggestion = "say the idea in your own complete sentence instead of reading the on-screen words aloud";
      warnings.push({
        scene,
        sceneType,
        rule: "echoes-screen",
        phrase: spoken,
        suggestion,
        message: `${label}: ${quote(s.words)} repeats the on-screen "${echoed}" (${Math.round(echoSimilarity(spoken, echoed) * 100)}% the same). Suggest: ${suggestion}`,
      });
    }
  });
  return warnings;
};

/** Warnings for every scene, in order. */
/**
 * Viewers leave at an outro card (20 to 40% of those still watching), so a
 * Short ends on its payoff and loops; the call to action is in the upload copy.
 */
const outroWarnings = (script: Pick<Script, "scenes">): NarrationWarning[] =>
  script.scenes.flatMap((s, i) =>
    s.type === "outro"
      ? [
          {
            scene: i,
            sceneType: s.type,
            rule: "outro-card" as const,
            phrase: stripNarrationMarkup(s.narration),
            suggestion: "Remove the outro and end on the payoff; put the call to action in meta (upload copy).",
            message: `scene ${i + 1} (outro): end on the payoff instead of an outro card (viewers leave there); the call to action is in the upload description and the pinned comment asks meta.commentQuestion`,
          },
        ]
      : [],
  );

/**
 * A Short loops straight back to its hook, so a last line that restates the
 * hook makes the viewer hear it twice in a row. The last line should lead into
 * the hook instead ("..., which is why" then "Done printed before any save.").
 */
const loopWarnings = (script: Pick<Script, "scenes">): NarrationWarning[] => {
  const first = script.scenes[0];
  const last = script.scenes[script.scenes.length - 1];
  if (!first || !last || first === last || first.type !== "title") return [];
  const hook = normalizeForEcho(first.narration).split(" ").filter(Boolean);
  const ending = normalizeForEcho(last.narration).split(" ").filter(Boolean);
  if (hook.length === 0 || ending.length < hook.length) return [];
  const hookText = hook.join(" ");
  // Any window of the last line's final words as long as the hook (give or take one).
  const tail = ending.slice(-(hook.length * 2 + 2));
  let best = 0;
  for (const len of [hook.length - 1, hook.length, hook.length + 1]) {
    if (len < 1) continue;
    for (let i = 0; i + len <= tail.length; i++) {
      best = Math.max(best, echoSimilarity(tail.slice(i, i + len).join(" "), hookText));
    }
  }
  if (best < LINT_ECHO_SIMILARITY) return [];
  const sceneIndex = script.scenes.length - 1;
  const suggestion = 'end on a lead-in the hook completes, e.g. "..., which is why" or "..., and that\'s why"';
  return [
    {
      scene: sceneIndex,
      sceneType: last.type,
      rule: "loop-repeat",
      phrase: stripNarrationMarkup(last.narration),
      suggestion,
      message: `scene ${sceneIndex + 1} (${last.type}): the last line repeats the hook "${stripNarrationMarkup(first.narration)}" (${Math.round(best * 100)}% the same), and the Short loops straight into it, so viewers hear it twice. Suggest: ${suggestion}`,
    },
  ];
};

export const lintScript = (script: Pick<Script, "scenes">): NarrationWarning[] => [
  ...script.scenes.flatMap((s, i) => lintNarration(s.narration, i, s.type, screenTexts(s))),
  ...outroWarnings(script),
  ...loopWarnings(script),
];

/*
 * Structure of a Short: how fast it gets to the first line, the guess and the
 * reveal. Warnings only, like the pacing checks above. Timings are measured
 * from out/<slug>/manifest.json when it was voiced from this narration, else
 * estimated from word counts.
 */

/** The first sentence of the video is the hook: this many words at most. */
export const LINT_MAX_FIRST_SENTENCE_WORDS = 6;
/** The prediction moment (`guess` scene) should start by this many seconds. */
export const LINT_GUESS_BY_SECONDS = 9;
/** The reveal (guess answer or `output` scene) should start by this many seconds. */
export const LINT_REVEAL_BY_SECONDS = 10;
/** Code scenes longer than this are too much to read on a phone. */
export const LINT_MAX_CODE_LINES = 6;

export type StructureWarning = {
  /** 0-based scene index, when the warning is about one scene. */
  scene?: number;
  rule: "first-sentence" | "no-guess" | "late-guess" | "no-reveal" | "late-reveal" | "long-code";
  message: string;
};

/** When each scene starts, and when each of its words starts, in seconds from the start of the video. */
export type ScriptTimeline = {
  source: "measured" | "estimated";
  scenes: { start: number; end: number; words: { text: string; start: number }[] }[];
};

/**
 * Timeline estimated from word counts: MOCK_WORDS_PER_MINUTE times
 * voice.speed, plus the narration pipeline's minimum pauses after commas,
 * sentences and scenes, and [pause] markers. A scene starts on its first word.
 */
export const estimateTimeline = (script: Pick<Script, "scenes"> & Partial<Pick<Script, "voice" | "style">>): ScriptTimeline => {
  const pauses = resolvePauses(script.style?.pauses);
  const perWord = 60 / (MOCK_WORDS_PER_MINUTE * (script.voice?.speed ?? 1));
  let t = 0;
  const scenes = script.scenes.map((scene, k) => {
    const words: { text: string; start: number }[] = [];
    const parts = splitAtPauseMarkers(scene.narration, pauses.markerMs);
    let start: number | undefined;
    parts.forEach((part) => {
      const partWords = splitWords(stripNarrationMarkup(part.text));
      partWords.forEach((w) => {
        start ??= t;
        words.push({ text: w, start: t });
        t += perWord;
        if (endsSentence(w)) t += pauses.sentenceMs / 1000;
        else if (endsClause(w)) t += pauses.commaMs / 1000;
      });
      t += (part.pauseAfterMs ?? 0) / 1000;
    });
    if (k < script.scenes.length - 1) t += pauses.sceneMs / 1000;
    return { start: start ?? t, words };
  });
  return {
    source: "estimated",
    scenes: scenes.map((s, k) => ({ ...s, end: scenes[k + 1]?.start ?? t })),
  };
};

/**
 * Timeline from a voiced manifest, or undefined when it was not voiced from
 * this script's narration (scene count or any narration differs).
 */
export const measuredTimeline = (
  script: Pick<Script, "scenes">,
  manifest: Pick<Manifest, "scenes" | "fps">,
): ScriptTimeline | undefined => {
  if (manifest.scenes.length !== script.scenes.length) return undefined;
  if (manifest.scenes.some((s, i) => s.scene.narration !== script.scenes[i]!.narration)) return undefined;
  let start = 0;
  return {
    source: "measured",
    scenes: manifest.scenes.map((s) => {
      const sceneStart = start;
      start += s.durationInFrames / manifest.fps;
      return {
        start: sceneStart,
        end: start,
        words: (s.words?.captions ?? []).map((w) => ({ text: w.text.trim(), start: sceneStart + w.startMs / 1000 })),
      };
    }),
  };
};

/** When a `guess` scene reveals its answer: its cue word, else UNCUED_REVEAL_SHARE into the scene. */
export const guessRevealSeconds = (cue: string | undefined, scene: ScriptTimeline["scenes"][number]): number => {
  if (cue !== undefined) {
    const index = cueWordIndices(scene.words.map((w) => w.text), [{ cue }])[0];
    if (index !== undefined && index >= 0) return scene.words[index]!.start;
  }
  return scene.start + (scene.end - scene.start) * UNCUED_REVEAL_SHARE;
};

const secs = (n: number) => `${n.toFixed(1)}s`;

/** Structure warnings for a Short. Pass `timeline` from a voiced manifest to use real timings. */
export const lintStructure = (
  script: Pick<Script, "scenes"> & Partial<Pick<Script, "voice" | "style">>,
  timeline: ScriptTimeline = estimateTimeline(script),
): StructureWarning[] => {
  const warnings: StructureWarning[] = [];
  const how = timeline.source === "measured" ? "measured from the audio" : "estimated from word count";

  const first = script.scenes[0];
  if (first) {
    const sentence = sentencesOf(first.narration)[0];
    if (sentence && sentence.words.length > LINT_MAX_FIRST_SENTENCE_WORDS) {
      warnings.push({
        scene: 0,
        rule: "first-sentence",
        message: `scene 1 (${first.type}): the first sentence is ${sentence.words.length} words: ${quote(sentence.words)}. Keep the hook to ${LINT_MAX_FIRST_SENTENCE_WORDS} words or fewer and move the rest into the next sentence.`,
      });
    }
  }

  const guessIndex = script.scenes.findIndex((s) => s.type === "guess");
  if (guessIndex < 0) {
    warnings.push({
      rule: "no-guess",
      message: `no guess scene: add a prediction moment (type: guess) before ${LINT_GUESS_BY_SECONDS}s so viewers commit to an answer and stay for the reveal.`,
    });
  } else {
    const at = timeline.scenes[guessIndex]!.start;
    if (at > LINT_GUESS_BY_SECONDS) {
      warnings.push({
        scene: guessIndex,
        rule: "late-guess",
        message: `scene ${guessIndex + 1} (guess) starts at ${secs(at)} (${how}): bring the prediction moment in by ${LINT_GUESS_BY_SECONDS}s by cutting setup before it.`,
      });
    }
  }

  const reveals: { scene: number; type: string; at: number }[] = script.scenes.flatMap((s, i): { scene: number; type: string; at: number }[] => {
    const t = timeline.scenes[i]!;
    if (s.type === "guess") return [{ scene: i, type: s.type, at: guessRevealSeconds(s.cue, t) }];
    if (s.type === "output") return [{ scene: i, type: s.type, at: t.start }];
    return [];
  });
  const firstReveal = [...reveals].sort((a, b) => a.at - b.at)[0];
  if (!firstReveal) {
    warnings.push({
      rule: "no-reveal",
      message: `no reveal: add a guess scene (its answer is the reveal) or an output scene, starting by ${LINT_REVEAL_BY_SECONDS}s.`,
    });
  } else if (firstReveal.at > LINT_REVEAL_BY_SECONDS) {
    warnings.push({
      scene: firstReveal.scene,
      rule: "late-reveal",
      message: `scene ${firstReveal.scene + 1} (${firstReveal.type}): the reveal starts at ${secs(firstReveal.at)} (${how}): land it by ${LINT_REVEAL_BY_SECONDS}s.`,
    });
  }

  script.scenes.forEach((s, i) => {
    if (s.type !== "code") return;
    const lines = s.code.replace(/\n+$/, "").split("\n").length;
    if (lines > LINT_MAX_CODE_LINES) {
      warnings.push({
        scene: i,
        rule: "long-code",
        message: `scene ${i + 1} (code) has ${lines} lines: keep code scenes to ${LINT_MAX_CODE_LINES} lines or fewer so they read on a phone (cut to the lines that matter, or split it).`,
      });
    }
  });
  return warnings;
};
