import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { AUDIO_TAG_PATTERN, stripAudioTags } from "../schema/audioTags";
import type { Script } from "../schema/script";
import { createTtsProvider, elevenLabsModel, type TtsProvider } from "../tts";
import { voiceContinuous } from "./narration";
import { CliError, type Reporter } from "./progress";
import { defaultMakeProvider, resolveModel, resolveSpeed, resolveVoiceWithSource, type MakeProvider } from "./voice";

/**
 * `voice-test`: says each sentence in each voice and writes one WAV per
 * pair to out/voice-test/, so voices (and question chunking) can be compared
 * by ear. Every sentence goes through the same text and pause pipeline as a
 * real video (a one-scene script voiced as continuous narration), so what
 * you hear is what a Short would get.
 */

export const VOICE_TEST_DIR = join("out", "voice-test");

/**
 * "So, does it log one, or three?" -> "so-does-it-log-one-or-three-q". A
 * question gets "-q", so "What does this log?" and "What does this log."
 * never overwrite each other.
 */
export const sentenceSlug = (sentence: string, maxLength = 40): string => {
  const base =
    sentence
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxLength)
      .replace(/-+$/, "") || "sentence";
  return /\?["')\]]*\s*$/.test(sentence) ? `${base}-q` : base;
};

/** Splits a --voices value: "am_puck, am_michael" -> ["am_puck", "am_michael"]. */
export const parseVoices = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

export type VoiceTestOptions = {
  sentences: readonly string[];
  /** Empty: the provider's default voice. */
  voices: readonly string[];
  provider: string;
  speed?: number;
  /** undefined: on, as in a real video. false writes files with a "-no-qc" suffix. */
  questionChunks?: boolean;
  outDir?: string;
  debug?: (message: string) => void;
  /** Replaced in tests. */
  makeProvider?: (name: string, cacheDir: string, debug?: (message: string) => void) => TtsProvider;
};

export type VoiceTestFile = { sentence: string; voice: string; path: string; durationSeconds: number };

export const voiceTestFileName = (
  index: number,
  sentence: string,
  voice: string,
  speed: number,
  questionChunks: boolean,
): string => `${index + 1}-${sentenceSlug(sentence)}-${voice}-${speed}x${questionChunks ? "" : "-no-qc"}.wav`;

export const runVoiceTest = async (
  report: Pick<Reporter, "info">,
  {
    sentences,
    voices,
    provider: providerName,
    speed = 1,
    questionChunks,
    outDir = VOICE_TEST_DIR,
    debug,
    makeProvider = (name, cacheDir, log) => createTtsProvider(name, { cacheDir, ...(log ? { debug: log } : {}) }),
  }: VoiceTestOptions,
): Promise<VoiceTestFile[]> => {
  const clean = sentences.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) throw new CliError('voice-test: pass at least one sentence, e.g. pnpm video voice-test "What does this log?"');
  const cacheDir = join(outDir, ".cache");
  const provider = makeProvider(providerName, join(cacheDir, "tts"), debug);
  const voiceList = voices.length > 0 ? voices : [provider.defaultVoiceId];
  const qc = questionChunks ?? true;
  report.info(
    `provider: ${provider.name}, ${voiceList.length} ${voiceList.length === 1 ? "voice" : "voices"} (${voiceList.join(", ")}), speed ${speed}x, questionChunks ${qc ? "on" : "off"}`,
  );
  await mkdir(outDir, { recursive: true });
  const files: VoiceTestFile[] = [];
  for (const [i, sentence] of clean.entries()) {
    for (const voice of voiceList) {
      report.info(`"${sentence}" in ${voice}`);
      const track = await voiceContinuous(
        { scenes: [{ narration: sentence }] },
        provider,
        { info: () => {} },
        { publicDir: outDir, audioDir: cacheDir },
        voice,
        speed,
        undefined,
        { questionChunks: qc, ...(debug ? { debug } : {}) },
      );
      const path = join(outDir, voiceTestFileName(i, sentence, voice, speed, qc));
      await copyFile(join(outDir, track.audio), path);
      report.info(`  ${track.durationSeconds.toFixed(2)}s -> ${path}`);
      files.push({ sentence, voice, path, durationSeconds: track.durationSeconds });
    }
  }
  return files;
};

/**
 * "<words>=[tag]" -> the narrations with the tag put right before the first
 * place those words are said (searched scene by scene, case-insensitive).
 */
export const insertTagBefore = (narrations: readonly string[], spec: string): string[] => {
  const eq = spec.lastIndexOf("=");
  const words = eq > 0 ? spec.slice(0, eq).trim() : "";
  const tag = eq > 0 ? spec.slice(eq + 1).trim() : "";
  if (!words || !new RegExp(`^${AUDIO_TAG_PATTERN().source}$`, "i").test(tag)) {
    throw new CliError(`--tag-before must look like "<words>=[tag]", e.g. "They both become=[excited]", got "${spec}".`);
  }
  const out = [...narrations];
  const i = out.findIndex((n) => n.toLowerCase().includes(words.toLowerCase()));
  if (i < 0) throw new CliError(`--tag-before: "${words}" is not in the narration.`);
  const at = out[i]!.toLowerCase().indexOf(words.toLowerCase());
  out[i] = `${out[i]!.slice(0, at)}${tag} ${out[i]!.slice(at)}`;
  return out;
};

