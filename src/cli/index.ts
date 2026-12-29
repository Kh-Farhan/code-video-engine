import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  buildUploadPackage,
  loadMetadataConfig,
  METADATA_CONFIG_PATH,
  renderUploadHtml,
  renderUploadMarkdown,
  type MetadataConfig,
} from "../metadata";
import { parseManifest, type Manifest } from "../schema/manifest";
import { MAX_SPEED, MIN_SPEED, YOUTUBE_TITLE_TARGET, type Script } from "../schema/script";
import type { ExplainerVideoProps } from "../scenes/explainerMetadata";
import { presetNames, type PresetName } from "../theme";
import { CHANNEL_ART_OUT_DIR, channelArtOutputs } from "../channel-art/compositions";
import { thumbnailCompositionIds } from "../thumbnail/compositions";
import type { ThumbnailProps } from "../thumbnail/Thumbnail";
import {
  ELEVENLABS_DEFAULT_MODEL,
  ELEVENLABS_DEFAULT_VOICE,
  ELEVENLABS_MODEL_ENV,
  ELEVENLABS_VOICE_ENV,
  elevenLabsModelIds,
  isTtsProviderName,
  ttsProviderNames,
} from "../tts";
import { loadDotEnv } from "./env";
import { loadScriptFile, slugFromPath } from "./loadScript";
import { lintHook, measuredTitleSeconds } from "./hookLint";
import { previewUiSnippets } from "../scenes/visualScenePreview";
import { ensureUiShots, openUiRenderer, pngSize, UI_DEVICE_SCALE } from "../ui/render";
import { lintScript, lintStructure, measuredTimeline } from "./narrationLint";
import { buildManifestFromAudio, manifestToSrt, thumbnailFrame, writeJson } from "./manifest";
import { pipelinePaths } from "./paths";
import { QUEUE_DIR } from "../queue/evidence";
import { CliError, createReporter, type Reporter } from "./progress";
import { BROWSER_EXECUTABLE_ENV, runRemotion } from "./remotion";
import { debugLogger, loadVoiceAudio, runVoice } from "./voice";
import { parseVoices, runScriptVoiceTest, runVoiceTest, VOICE_TEST_DIR } from "./voiceTest";
import { runWhisperSetup } from "./whisperSetup";
import {
  DEFAULT_WHISPER_MODEL,
  DEFAULT_WHISPER_PATH,
  DEFAULT_WHISPER_VERSION,
  WHISPER_MODEL_ENV,
  WHISPER_PATH_ENV,
  WHISPER_VERSION_ENV,
} from "../align/whisper";

const SCRIPTS_DIR = "scripts";

