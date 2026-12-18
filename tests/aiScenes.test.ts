import { describe, expect, it } from "vitest";
import type { TimedWord } from "../src/captions/types";
import { parseManifest } from "../src/schema/manifest";
import { parseScript } from "../src/schema/script";
import { GUESS_PULSE_SCALE, guessPulseScale } from "../src/scenes/GuessScene";
import { promptFontSize } from "../src/scenes/PromptScene";
import { guessFrames, promptFrames, PROMPT_TYPING_SECONDS, UNCUED_REVEAL_SHARE } from "../src/scenes/timing";
import { fitScale } from "../src/scenes/UiScene";
import { previewVisualScenes, previewWordCues, visualSceneManifest } from "../src/scenes/visualScenePreview";

const FPS = 30;

const parse = (scene: Record<string, unknown>) =>
  parseScript({ title: "T", scenes: [{ narration: "Something is said here.", ...scene }] });
const errorsFor = (scene: Record<string, unknown>): string[] => {
  const r = parse(scene);
  if (r.success) throw new Error("expected the scene to be invalid");
  return r.errors;
};

describe("prompt scene", () => {
  it("accepts a prompt with an optional reply and label", () => {
    expect(parse({ type: "prompt", prompt: "Make the button accessible." })).toMatchObject({ success: true });
    expect(parse({ type: "prompt", prompt: "Fix it.", reply: "Done.", label: "Prompt" })).toMatchObject({ success: true });
  });

  it("rejects a missing prompt, an unknown field and em dashes", () => {
    expect(errorsFor({ type: "prompt" }).join()).toMatch(/prompt/);
    expect(errorsFor({ type: "prompt", prompt: "Hi", model: "x" }).join()).toMatch(/model/);
    expect(errorsFor({ type: "prompt", prompt: "Fix it — now" }).join()).toMatch(/em dashes/);
  });

  it("types the prompt in over about 1.5 seconds, then the reply follows", () => {
    const at = promptFrames(240, FPS);
    expect(at.typeEnd - at.typeStart).toBe(PROMPT_TYPING_SECONDS * FPS);
    expect(at.thinking).toBeGreaterThan(at.typeEnd);
    expect(at.reply).toBeGreaterThan(at.thinking);
    // A very short scene types faster rather than running past its end.
    const short = promptFrames(60, FPS);
    expect(short.typeEnd).toBeLessThan(60);
    expect(short.reply).toBeLessThan(60);
  });

  it("never sets prompt text below 48px in short", () => {
    expect(promptFontSize("x".repeat(220), "short")).toBeGreaterThanOrEqual(48);
    expect(promptFontSize("Short one.", "short")).toBeGreaterThan(promptFontSize("x".repeat(220), "short"));
  });
});

describe("guess scene", () => {
  const guess = { type: "guess", question: "Which logs first?", options: ["A", "B"], answer: "B" };

  it("accepts two options with an answer among them, and a cue from the narration", () => {
    expect(parse(guess)).toMatchObject({ success: true });
    expect(parse({ ...guess, cue: "said" })).toMatchObject({ success: true });
  });

  it("needs exactly two different options and an answer written as one of them", () => {
    expect(errorsFor({ ...guess, options: ["A"] }).join()).toMatch(/exactly 2 options/);
    expect(errorsFor({ ...guess, options: ["A", "B", "C"] }).join()).toMatch(/exactly 2 options/);
    expect(errorsFor({ ...guess, options: ["A", "A"], answer: "A" }).join()).toMatch(/must differ/);
    expect(errorsFor({ ...guess, answer: "b" }).join()).toMatch(/must be one of the options/);
  });

  it("rejects a cue that is not spoken", () => {
    expect(errorsFor({ ...guess, cue: "banana" }).join()).toMatch(/not a word in this scene's narration/);
  });

  it("pulses from the end of the word before the cue (the pause) until the cue word", () => {
    const words: TimedWord[] = [
      { text: "Which", startFrame: 0, endFrame: 10 },
      { text: "one?", startFrame: 10, endFrame: 30 },
      { text: "B,", startFrame: 57, endFrame: 70 },
      { text: "because", startFrame: 70, endFrame: 90 },
    ];
    const at = guessFrames(120, FPS, words, "B");
    expect(at.reveal).toBe(57);
    expect(at.pulseStart).toBe(30);
    expect(at.options).toBeGreaterThan(at.question);
  });

  it("reveals at a fixed share of the scene without a cue", () => {
    const at = guessFrames(200, FPS);
    expect(at.reveal).toBe(Math.round(200 * UNCUED_REVEAL_SHARE));
    expect(at.reveal - at.pulseStart).toBe(FPS);
  });

  it("pulses gently and only inside the window", () => {
    expect(guessPulseScale(10, FPS, 20, 50)).toBe(1);
    expect(guessPulseScale(50, FPS, 20, 50)).toBe(1);
    for (let f = 20; f < 50; f++) {
      const s = guessPulseScale(f, FPS, 20, 50);
      expect(s).toBeGreaterThanOrEqual(1);
      expect(s).toBeLessThanOrEqual(1 + GUESS_PULSE_SCALE);
    }
  });

  it("times the preview's reveal on its cue, after the [pause] gap", () => {
    const { cues } = previewWordCues(previewVisualScenes.guess.narration);
    const yes = cues.findIndex((c) => c.text.startsWith("Yes"));
    expect(yes).toBeGreaterThan(0);
    // 900ms of silence before the answer.
    expect(cues[yes]!.startFrame - cues[yes - 1]!.endFrame).toBe(27);
  });
});

describe("ui scene", () => {
  it("accepts a snippet, with an optional after snippet and a cue", () => {
    expect(parse({ type: "ui", html: "<button>Hi</button>" })).toMatchObject({ success: true });
    expect(parse({ type: "ui", html: "<b>1</b>", afterHtml: "<b>2</b>", cue: "said" })).toMatchObject({ success: true });
  });

  it("rejects an empty snippet and a cue without an after snippet", () => {
    expect(errorsFor({ type: "ui", html: "  " }).join()).toMatch(/must not be empty/);
    expect(errorsFor({ type: "ui", html: "<b>1</b>", cue: "said" }).join()).toMatch(/only applies with `afterHtml`/);
  });

  it("draws before and after at one shared scale that fits the box", () => {
    const box = { width: 792, height: 900 };
    const scale = fitScale([{ width: 1080, height: 578 }, { width: 1080, height: 683 }], box);
    expect(scale).toBeCloseTo(792 / 1080);
    // A tall shot is limited by height instead.
    expect(fitScale([{ width: 1080, height: 3000 }], box)).toBeCloseTo(900 / 3000);
  });

  it("only allows screenshots on ui scenes, and an after shot exactly with afterHtml", () => {
    const manifest = visualSceneManifest("ui");
    const scene = manifest.scenes[0]!;
    expect(parseManifest(manifest).success).toBe(true);
    const noAfter = { ...manifest, scenes: [{ ...scene, ui: { before: scene.ui!.before } }] };
    expect(parseManifest(noAfter)).toMatchObject({ success: false });
    const onKeyword = visualSceneManifest("keyword");
    const wrongScene = { ...onKeyword, scenes: [{ ...onKeyword.scenes[0]!, ui: scene.ui }] };
    expect(parseManifest(wrongScene)).toMatchObject({ success: false });
  });
});

describe("previews", () => {
  it.each(["prompt", "guess", "ui"] as const)("%s preview manifest parses", (name) => {
    expect(parseManifest(visualSceneManifest(name)).success).toBe(true);
  });
});