export type ScriptVoiceTestOptions = {
  script: Script;
  slug: string;
  /** Empty: the voice the script would get (flag, script, .env, default). */
  voices: readonly string[];
  provider: string;
  model?: string;
  speed?: number;
  /** An audio tag before the first word, e.g. "[Quick, curious, conversational explainer]". */
  direction?: string;
  /** "<words>=[tag]" entries (see insertTagBefore). */
  tagBefore?: readonly string[];
  /** Strip every audio tag, even for a model that performs them. */
  stripTags?: boolean;
  /** File name prefix, e.g. "a-current". */
  label?: string;
  outDir?: string;
  debug?: (message: string) => void;
  makeProvider?: MakeProvider;
};

export type ScriptVoiceTestFile = VoiceTestFile & { model?: string; billedCharacters?: number };

/** Safe file name piece. */
const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * `voice-test --script`: voices a script's whole narration (every scene, as
 * one continuous track through the real pipeline) once per voice, with the
 * model and tags given, so models and voices can be compared on a real
 * Short. Logs the characters billed per file (0 for a cache hit).
 */
export const runScriptVoiceTest = async (
  report: Pick<Reporter, "info">,
  {
    script,
    slug,
    voices,
    provider: providerName,
    model: modelOverride,
    speed: speedOverride,
    direction,
    tagBefore = [],
    stripTags = false,
    label,
    outDir = join(VOICE_TEST_DIR, slug),
    debug,
    makeProvider = defaultMakeProvider,
  }: ScriptVoiceTestOptions,
): Promise<{ files: ScriptVoiceTestFile[]; billedCharacters?: number }> => {
  let narrations = script.scenes.map((s) => s.narration);
  if (direction) {
    if (!new RegExp(`^${AUDIO_TAG_PATTERN().source}$`, "i").test(direction.trim())) {
      throw new CliError(`--direction must be one audio tag in brackets, e.g. "[Quick, curious, conversational explainer]".`);
    }
    narrations[0] = `${direction.trim()} ${narrations[0]}`;
  }
  for (const spec of tagBefore) narrations = insertTagBefore(narrations, spec);
  if (stripTags) narrations = narrations.map(stripAudioTags);

  const model = resolveModel(script, providerName, modelOverride);
  const cacheDir = join(VOICE_TEST_DIR, ".cache");
  const provider = makeProvider(providerName, join(cacheDir, "tts"), debug, model.model ? { model: model.model } : {});
  const voiceList = voices.length > 0 ? voices : [resolveVoiceWithSource(script, provider.name).voiceId ?? provider.defaultVoiceId];
  const speed = resolveSpeed(script, speedOverride);
  const speedSent = !model.model || elevenLabsModel(model.model).settings.includes("speed");
  report.info(
    `provider: ${provider.name}, model: ${model.model ?? "n/a"}, ${voiceList.length === 1 ? "voice" : "voices"}: ${voiceList.join(", ")}, speed ${speed}x${speedSent ? "" : ` (not supported by ${model.model}, not sent)`}, audio tags ${provider.audioTags && !stripTags ? "sent" : "stripped"}`,
  );
  if (provider.audioTags && !stripTags) {
    narrations.forEach((n, i) => {
      const tags = [...n.matchAll(AUDIO_TAG_PATTERN())].map((m) => m[0]);
      if (tags.length) report.info(`scene ${i + 1} tags: ${tags.join(" ")}`);
    });
  }
  await mkdir(outDir, { recursive: true });
  const files: ScriptVoiceTestFile[] = [];
  let total: number | undefined = 0;
  for (const voice of voiceList) {
    const track = await voiceContinuous(
      { scenes: narrations.map((narration) => ({ narration })), ...(script.style ? { style: script.style } : {}) },
      provider,
      { info: () => {} },
      { publicDir: VOICE_TEST_DIR, audioDir: cacheDir },
      voice,
      speed,
      undefined,
      debug ? { debug } : {},
    );
    const name = [label, model.model ?? provider.name, voice].filter(Boolean).map((p) => fileSafe(p!)).join("-");
    const path = join(outDir, `${name}.wav`);
    await copyFile(join(VOICE_TEST_DIR, track.audio), path);
    total = total === undefined || track.billedCharacters === undefined ? undefined : total + track.billedCharacters;
    report.info(
      `${voice}: ${track.durationSeconds.toFixed(2)}s, ${track.billedCharacters ?? "unknown"} characters billed${track.wordTimed ? ", word timestamps from the provider" : ""} -> ${path}`,
    );
    files.push({
      sentence: narrations.join(" "),
      voice,
      path,
      durationSeconds: track.durationSeconds,
      ...(model.model ? { model: model.model } : {}),
      ...(track.billedCharacters !== undefined ? { billedCharacters: track.billedCharacters } : {}),
    });
  }
  return { files, ...(total !== undefined ? { billedCharacters: total } : {}) };
};