const usage = `Usage:
  pnpm video validate scripts/<slug>.yaml
  pnpm video voice scripts/<slug>.yaml [--provider mock|kokoro|elevenlabs|gemini] [--voice <name>] [--model <id>] [--speed <n>] [--align|--no-align] [--per-scene-audio] [--no-question-chunks] [--debug-tts]
  pnpm video build-manifest scripts/<slug>.yaml
  pnpm video thumbnail scripts/<slug>.yaml
  pnpm video render scripts/<slug>.yaml [--preset short|long] [--provider mock|kokoro|elevenlabs|gemini] [--voice <name>] [--model <id>] [--speed <n>] [--align|--no-align] [--per-scene-audio] [--no-question-chunks] [--debug-tts]
  pnpm video voice-test "<sentence>" ["<sentence>" ...] [--voices am_puck,am_michael,af_heart] [--speed <n>] [--provider kokoro] [--no-question-chunks] [--debug-tts]
  pnpm video voice-test --script scripts/<slug>.yaml --provider elevenlabs [--model <id>] [--voices <id>,<id>] [--direction "[tag]"] [--tag-before "<words>=[tag]"] [--no-tags] [--label <name>] [--out-dir <dir>]
  pnpm video metadata scripts/<slug>.yaml
  pnpm video metadata --all
  pnpm video whisper-setup
  pnpm video channel-art
  pnpm video ui-previews

Options:
  --provider            TTS provider (default: mock; voice-test: kokoro). A script's style.ttsProvider
                        overrides it, except --provider mock, which always wins.
  --voice               Voice for this run, e.g. am_puck for kokoro. Overrides the script's voice setting
                        (and ELEVENLABS_VOICE_ID for elevenlabs).
  --model               ElevenLabs model for this run, e.g. eleven_v4. Overrides style.ttsModel and
                        ELEVENLABS_MODEL_ID. Valid IDs: ${elevenLabsModelIds.join(", ")}.
  --speed               Speaking speed for this run, ${MIN_SPEED} to ${MAX_SPEED} (1 is normal). Overrides voice.speed.
  --align, --no-align   Time captions from the audio with whisper.cpp. On by default when
                        whisper.cpp and its model are installed; falls back to estimated
                        timing with a warning when it cannot run.
  --per-scene-audio     Voice each scene separately and pad between scenes (the old mode).
                        By default the whole script is voiced as one continuous narration:
                        natural pauses are kept (only ones over style.pauses.maxMs are
                        shortened), commas, sentences and scenes get a minimum pause,
                        [pause] / [pause:500] markers insert silence, and scenes are cut
                        at their first word.
  --no-question-chunks  Voice questions together with the text around them instead of as their
                        own request ending in "?" (style.questionChunks, on by default; Kokoro only).
  --debug-tts           Log the exact text of every TTS request, the chunk plan, and for Kokoro
                        each sentence it voices with its phonemes, to trace punctuation.
  --voices              voice-test only: comma-separated voices, one WAV per voice and sentence.
  --script              voice-test only: voice a whole script's narration (all scenes, one track per voice).
  --direction           voice-test --script only: an audio tag put before the first word, e.g.
                        "[Quick, curious, conversational explainer]".
  --tag-before          voice-test --script only: "<words>=[tag]" puts the tag right before the first
                        place those words are said. Repeatable.
  --no-tags             voice-test --script only: strip every audio tag, even for models that perform them.
  --label, --out-dir    voice-test --script only: file name prefix and folder (default ${VOICE_TEST_DIR}/<slug>).
  --preset              Output format: short is 1080x1920, long is 1920x1080 (default: short)
  --browser-executable  Chrome or Chromium binary for rendering. Also read from ${BROWSER_EXECUTABLE_ENV}.
  --all                 metadata only: run for every .yaml script in ${SCRIPTS_DIR}/ and ${QUEUE_DIR}/

API keys (GEMINI_API_KEY, ELEVENLABS_API_KEY) are read from the shell or from a .env file in the repo root.
ElevenLabs model and voice: --model / --voice, else the script (style.ttsModel, voice.elevenlabs), else
${ELEVENLABS_MODEL_ENV} / ${ELEVENLABS_VOICE_ENV} in .env, else ${ELEVENLABS_DEFAULT_MODEL} / ${ELEVENLABS_DEFAULT_VOICE}.

Caption alignment (whisper-setup installs both into ./${DEFAULT_WHISPER_PATH}):
  ${WHISPER_PATH_ENV}     whisper.cpp folder (default: ${DEFAULT_WHISPER_PATH})
  ${WHISPER_VERSION_ENV}  its version (default: ${DEFAULT_WHISPER_VERSION})
  ${WHISPER_MODEL_ENV}        model name (default: ${DEFAULT_WHISPER_MODEL})

Output:
  public/audio/<slug>/          generated narration and voice.json
  public/ui/<hash>.png          ui scene screenshots (headless Chromium), cached by content hash
  out/<slug>/manifest.json      render manifest
  out/<slug>/<slug>-<preset>.mp4, <slug>-<preset>-thumbnail.png, <slug>.srt
  out/<slug>/thumbnail.png      1280x720 thumbnail (headline, topic tag, code snippet)
  out/<slug>/cover.png          1080x1920 Shorts cover frame
  ${VOICE_TEST_DIR}/               voice-test WAVs: <n>-<sentence>-<voice>-<speed>x.wav
  out/<slug>/upload.md          upload kit for YouTube, TikTok and Instagram (also written by render)
  out/<slug>/upload.html        the same kit as a local page with a Copy button per field
  ${CHANNEL_ART_OUT_DIR}/banner.png       2560x1440 channel banner (text inside the 1546x423 safe area)
  ${CHANNEL_ART_OUT_DIR}/profile.png      800x800 profile image, plus profile-98.png to check it small`;

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

