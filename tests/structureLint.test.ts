import { describe, expect, it } from "vitest";
import {
  estimateTimeline,
  LINT_MAX_CODE_LINES,
  lintScript,
  lintStructure,
  measuredTimeline,
} from "../src/cli/narrationLint";
import type { Manifest } from "../src/schema/manifest";
import { parseScript, type Script } from "../src/schema/script";

const script = (scenes: Record<string, unknown>[]): Script => {
  const r = parseScript({ title: "T", scenes });
  if (!r.success) throw new Error(r.errors.join("\n"));
  return r.data;
};

const title = { type: "title", heading: "Labels vanish", subheading: "HTML", narration: "Your label just vanished." };
const guess = {
  type: "guess",
  question: "Label or placeholder?",
  options: ["Label", "Placeholder"],
  answer: "Label",
  cue: "Always",
  narration: "So, label or placeholder? [pause:800] Always the label.",
};
const rules = (s: Script) => lintStructure(s).map((w) => w.rule);

describe("structure lint", () => {
  it("passes a tight Short: short hook, early guess, early reveal, short code", () => {
    expect(rules(script([title, guess, { type: "code", language: "html", code: "<label>\n  Email\n</label>", narration: "Wrap the input in a label." }]))).toEqual([]);
  });

  it("warns when the first sentence is over 6 words", () => {
    const s = script([{ ...title, narration: "Your form label just quietly vanished on mobile. Here is why." }, guess]);
    const w = lintStructure(s).filter((x) => x.rule === "first-sentence");
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/8 words/);
    // Six words is fine.
    expect(rules(script([{ ...title, narration: "Your form label just quietly vanished." }, guess]))).not.toContain("first-sentence");
  });

  it("warns when there is no guess scene, and no reveal", () => {
    expect(rules(script([title, { type: "keyword", keyword: "LABEL", narration: "Always use a real label." }]))).toEqual(["no-guess", "no-reveal"]);
  });

  it("counts an output scene as the reveal", () => {
    const out = { type: "output", lines: ["true"], narration: "It logs true." };
    expect(rules(script([title, out]))).toEqual(["no-guess"]);
  });

  it("warns when the guess starts after 9 seconds and the reveal after 10", () => {
    // About 30 words of setup at 150 wpm is 12 seconds.
    const setup = { type: "text", text: "Setup.", narration: Array.from({ length: 6 }, () => "This sentence adds some setup words here.").join(" ") };
    const s = script([title, setup, guess]);
    const w = lintStructure(s);
    expect(w.map((x) => x.rule)).toEqual(["late-guess", "late-reveal"]);
    expect(w[0]!.message).toMatch(/scene 3 \(guess\) starts at \d+\.\ds \(estimated from word count\)/);
  });

  it("times an uncued guess reveal a little past the middle of the scene", () => {
    const { cue: _cue, ...uncued } = guess;
    const t = estimateTimeline(script([title, uncued]));
    expect(t.scenes[1]!.start).toBeGreaterThan(0);
    expect(rules(script([title, uncued]))).toEqual([]);
  });

  it("warns on a code scene over 6 lines", () => {
    const code = Array.from({ length: LINT_MAX_CODE_LINES + 1 }, (_, i) => `const a${i} = ${i};`).join("\n");
    const w = lintStructure(script([title, guess, { type: "code", language: "javascript", code, narration: "Look at all this code." }]));
    expect(w.map((x) => [x.scene, x.rule])).toEqual([[2, "long-code"]]);
    // Trailing newlines do not count as lines.
    const six = Array.from({ length: LINT_MAX_CODE_LINES }, (_, i) => `const a${i} = ${i};`).join("\n");
    expect(rules(script([title, guess, { type: "code", language: "javascript", code: `${six}\n\n`, narration: "Six lines." }]))).toEqual([]);
  });

  it("uses measured timings from a manifest voiced from the same narration", () => {
    const s = script([title, guess]);
    const manifest: Pick<Manifest, "scenes" | "fps"> = {
      fps: 30,
      scenes: [
        { scene: s.scenes[0]!, durationInFrames: 300, captions: { granularity: "word", cues: [] } },
        {
          scene: s.scenes[1]!,
          durationInFrames: 120,
          captions: { granularity: "word", cues: [] },
          words: {
            source: "aligned",
            captions: ["So,", "label", "or", "placeholder?", "Always", "the", "label."].map((text, i) => ({
              text,
              startMs: i * 400,
              endMs: i * 400 + 300,
              timestampMs: null,
              confidence: null,
            })),
          },
        },
      ],
    };
    const timeline = measuredTimeline(s, manifest)!;
    expect(timeline.source).toBe("measured");
    const w = lintStructure(s, timeline);
    expect(w.map((x) => x.rule)).toEqual(["late-guess", "late-reveal"]);
    expect(w[1]!.message).toMatch(/reveal starts at 11\.6s \(measured from the audio\)/);
    // A manifest voiced from other narration is not used.
    const changed = script([title, { ...guess, narration: "So, label or placeholder? [pause] Always a label." }]);
    expect(measuredTimeline(changed, manifest)).toBeUndefined();
  });

  it("leaves lintScript (the pacing checks) unchanged", () => {
    expect(lintScript(script([title, { type: "keyword", keyword: "LABEL", narration: "Always use a real label." }]))).toEqual([]);
  });
});
