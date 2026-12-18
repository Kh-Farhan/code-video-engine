import { distributeWordTimings } from "../captions/timing";
import { splitWords } from "../captions/text";
import { wordsToCues } from "../captions/scene";
import type { Manifest, ManifestUi } from "../schema/manifest";
import { splitAtPauseMarkers } from "../schema/pauses";
import type {
  CompareScene,
  FlowScene,
  GuessScene,
  KeywordScene,
  OutputScene,
  PromptScene,
  Scene,
  StatScene,
  UiScene,
} from "../schema/script";
import { FPS, SCENE_PADDING_FRAMES } from "../theme";
import { estimatePreviewFrames } from "./codeScenePreview";

/**
 * HTML for the `ui` preview: a signup field before and after an AI
 * accessibility pass. `pnpm video ui-previews` renders them to
 * public/previews/ (committed, so Studio needs no browser step).
 */
export const previewUiSnippets = {
  before: `<div style="padding:72px 80px;background:#f4f5f7;font-family:Inter">
  <div style="background:#fff;border-radius:20px;padding:56px;box-shadow:0 8px 30px rgba(0,0,0,.08)">
    <div style="font-size:44px;font-weight:800;color:#111;margin-bottom:36px">Create account</div>
    <input placeholder="Email" style="width:100%;box-sizing:border-box;font:400 36px Inter;padding:26px 28px;border:2px solid #e3e5e8;border-radius:14px;color:#bbb;background:#fafafa">
    <div style="margin-top:36px;background:#c9d4f5;color:#fff;font-size:36px;font-weight:600;text-align:center;padding:26px;border-radius:14px">Sign up</div>
  </div>
</div>`,
  after: `<div style="padding:72px 80px;background:#f4f5f7;font-family:Inter">
  <div style="background:#fff;border-radius:20px;padding:56px;box-shadow:0 8px 30px rgba(0,0,0,.08)">
    <div style="font-size:44px;font-weight:800;color:#111;margin-bottom:36px">Create account</div>
    <label style="display:block;font-size:32px;font-weight:600;color:#111;margin-bottom:14px">Email address</label>
    <input value="sam@example" style="width:100%;box-sizing:border-box;font:400 36px Inter;padding:26px 28px;border:3px solid #c62828;border-radius:14px;color:#111;background:#fff;outline:4px solid #3a63f5;outline-offset:4px">
    <div style="margin-top:14px;font-size:30px;color:#c62828;font-weight:600">Enter a full email, like sam@example.com</div>
    <div style="margin-top:36px;background:#2f54eb;color:#fff;font-size:36px;font-weight:600;text-align:center;padding:26px;border-radius:14px">Sign up</div>
  </div>
</div>`,
} as const;

/** The committed preview screenshots and their layout size (checked by tests/uiRender.test.ts). */
export const previewUiShots: ManifestUi = {
  before: { src: "previews/ui-before.png", width: 1080, height: 578 },
  after: { src: "previews/ui-after.png", width: 1080, height: 683 },
};

/**
 * Studio preview data for the visual scene types (compare, keyword, output,
 * flow, stat). Each preview is a one-scene manifest rendered by
 * ExplainerVideo with captions on, so the caption band shows below the visual.
 */