type Options = {
  /** undefined: the script's style.ttsProvider, else mock. */
  provider?: string;
  voices?: string;
  debugTts?: boolean;
  questionChunks?: boolean;
  voice?: string;
  model?: string;
  speed?: number;
  script?: string;
  direction?: string;
  tagBefore?: string[];
  noTags?: boolean;
  label?: string;
  outDir?: string;
  preset: PresetName;
  browserExecutable?: string;
  all?: boolean;
  /** undefined: align when whisper.cpp is installed. */
  align?: boolean;
  perSceneAudio?: boolean;
};

/** out/<slug>/manifest.json, when it exists and parses. */
const voicedManifest = (slug: string): Manifest | undefined => {
  const path = pipelinePaths(slug).manifest;
  if (!existsSync(path)) return undefined;
  try {
    const parsed = parseManifest(JSON.parse(readFileSync(path, "utf8")));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

/** Real title narration length from out/<slug>/manifest.json, when it was voiced from this script. */
const voicedTitleSeconds = (script: Script, slug: string): number | undefined => {
  const manifest = voicedManifest(slug);
  return manifest ? measuredTitleSeconds(script, manifest) : undefined;
};

const validateStep = (report: Reporter, path: string): Promise<{ script: Script; slug: string }> =>
  report.step(`Validate ${path}`, () => {
    const slug = slugFromPath(path);
    const errors: string[] = [];
    if (!SLUG_PATTERN.test(slug)) {
      errors.push(`(file name): "${slug}" must be kebab-case, e.g. scripts/use-memo-tips.yaml`);
    }
    let result: ReturnType<typeof loadScriptFile>;
    try {
      result = loadScriptFile(path);
    } catch (err) {
      throw new CliError(`Cannot read ${path}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!result.success) errors.push(...result.errors);
    const music = result.success ? result.data.music : undefined;
    const musicPath = music ? join(pipelinePaths(slug).publicDir, music.file) : undefined;
    if (musicPath && !existsSync(musicPath)) {
      errors.push(`music.file: ${musicPath} does not exist (paths are relative to public/)`);
    }
    if (errors.length > 0 || !result.success) {
      throw new CliError(
        `${path} is invalid (${errors.length} ${errors.length === 1 ? "problem" : "problems"}):\n${errors.map((e) => `  - ${e}`).join("\n")}`,
      );
    }
    const counts = result.data.scenes.reduce<Record<string, number>>((acc, s) => {
      acc[s.type] = (acc[s.type] ?? 0) + 1;
      return acc;
    }, {});
    report.info(`"${result.data.title}" (${slug})`);
    report.info(
      `${result.data.scenes.length} scenes: ${Object.entries(counts).map(([t, n]) => `${n} ${t}`).join(", ")}`,
    );
    if (musicPath) report.info(`music: ${musicPath}, ducked under narration`);
    const metaTitle = result.data.meta?.youtubeTitle;
    if (metaTitle && [...metaTitle].length >= YOUTUBE_TITLE_TARGET) {
      report.info(
        `warning: meta.youtubeTitle is ${[...metaTitle].length} characters; keep it under ${YOUTUBE_TITLE_TARGET} so it is not cut off`,
      );
    }
    const hook = lintHook(result.data, { titleSeconds: voicedTitleSeconds(result.data, slug) });
    for (const w of hook) report.info(`warning: ${w.message}`);
    report.info(
      hook.length === 0
        ? "hook: title heading, topic tag and size meet the Shorts standard"
        : `hook: ${hook.length} ${hook.length === 1 ? "warning" : "warnings"} (see above)`,
    );
    const lint = lintScript(result.data);
    for (const w of lint) report.info(`warning: ${w.message}`);
    report.info(
      lint.length === 0
        ? "narration: no pacing warnings"
        : `narration: ${lint.length} pacing ${lint.length === 1 ? "warning" : "warnings"} (add commas, split sentences, add [pause] or shorten questions)`,
    );
    const voiced = voicedManifest(slug);
    const structure = lintStructure(result.data, voiced ? measuredTimeline(result.data, voiced) : undefined);
    for (const w of structure) report.info(`warning: ${w.message}`);
    report.info(
      structure.length === 0
        ? "structure: short hook, guess and reveal on time, code fits a phone"
        : `structure: ${structure.length} ${structure.length === 1 ? "warning" : "warnings"} (see above)`,
    );
    return { script: result.data, slug };
  });

const voiceStep = (report: Reporter, script: Script, slug: string, o: Options) =>
  report.step(`Generate narration${o.perSceneAudio ? " (per scene)" : ""}`, () =>
    runVoice(script, slug, o.provider, pipelinePaths(slug), report, o.voice, o.speed, {
      mode: o.align,
      perSceneAudio: o.perSceneAudio,
      debugTts: o.debugTts,
      ...(o.questionChunks !== undefined ? { questionChunks: o.questionChunks } : {}),
      ...(o.model ? { model: o.model } : {}),
    }),
  );

/** Renders (or reuses) the screenshots of every `ui` scene. */
const uiStep = (report: Reporter, script: Script, slug: string) =>
  report.step("Render UI snapshots", async () => {
    if (!script.scenes.some((s) => s.type === "ui")) {
      report.info("no ui scenes");
      return [];
    }
    try {
      return await ensureUiShots(script, { publicDir: pipelinePaths(slug).publicDir, log: (m) => report.info(m) });
    } catch (err) {
      throw new CliError(err instanceof Error ? err.message : String(err));
    }
  });

const manifestStep = (report: Reporter, script: Script, slug: string): Promise<Manifest> =>
  report.step("Build manifest", async () => {
    const paths = pipelinePaths(slug);
    const audio = await loadVoiceAudio(script, paths);
    // Cached by content hash, so this is instant after `voice` rendered them.
    const ui = script.scenes.some((s) => s.type === "ui")
      ? await ensureUiShots(script, { publicDir: paths.publicDir, log: (m) => report.info(m) }).catch((err: unknown) => {
          throw new CliError(err instanceof Error ? err.message : String(err));
        })
      : [];
    const manifest = buildManifestFromAudio(script, slug, audio, undefined, ui);
    await writeJson(paths.manifest, manifest);
    report.info(
      manifest.narration
        ? `one continuous narration track (${manifest.narration.src}), scenes cut at their first word`
        : "per-scene audio, padded between scenes",
    );
    manifest.scenes.forEach((s, i) =>
      report.info(
        `scene ${i + 1} (${s.scene.type}): ${s.durationInFrames} frames, ${s.captions.cues.length} caption words (${s.words?.source ?? "estimated"} timing)`,
      ),
    );
    const total = manifest.scenes.reduce((sum, s) => sum + s.durationInFrames, 0);
    report.info(`total ${total} frames (${(total / manifest.fps).toFixed(1)}s at ${manifest.fps} fps) -> ${paths.manifest}`);
    return manifest;
  });

const renderSteps = async (report: Reporter, manifest: Manifest, options: Options) => {
  const { preset } = options;
  const paths = pipelinePaths(manifest.slug);
  const compositionId = `ExplainerVideo-${preset}`;
  const browserExecutable = options.browserExecutable ?? process.env[BROWSER_EXECUTABLE_ENV];

  await report.step(`Render video (${preset})`, async () => {
    const props: ExplainerVideoProps = { manifest, preset, withAudio: true };
    await writeJson(paths.props(preset, "video"), props);
    await runRemotion("render", compositionId, paths.video(preset), [], {
      propsPath: paths.props(preset, "video"),
      browserExecutable,
    });
    report.info(`-> ${paths.video(preset)}`);
  });

  await report.step(`Render thumbnail (${preset})`, async () => {
    const frame = thumbnailFrame(manifest);
    const props: ExplainerVideoProps = { manifest, preset, withAudio: false, withCaptions: false };
    await writeJson(paths.props(preset, "still"), props);
    await runRemotion("still", compositionId, paths.thumbnail(preset), [`--frame=${frame}`], {
      propsPath: paths.props(preset, "still"),
      browserExecutable,
    });
    report.info(`frame ${frame} of the title scene -> ${paths.thumbnail(preset)}`);
  });

  await report.step("Write captions (.srt)", async () => {
    const srt = manifestToSrt(manifest);
    await writeFile(paths.srt, srt);
    report.info(`${srt.split("\n\n").filter(Boolean).length} cues -> ${paths.srt}`);
  });
};

const loadConfig = (path = METADATA_CONFIG_PATH): MetadataConfig => {
  try {
    return loadMetadataConfig(path);
  } catch (err) {
    throw new CliError(err instanceof Error ? err.message : String(err));
  }
};

const metadataStep = (report: Reporter, script: Script, slug: string, config = loadConfig()) =>
  report.step("Write upload metadata", async () => {
    const paths = pipelinePaths(slug);
    const pkg = buildUploadPackage(script, slug, config, { video: paths.video("short"), cover: paths.cover });
    await mkdir(paths.outDir, { recursive: true });
    await writeFile(paths.upload, renderUploadMarkdown(pkg));
    await writeFile(paths.uploadHtml, renderUploadHtml(pkg));
    for (const warning of pkg.warnings) report.info(`warning: ${warning}`);
    report.info(`YouTube, TikTok, Instagram -> ${paths.upload}, ${paths.uploadHtml}`);
  });

/** Every .yaml or .yml file in scripts/ and scripts/queue/, sorted by name. */
const allScriptPaths = async (): Promise<string[]> =>
  (await Promise.all([SCRIPTS_DIR, QUEUE_DIR].map(scriptPathsIn))).flat();

const scriptPathsIn = async (dir: string): Promise<string[]> =>
  (existsSync(dir) ? await readdir(dir) : [])
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => join(dir, f));

/** Runs `metadata` for every script; a broken script is reported and the rest still run. */
const runMetadataAll = async (): Promise<number> => {
  const paths = await allScriptPaths();
  if (paths.length === 0) throw new CliError(`No .yaml scripts found in ${SCRIPTS_DIR}/ or ${QUEUE_DIR}/`);
  const failed: string[] = [];
  for (const path of paths) {
    try {
      await commands.metadata.run(createReporter(commands.metadata.steps), path);
    } catch (err) {
      if (!(err instanceof CliError)) throw err;
      console.error(`\nError: ${err.message}`);
      failed.push(path);
    }
  }
  const ok = paths.length - failed.length;
  console.log(`\nWrote upload metadata for ${ok} of ${paths.length} scripts.`);
  if (failed.length > 0) console.error(`Failed: ${failed.join(", ")}`);
  return failed.length > 0 ? 1 : 0;
};

/** The designed stills: 1280x720 thumbnail and 1080x1920 Shorts cover. Needs no audio. */
const thumbnailSteps = async (
  report: Reporter,
  script: Script,
  slug: string,
  browserExecutable = process.env[BROWSER_EXECUTABLE_ENV],
) => {
  const paths = pipelinePaths(slug);
  const props: ThumbnailProps = { script };
  await writeJson(paths.thumbnailProps, props);
  const stills = [
    { label: "Render thumbnail (1280x720)", id: thumbnailCompositionIds.landscape, out: paths.thumbnailImage },
    { label: "Render Shorts cover (1080x1920)", id: thumbnailCompositionIds.cover, out: paths.cover },
  ];
  for (const { label, id, out } of stills) {
    await report.step(label, async () => {
      await runRemotion("still", id, out, [], { propsPath: paths.thumbnailProps, browserExecutable });
      report.info(`-> ${out}`);
    });
  }
};

/** Channel banner and profile image. Needs no script. */
const channelArtSteps = async (report: Reporter, browserExecutable = process.env[BROWSER_EXECUTABLE_ENV]) => {
  await mkdir(CHANNEL_ART_OUT_DIR, { recursive: true });
  for (const output of channelArtOutputs) {
    const out = join(CHANNEL_ART_OUT_DIR, output.file);
    const extra = "scale" in output ? [`--scale=${output.scale}`] : [];
    await report.step(output.label, async () => {
      await runRemotion("still", output.id, out, extra, { browserExecutable });
      report.info(`-> ${out}`);
    });
  }
};

const commands = {
  validate: { steps: 1, run: async (r: Reporter, path: string) => void (await validateStep(r, path)) },
  voice: {
    steps: 3,
    run: async (r: Reporter, path: string, o: Options) => {
      const { script, slug } = await validateStep(r, path);
      await voiceStep(r, script, slug, o);
      await uiStep(r, script, slug);
    },
  },
  "build-manifest": {
    steps: 2,
    run: async (r: Reporter, path: string) => {
      const { script, slug } = await validateStep(r, path);
      await manifestStep(r, script, slug);
    },
  },
  thumbnail: {
    steps: 3,
    run: async (r: Reporter, path: string, o: Options) => {
      const { script, slug } = await validateStep(r, path);
      await thumbnailSteps(r, script, slug, o.browserExecutable);
    },
  },
  render: {
    steps: 10,
    run: async (r: Reporter, path: string, o: Options) => {
      const { script, slug } = await validateStep(r, path);
      // Read the config up front so a broken one fails before the slow render.
      const config = loadConfig();
      await voiceStep(r, script, slug, o);
      await uiStep(r, script, slug);
      const manifest = await manifestStep(r, script, slug);
      await renderSteps(r, manifest, o);
      await thumbnailSteps(r, script, slug, o.browserExecutable);
      await metadataStep(r, script, slug, config);
      console.log(`\nFinished: ${pipelinePaths(slug).outDir}/`);
    },
  },
  "channel-art": {
    steps: channelArtOutputs.length,
    run: async (r: Reporter, _path?: string, o?: Options) => {
      await channelArtSteps(r, o?.browserExecutable);
      console.log(`\nFinished: ${CHANNEL_ART_OUT_DIR}/`);
    },
  },
  "ui-previews": {
    steps: 1,
    run: async (r: Reporter) => {
      await r.step("Render ui preview screenshots", async () => {
        const renderer = await openUiRenderer().catch((err: unknown) => {
          throw new CliError(err instanceof Error ? err.message : String(err));
        });
        try {
          for (const [name, html] of Object.entries(previewUiSnippets)) {
            const out = join("public", "previews", `ui-${name}.png`);
            const png = await renderer.render(html);
            await mkdir(dirname(out), { recursive: true });
            await writeFile(out, png);
            const { width, height } = pngSize(png);
            r.info(`${out}: ${width / UI_DEVICE_SCALE}x${height / UI_DEVICE_SCALE} CSS px (update previewUiShots if it changed)`);
          }
        } finally {
          await renderer.close();
        }
      });
    },
  },
  "whisper-setup": {
    steps: 2,
    run: async (r: Reporter) => {
      await runWhisperSetup(r);
    },
  },
  metadata: {
    steps: 2,
    run: async (r: Reporter, path: string) => {
      const { script, slug } = await validateStep(r, path);
      await metadataStep(r, script, slug);
    },
  },
} as const;

const isCommand = (name: string): name is keyof typeof commands => name in commands;

const parseOptions = (argv: string[]): { positionals: string[]; options: Options } => {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      provider: { type: "string" },
      voice: { type: "string" },
      model: { type: "string" },
      voices: { type: "string" },
      script: { type: "string" },
      direction: { type: "string" },
      "tag-before": { type: "string", multiple: true },
      tags: { type: "boolean" },
      label: { type: "string" },
      "out-dir": { type: "string" },
      "debug-tts": { type: "boolean" },
      "question-chunks": { type: "boolean" },
      speed: { type: "string" },
      preset: { type: "string", default: "short" },
      "browser-executable": { type: "string" },
      all: { type: "boolean" },
      align: { type: "boolean" },
      "per-scene-audio": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return { positionals: ["--help"], options: { preset: "short" } };
  if (values.provider !== undefined && !isTtsProviderName(values.provider)) {
    throw new CliError(`Unknown provider "${values.provider}". Use one of: ${ttsProviderNames.join(", ")}.`);
  }
  const speed = values.speed === undefined ? undefined : Number(values.speed);
  if (speed !== undefined && !(speed >= MIN_SPEED && speed <= MAX_SPEED)) {
    throw new CliError(`--speed must be a number from ${MIN_SPEED} to ${MAX_SPEED}, got "${values.speed}".`);
  }
  if (!(presetNames as readonly string[]).includes(values.preset)) {
    throw new CliError(`Unknown preset "${values.preset}". Use one of: ${presetNames.join(", ")}.`);
  }
  return {
    positionals,
    options: {
      provider: values.provider,
      voice: values.voice,
      model: values.model,
      voices: values.voices,
      script: values.script,
      direction: values.direction,
      tagBefore: values["tag-before"],
      noTags: values.tags === false,
      label: values.label,
      outDir: values["out-dir"],
      debugTts: values["debug-tts"],
      questionChunks: values["question-chunks"],
      speed,
      preset: values.preset as PresetName,
      browserExecutable: values["browser-executable"],
      all: values.all,
      align: values.align,
      perSceneAudio: values["per-scene-audio"],
    },
  };
};

const main = async (argv: string[]): Promise<number> => {
  try {
    loadDotEnv();
    const { positionals, options } = parseOptions(argv);
    const [command, path] = positionals;
    if (!command || command === "--help") {
      console.log(usage);
      return command ? 0 : 1;
    }
    if (command === "voice-test") {
      const report = createReporter(1);
      await report.step("Voice test", async () => {
        if (options.script) {
          const scriptPath = options.script;
          const loaded = loadScriptFile(scriptPath);
          if (!loaded.success) throw new CliError(`${scriptPath} is invalid:\n${loaded.errors.map((e) => `  - ${e}`).join("\n")}`);
          const result = await runScriptVoiceTest(report, {
            script: loaded.data,
            slug: slugFromPath(scriptPath),
            voices: parseVoices(options.voices ?? options.voice),
            provider: options.provider ?? loaded.data.style?.ttsProvider ?? "kokoro",
            ...(options.model ? { model: options.model } : {}),
            ...(options.speed !== undefined ? { speed: options.speed } : {}),
            ...(options.direction ? { direction: options.direction } : {}),
            tagBefore: options.tagBefore ?? [],
            stripTags: !!options.noTags,
            ...(options.label ? { label: options.label } : {}),
            ...(options.outDir ? { outDir: options.outDir } : {}),
            ...(options.debugTts ? { debug: debugLogger(report) } : {}),
          });
          console.log(`\n${result.files.length} ${result.files.length === 1 ? "file" : "files"}:`);
          for (const f of result.files) {
            console.log(`  ${f.path}  (${f.durationSeconds.toFixed(2)}s, ${f.billedCharacters ?? "unknown"} characters billed)`);
          }
          console.log(`characters billed in total: ${result.billedCharacters ?? "unknown"}`);
          return;
        }
        const files = await runVoiceTest(report, {
          sentences: positionals.slice(1),
          voices: parseVoices(options.voices),
          provider: options.provider ?? "kokoro",
          ...(options.speed !== undefined ? { speed: options.speed } : {}),
          ...(options.questionChunks !== undefined ? { questionChunks: options.questionChunks } : {}),
          ...(options.debugTts ? { debug: debugLogger(report) } : {}),
        });
        console.log(`\n${files.length} ${files.length === 1 ? "file" : "files"} in ${VOICE_TEST_DIR}/:`);
        for (const f of files) console.log(`  ${f.path}`);
      });
      return 0;
    }
    if (!isCommand(command)) throw new CliError(`Unknown command: ${command}\n\n${usage}`);
    if (options.all) {
      if (command !== "metadata") throw new CliError(`--all only works with metadata, not ${command}.`);
      if (path) throw new CliError("metadata: pass a script path or --all, not both.");
      return await runMetadataAll();
    }
    if (command === "whisper-setup" || command === "ui-previews") {
      await commands[command].run(createReporter(commands[command].steps));
      return 0;
    }
    if (command === "channel-art") {
      if (path) throw new CliError("channel-art takes no script path.");
      await commands[command].run(createReporter(commands[command].steps), undefined, options);
      return 0;
    }
    if (!path) throw new CliError(`${command}: missing script path\n\n${usage}`);
    const { steps, run } = commands[command];
    await run(createReporter(steps), path, options);
    return 0;
  } catch (err) {
    if (err instanceof CliError || (err instanceof Error && err.name === "TtsError")) {
      console.error(`\nError: ${err.message}`);
      return 1;
    }
    if (err instanceof TypeError && "code" in err && String(err.code).startsWith("ERR_PARSE_ARGS")) {
      console.error(`\nError: ${err.message}\n\n${usage}`);
      return 1;
    }
    throw err;
  }
};

process.exitCode = await main(process.argv.slice(2));
