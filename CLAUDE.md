# Code Video Engine

A pipeline that turns a short written script into a finished developer explainer video (Shorts 9:16 and long-form 16:9), built with Remotion (React). Goal: near-zero manual editing per video.

## How it works

1. Author writes `scripts/<slug>.yaml` (scenes with narration + visuals).
2. CLI validates the script (and lints narration pacing: warnings only), voices the whole script as one continuous narration track (each question sent to Kokoro as its own chunk ending in "?" unless `style.questionChunks: false`, natural pauses kept, leading silence trimmed so speech starts within 0.15s of frame 0, only pauses over 700ms shortened to 450ms, minimum pauses after commas, sentences and scenes, `[pause]` markers turned into silence), times every word (whisper alignment, else estimated inside the provider's sentence spans), derives scene timing from the words, renders each `ui` scene's HTML in headless Chromium (cached by content hash in `public/ui/`), writes a render manifest. `--per-scene-audio` keeps the old one-file-per-scene mode with padding.
3. Remotion composition reads the manifest and renders scenes in sequence with captions.
4. Output lands in `out/<slug>/` (video, thumbnail still, captions .srt).

## Stack

- Remotion (latest stable), React, TypeScript (strict)
- Zod for script/manifest schemas
- Shiki for code syntax highlighting
- pnpm
- Vitest for unit tests

Before using any Remotion API, check the current Remotion docs. Do not rely on memory for API names or signatures; versions change.

## Repo layout and ownership

Each folder is owned by one workstream so parallel sessions do not conflict. Only touch files outside your folder when the task says so.

```
src/
  schema/        Script + manifest Zod schemas and types (shared contract)
  scenes/        Scene components: TitleScene, CodeScene, TextScene, ListScene, OutroScene, CompareScene, KeywordScene, OutputScene, FlowScene, StatScene, PromptScene, UiScene, GuessScene
  components/    Reusable visual pieces: CodeBlock, LineHighlight, TypingCode, Caption, ProgressBar, BackgroundMusic, Backdrop, BrandHandle
  captions/      Caption timing + SRT export
  align/         whisper.cpp word timing: transcribe, align to narration, cache, highlight cues
  tts/           TTS provider adapters (interface + implementations + mock)
  ui/            Headless Chromium (playwright-core) rendering of `ui` scene snippets, cached by content hash
  cli/           Command line entry: validate, voice, build-manifest, render, metadata
  metadata/      Template-based upload kit per platform (YouTube, TikTok, Instagram), markdown + HTML
  theme/         Colors, fonts, spacing, aspect-ratio presets
  queue/         Gate for drafted scripts: evidence runner, queue checks, covered topics, PR table, weekly batch, publish log (`pnpm queue`)
  channel-art/   YouTube channel banner (2560x1440) and profile image (800x800) stills
  Root.tsx       Composition registration
scripts/         Video scripts (.yaml)
  queue/         Drafted scripts, added only by a merged pull request (`/draft-week`)
  evidence/      One folder per queued script: prompt, untouched AI code, test and result, or tool drop sources
  archive/       Published and retired scripts, and the example fixtures the tests load
public/          Static assets (fonts, music, generated audio goes in public/audio/<slug>/, ui screenshots in public/ui/, committed preview screenshots in public/previews/)
out/             Render output (gitignored)
```

## Shared contract (do not change without updating all consumers)

`src/schema/script.ts` defines the script format. Scene types:

- `title`: heading, optional subheading (shown above the heading as a small-caps topic tag, e.g. JAVASCRIPT; nothing when absent). The hook: fully readable on frame 0 (no zoom/blur in, it only settles from scale 0.96), block centered at about 39% of the frame height inside the visual zone. Text headings fill 85% of the frame width in `short`, at most 3 lines; code in them (bracket groups, `'quoted'`, camelCase, `a.b`, `typeof`/`null`/`===`, or backticks) is drawn as syntax-colored pills. A code heading (`<code> gives|returns|is|=== <code>`) puts input and result on separate lines in JetBrains Mono ExtraBold, longest line at 90% of the width, joined by an accent arrow (or the operator), with the surprise (changed list items, else the whole result) in red (`src/scenes/titleHeading.ts`)
- `code`: language, code, optional `highlight` steps (array of line ranges shown in order, each with an optional `cue`: a narration word the step starts on), optional `typing: true`
- `text`: one or two short sentences on screen
- `list`: up to 4 short items revealed one at a time
- `outro`: call to action. Optional and discouraged for Shorts: viewers leave at the outro card, so a Short ends on its payoff (`validate` warns about an outro; scripts 38 on have none) and the call to action lives in the upload kit. The last line leads into the hook instead of repeating it ("..., which is why" or "..., and that's why", then the replay says the hook), since the Short loops straight back to it
- `compare`: wrong vs right, two short code blocks (`code`, with `language`) or two short `label`s; red cross side first, then green check
- `keyword`: 1 to 3 words of big kinetic text, the one idea to remember (not a sentence, not the narration)
- `output`: terminal panel, optional `command`, 1 to 6 `lines` revealed one by one
- `flow`: 2 to 4 `steps` as boxes joined by arrows, revealed in order
- `stat`: one big `value` with a small `label`, optional earlier `from` value struck through
- `prompt`: a chat card with a `prompt` to an AI coding assistant, typed in over about 1.5s, optional short `reply` bubble after a thinking beat, optional `label` (default "Prompt"). Generic styling: no product names or logos
- `ui`: real rendered UI. `html` is a self-contained HTML/CSS snippet (a fragment or a full document), optional `afterHtml` for a before/after and optional `cue` (needs `afterHtml`). `voice` and `build-manifest` render each snippet in headless Chromium at 1080 CSS px wide (2x pixels) with page scripts off, the network blocked and the bundled Inter / JetBrains Mono standing in for common system fonts (Arial, Helvetica, system-ui, Menlo...), and cache it as `public/ui/<hash>.png`; the manifest scene gets `ui` (paths and sizes). The scene fits the screenshot to the visual zone; with `afterHtml` it shows BEFORE (red tag), then wipes to AFTER (green tag) on the cue word (else at 60% of the scene). Chromium: `pnpm exec playwright-core install chromium` once, or set `UI_BROWSER_EXECUTABLE`. React components are not supported: render them to static HTML yourself and paste that
- `guess`: a prediction moment. `question`, exactly 2 `options`, `answer` (written exactly as one option), optional `cue`. Both options show as big buttons, pulse gently from the end of the word before the cue (put a `[pause]` there) until the cue word, then the answer turns green with a check and the other fades. Without a cue the reveal is at 60% of the scene. A cue resolves to the first time the word is spoken, so pick a word that is not in the question

On-screen visuals must add something the captions do not. `text` stays supported but use it rarely, only for a short on-screen phrase that differs from the narration.

Every scene has `narration` (string). Narration may contain pause markers, `[pause]` (300ms by default) or `[pause:500]` (ms, 50 to 3000): synthesis is split at them and silence inserted. Markers are stripped from captions, SRT, alignment and upload metadata (`stripPauseMarkers` in `src/schema/pauses.ts`; `sanitizeCaptionText` does it for captions). Narration may also contain inline audio tags, e.g. `[excited]` or `[Quick, curious, conversational explainer]` (a tag starts with a letter; `src/schema/audioTags.ts`): they are sent only to ElevenLabs models that perform them (eleven_v4, eleven_v4_turbo, eleven_v3), stripped for every other provider and model, and stripped from captions, SRT, alignment, upload metadata and word counts (`stripNarrationMarkup`). Do not use them in scripts: `[excited]` made the voice sound odd, so punctuation and `[pause]` do that work. Durations are never hand-written. With continuous narration (the default) a scene starts on its first spoken word and ends where the next scene's first word starts; the last scene runs at most 0.5s past the last word (`NARRATION_TAIL_SECONDS`), and in `short` its final 0.4s fade into a still of frame 0 (`LoopBridge`) so the replay loops seamlessly. No static end frames. With `--per-scene-audio` they come from each scene's audio plus padding.

A script may also set `meta` (all optional: `youtubeTitle` under 60 chars and at most 100, `thumbnail` (thumbnail and Shorts cover headline, at most 8 words; otherwise the title scene heading is used whole, or the script title if the heading does not fit), `hook`, `summary` of 1 or 2 sentences, `commentQuestion` (the pinned comment, one line ending in `?`, default "What did you guess before the reveal?"; the fix code goes under it), `fixCode`, `topicTags`), which drives the upload kit (the YouTube description ends with the channel call to action from `metadata.config.json`); missing fields are generated from the scenes. A script may also set `style` (`look`: grid, aurora or classic; `captions`: pop or box; `questionChunks` (default true), `ttsProvider` (one provider for the whole video, overrides `--provider` except `mock`), `ttsModel` (ElevenLabs model ID, see below), `pauses`: `maxMs` 700, `shortenToMs` 450, `commaMs` 150, `sentenceMs` 300, `sceneMs` 350, `markerMs` 300, defaults in `src/tts/pauses.ts`), `brand` (`handle`), `voice` (optional voice name or ID per provider: `kokoro`, `gemini`, `elevenlabs`) and `music` (`file` relative to `public/`, optional `volume` and `duckedVolume`). The music loops under the whole video and is ducked while narration speaks.

`src/schema/manifest.ts` defines the render manifest: optional top-level `narration` (one track for the whole video, from frame 0); per scene, the audio file path (only without `narration`), duration in frames, word-level or sentence-level caption timings, and `words` (Remotion `Caption[]` in ms, `source` "aligned" from whisper.cpp or "estimated"). Optional top-level `music` holds the track path and its resolved levels, `style` the resolved look and caption style, and `brand` the handle.

## Shorts standard (the first second)

About 70% of viewers swipe away in the first second, so every Short follows these rules. Layout is enforced in code (`TitleScene`, `src/scenes/titleHeading.ts`, `src/captions/layout.ts`); content is checked by `pnpm video validate` (hook warnings from `src/cli/hookLint.ts`; `tests/hookLint.test.ts` fails if a numbered script breaks them).

- Scene 1 is a `title` scene. Its heading is fully readable on frame 0: no fade, blur or zoom from zero, only a settle from scale 0.96.
- Heading: as large as fits, at most 3 lines, white, centered at about 39% of the frame height in the visual zone. Text headings fill 85% of the frame width; aim for 90px or more in `short` (validate warns below that: shorten the heading).
- Code headings are written `<input> gives <result>` (or `returns`, `is`, `===`): input and result on separate lines in the bold code font at 90% width, an accent arrow between them, the surprising part of the result in red.
- Text headings are 6 words or fewer (punctuation-only tokens like `+` or `===` do not count; code headings are exempt). Keep the concrete symptom ("Switched users. Form didn't reset."), never a generic label ("Fix React Form Bugs").
- Title narration is one short line of 2.2 seconds or less: estimated from word count at 150 wpm times `voice.speed` (plus `[pause]` markers), or measured from `out/<slug>/manifest.json` when it was voiced from the same narration. About 5 words at speed 1. The rest of the setup goes at the start of scene 2's narration (keep highlight `cue` words out of it so cues still resolve to the right word).
- `subheading` is a 1 to 4 word topic tag shown in small caps above the heading (JavaScript, React state, Interview question). Never a sentence.
- Narration speech starts within 0.15s of frame 0 (leading silence is trimmed); the first spoken line is the hook.
- Content and captions are centered on the frame: in `short` both use the larger platform side inset (144px) on both sides.

## Conventions

- Functional components, named exports, no default exports except where Remotion requires them.
- All timing in frames, derived from fps in `src/theme`. Never hardcode seconds inside components.
- Animations must be deterministic (driven by the current frame only). No `Math.random`, no `Date`, no CSS transitions.
- Two presets: `short` (1080x1920) and `long` (1920x1080). Every scene must look right in both.
- Text must stay readable on a phone: minimum 48px body text in `short`.
- No em dashes in any user-facing text, captions, or generated copy.

## ElevenLabs model and voice

One source of truth, in this order: `--model` / `--voice` flag, then the script (`style.ttsModel`, `voice.elevenlabs`), then `ELEVENLABS_MODEL_ID` / `ELEVENLABS_VOICE_ID` in `.env`, then `eleven_multilingual_v2` / `eVbXsk380msCd98VvvmQ` (Brady J, the channel voice). Unpublished scripts set no voice, so `.env` decides. Known models and what each accepts live in `src/tts/elevenlabsModels.ts` (an unknown ID fails); only supported voice settings are sent (eleven_v4 takes no speed or style, so `voice.speed` is not sent to it). The model is part of the audio cache key. Every voice and render run prints the provider, model and voice. Requests use the with-timestamps endpoint: its word timings time the captions (whisper is the fallback), and the `character-cost` header is logged as characters billed.

## Weekly drafting

`/draft-week` (`.claude/skills/draft-week/`) is run by hand in Claude Code on Saturdays. It drafts 7 scripts into `scripts/queue/` with evidence in `scripts/evidence/<slug>/` and opens a pull request. Nothing drafts scripts automatically: no workflow may call the Anthropic API, and `draft-scripts.yml` must not exist (`tests/queue.test.ts` checks both). Only scripts merged into `scripts/queue/` on the default branch may go into a weekly batch: `pnpm queue batch` compares each script and its evidence with `origin/main` and renders nothing if one differs. It is run by hand, prints the characters it would voice, and spends ElevenLabs credits only with `--yes` (never add it unless the user asks for a paid run; `--provider mock` is free). `pnpm queue published <slug>` adds a video to `publish-log.json` and moves its script to the archive.

`/post-week` (`.claude/skills/post-week/`) is run by hand after the batch. `pnpm queue posts` plans one post a day into `out/posts.json` (only videos voiced with ElevenLabs), with `cover.png` as the cover on both platforms: the YouTube thumbnail, and the first frame of an Instagram copy of the video (`src/queue/instagramVideo.ts`, since vidIQ has no Reel cover field). YouTube ignores a Shorts cover that arrives before the video is processed, so the skill sets it again in YouTube Studio after the upload. Then the skill uploads and schedules them on YouTube and Instagram through the vidIQ connector. It schedules nothing until the user has seen the whole plan and approved it. No platform keys are stored in this repo.

`pnpm queue check` holds queued scripts to stricter rules than `validate`, and every finding is an error, also in `pnpm test`: all lint warnings, guess by 7.5s, reveal by 10s, 30s or under (tool drops 40s), no audio tags, eleven_v4, a loop ending, on-screen code and prompts found in the evidence, a test that failed on the AI's code and passes on the fix, and tool drops released in the last 30 days with official sources. AI code in `scripts/evidence/` stays exactly as generated: do not fix, format or type-check it.

## Secrets and network

- TTS keys come from env vars (`ELEVENLABS_API_KEY`, `GEMINI_API_KEY`). Never commit keys. In a cloud session the ElevenLabs key is injected by the network proxy; run with `NODE_USE_ENV_PROXY=1` so Node's fetch uses the proxy.
- If the environment has no network or no keys, use the `mock` TTS provider (generates silent audio of an estimated length from word count). All tests must pass with the mock provider. Whisper alignment is tested with fixture JSON in `tests/fixtures/whisper/`, never a real model.

## Commands

- `pnpm dev` : Remotion Studio preview
- `pnpm test` : Vitest
- `pnpm typecheck` : tsc --noEmit
- `pnpm video validate scripts/<slug>.yaml` (also prints narration pacing warnings: sentences over 16 words with no comma, then/so/but/which/because/instead with no pause before them in sentences over 10 words, questions over 10 words (rephrase as a short yes/no or either/or question), `[pause]` markers inside a question, statements of 3 words or fewer, a sentence 80% or more the same as the scene's title heading, keyword or text, 3 or more sentences in a row under 5 words each, and a last line that repeats the hook (the Short loops straight into it, so end on a lead-in the hook completes): write narration as complete sentences, not the on-screen fragments read aloud. Then structure warnings (`lintStructure` in `src/cli/narrationLint.ts`, timings measured from `out/<slug>/manifest.json` when voiced from the same narration, else estimated): first sentence over 6 words, no `guess` scene or one starting after 9s, the first reveal (guess answer or `output` scene) after 10s or missing, and any `code` scene over 6 lines)
- `pnpm video voice scripts/<slug>.yaml --provider mock|kokoro|elevenlabs|gemini`
- `pnpm video render scripts/<slug>.yaml --preset short|long` (`voice` and `render` take `--align` / `--no-align`, `--per-scene-audio`, `--no-question-chunks` and `--debug-tts`, which logs the exact text of every TTS request and Kokoro's phonemes)
- `pnpm video voice-test "<sentence>" ["<sentence>" ...] --voices am_puck,am_michael,af_heart --speed 1.1` : one WAV per sentence and voice in `out/voice-test/` (Kokoro by default), through the real narration pipeline
- `pnpm video voice-test --script scripts/<slug>.yaml --provider elevenlabs [--model eleven_v4] [--voices id,id] [--direction "[tag]"] [--tag-before "<words>=[tag]"] [--no-tags] [--label a] [--out-dir out/voice-test/x]` : a whole script's narration per voice, with characters billed logged per file
- `pnpm video whisper-setup` : installs whisper.cpp + model into `./whisper.cpp` for caption alignment
- `pnpm video metadata scripts/<slug>.yaml` (or `--all`) : writes the upload kit `out/<slug>/upload.md` and `upload.html` (YouTube, TikTok, Instagram), using channel settings from `metadata.config.json`. `render` writes it too
- `pnpm video ui-previews` : re-renders the committed `public/previews/ui-*.png` used by the `ui` Studio preview (update `previewUiShots` if the printed size changes)
- `pnpm queue topics` | `evidence <slug>` | `check [<slug> ...]` | `table --repo <owner/name> [<slug> ...]` | `batch [--yes]` | `posts --from <date> --at <HH:MM> --tz <Area/City>` | `published <slug>` : covered topics and next number, run the evidence test on the AI's code and the fix, check queued scripts, PR table, render the week, plan the posts, log a published video
- `pnpm video channel-art` : renders `out/channel-art/banner.png`, `profile.png` and a 98px `profile-98.png` preview

## Definition of done for any task

- `pnpm typecheck` and `pnpm test` pass.
- New components have a Studio composition or story-like example so they can be previewed.
- If rendering is possible in this environment, render a still frame (`remotion still`) of the new work and confirm it is not blank. If rendering is not possible (no headless browser), say so in the PR description instead of skipping silently.
- PR description lists what changed, what was not done, and how to preview it.