export const previewVisualScenes = {
  "compare-code": {
    type: "compare",
    language: "tsx",
    wrong: { code: "items.map((item, i) => (\n  <Row key={i} item={item} />\n))" },
    right: { code: "items.map((item) => (\n  <Row key={item.id} item={item} />\n))" },
    narration:
      "Using the index as a key ties state to a position. Use a stable ID from the data instead.",
  } satisfies CompareScene,
  "compare-label": {
    type: "compare",
    wrong: { label: "key={index}" },
    right: { label: "key={item.id}" },
    narration: "An index key moves with the list. A stable ID stays with the item.",
  } satisfies CompareScene,
  keyword: {
    type: "keyword",
    keyword: "STABLE ID",
    narration: "So whenever a list can reorder, give every row an identity that travels with it.",
  } satisfies KeywordScene,
  output: {
    type: "output",
    command: "node loop.js",
    lines: ["[1, 10, 2]", "[1, 2, 10]"],
    narration:
      "The default sort compares strings, so ten lands before two. Pass a compare function and the numbers come out right.",
  } satisfies OutputScene,
  flow: {
    type: "flow",
    steps: ["Server render", "Send HTML", "Hydrate", "Interactive"],
    narration:
      "The server renders HTML, sends it down, and then React hydrates it in the browser. Only then do clicks work.",
  } satisfies FlowScene,
  stat: {
    type: "stat",
    from: "+1",
    value: "+3",
    label: "count after three quick clicks",
    narration:
      "With the updater function every click counts, so three quick clicks add three instead of one.",
  } satisfies StatScene,
  prompt: {
    type: "prompt",
    label: "Prompt",
    prompt: "Make this signup form accessible: real labels, a visible focus ring and clear errors.",
    reply: "Added a label, aria-describedby for the error and a focus outline.",
    narration:
      "I asked the assistant to fix the signup form, and it answered with three concrete changes.",
  } satisfies PromptScene,
  guess: {
    type: "guess",
    question: "Did it add a real label?",
    options: ["<label>", "Placeholder only"],
    answer: "<label>",
    cue: "Yes",
    narration: "So, did it add a real label, or keep the placeholder? [pause:900] Yes, and screen readers can finally announce the field.",
  } satisfies GuessScene,
  ui: {
    type: "ui",
    html: previewUiSnippets.before,
    afterHtml: previewUiSnippets.after,
    cue: "after",
    narration: "This is the form before the change, and this is after, with a label, a focus ring and a real error.",
  } satisfies UiScene,
} satisfies Record<string, Scene>;

/** Preview scenes that get word timings with real gaps at [pause] markers (cued reveals need them). */
const WORD_TIMED: ReadonlySet<string> = new Set(["prompt", "guess", "ui"]);

/**
 * Word cues for a preview: words spread over the narration at the preview
 * pace, with silence where the [pause] markers are, like the voiced track.
 */
export const previewWordCues = (narration: string): { durationInFrames: number; cues: ReturnType<typeof wordsToCues> } => {
  const parts = splitAtPauseMarkers(narration, 300);
  let frame = 0;
  const words = parts.flatMap((part) => {
    const w = splitWords(part.text);
    const span = w.length > 0 ? estimatePreviewFrames(part.text) - SCENE_PADDING_FRAMES : 0;
    const timed = distributeWordTimings(w, frame, frame + span);
    frame += span + Math.round(((part.pauseAfterMs ?? 0) / 1000) * FPS);
    return timed;
  });
  return { durationInFrames: frame + SCENE_PADDING_FRAMES, cues: wordsToCues(words) };
};

export type VisualPreviewName = keyof typeof previewVisualScenes;

/** A one-scene manifest for a visual scene preview, with rough sentence captions. */
export const visualSceneManifest = (name: VisualPreviewName): Manifest => {
  const scene: Scene = previewVisualScenes[name];
  if (WORD_TIMED.has(name)) {
    const { durationInFrames, cues } = previewWordCues(scene.narration);
    return {
      version: 1,
      slug: `preview-${name}`,
      title: `Preview: ${name}`,
      fps: FPS,
      scenes: [
        {
          scene,
          audio: `audio/preview/${name}.mp3`,
          durationInFrames,
          captions: { granularity: "word", cues },
          ...(scene.type === "ui" ? { ui: previewUiShots } : {}),
        },
      ],
    };
  }
  const durationInFrames = estimatePreviewFrames(scene.narration);
  return {
    version: 1,
    slug: `preview-${name}`,
    title: `Preview: ${name}`,
    fps: FPS,
    scenes: [
      {
        scene,
        audio: `audio/preview/${name}.mp3`,
        durationInFrames,
        captions: {
          granularity: "sentence",
          cues: [
            {
              text: scene.narration,
              startFrame: 0,
              endFrame: durationInFrames - SCENE_PADDING_FRAMES,
            },
          ],
        },
      },
    ],
  };
};
