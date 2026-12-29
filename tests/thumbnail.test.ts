import { describe, expect, it } from "vitest";
import { loadScriptFile } from "../src/cli/loadScript";
import { pipelinePaths } from "../src/cli/paths";
import type { Script } from "../src/schema/script";
import {
  accentWordIndex,
  fitHeadline,
  fitLine,
  headlineFits,
  headlineFromScript,
  snippetFromScript,
  tagFromScript,
  thumbnailCompositionIds,
  thumbnailContent,
  thumbnailFormatNames,
  thumbnailFormats,
  thumbnailSizes,
} from "../src/thumbnail";
import { longHeadingThumbnailScript, sampleThumbnailScript } from "../src/thumbnail/fixtures";
import { unpublishedScripts } from "./scriptFiles";
import { measureInterBold } from "../src/thumbnail/interMetrics";

const withTitle = (heading: string, subheading?: string): Script => ({
  title: "Fallback title",
  scenes: [{ type: "title", heading, subheading, narration: "Hello there." }],
});

const exampleScripts = unpublishedScripts()
  .map((f) => {
    const result = loadScriptFile(f);
    if (!result.success) throw new Error(result.errors.join("\n"));
    return [f, result.data] as const;
  });

describe("headlineFromScript", () => {
  it("drops the backticks that mark code in a heading", () => {
    expect(headlineFromScript(withTitle("`1.299,00` gives `1.29`"))).toBe("1.299,00 gives 1.29");
  });

  it("uses the title scene heading as written when it is short", () => {
    expect(headlineFromScript(withTitle("Stop wrapping everything in useMemo"))).toBe(
      "Stop wrapping everything in useMemo",
    );
  });

  it("keeps a two-sentence heading whole instead of cutting it to the setup", () => {
    expect(headlineFromScript(withTitle("Click user 2. The page shows user 1."))).toBe(
      "Click user 2. The page shows user 1",
    );
  });

  it("uses meta.thumbnail over the heading", () => {
    const script: Script = { ...withTitle("Click user 2. The page shows user 1."), meta: { thumbnail: "useEffect race condition" } };
    expect(headlineFromScript(script)).toBe("useEffect race condition");
  });

  it("uses the script title when the heading is too long", () => {
    const script: Script = {
      ...withTitle("Why your Shopify Storefront API cart keeps resetting on every single page load"),
      title: "Your Shopify cart keeps resetting",
    };
    expect(headlineFromScript(script)).toBe("Your Shopify cart keeps resetting");
  });

  it("skips candidates that do not fit", () => {
    const script: Script = { ...withTitle("Click user 2. The page shows user 1."), title: "Fetch race" };
    expect(headlineFromScript(script, (t) => t.length < 20)).toBe("Fetch race");
  });

  it("shortens the script title when nothing fits whole", () => {
    const long = "Why your Shopify Storefront API cart keeps resetting on every single page load";
    expect(headlineFromScript({ ...withTitle(long), title: long })).toBe("Why your Shopify Storefront API cart");
    expect(
      headlineFromScript({
        ...withTitle(long),
        title: "Server Components: what they are and why they ship less JavaScript",
      }),
    ).toBe("Server Components");
  });

  it("falls back to the script title without a title scene", () => {
    const script: Script = { title: "Fast loops in Go.", scenes: [{ type: "text", text: "Hi.", narration: "Hi." }] };
    expect(headlineFromScript(script)).toBe("Fast loops in Go");
  });
});

describe("tagFromScript", () => {
  it("uses the subheading up to its first clause", () => {
    expect(tagFromScript(withTitle("H", "Three cases where it makes React slower, not faster"))).toBe(
      "Three cases where it makes React slower",
    );
    expect(tagFromScript(withTitle("H", "The Next.js App Router in 60 seconds"))).toBe(
      "The Next.js App Router in 60 seconds",
    );
  });

  it("is absent without a subheading", () => {
    expect(tagFromScript(withTitle("H"))).toBeUndefined();
  });
});

describe("snippetFromScript", () => {
  const code = (src: string[], highlight?: { from: number; to: number }[]): Script => ({
    title: "T",
    scenes: [{ type: "code", language: "typescript", code: src.join("\n"), highlight, narration: "Code." }],
  });

  it("starts at the top when the first highlight fits", () => {
    const s = snippetFromScript(code(["a", "b", "c", "d"], [{ from: 2, to: 3 }]), 3)!;
    expect([s.start, s.end, s.highlighted]).toEqual([0, 3, [1, 2]]);
  });

  it("moves to the first highlight, with one line of context above", () => {
    const lines = Array.from({ length: 20 }, (_, i) => `line${i + 1}`);
    const s = snippetFromScript(code(lines, [{ from: 12, to: 13 }]), 4)!;
    expect([s.start, s.end, s.highlighted]).toEqual([10, 14, [11, 12]]);
  });

  it("removes shared indentation and skips blank edges", () => {
    const s = snippetFromScript(code(["", "    if (x) {", "      y();", "    }", ""]), 8)!;
    expect([s.start, s.end, s.indent]).toEqual([1, 4, 4]);
  });

  it("is absent without a code scene", () => {
    expect(snippetFromScript(withTitle("H"), 5)).toBeUndefined();
  });
});

describe("accentWordIndex", () => {
  it("prefers a headline word that is an identifier in the code", () => {
    expect(accentWordIndex("Stop wrapping everything in useMemo", "const a = useMemo(() => 1)")).toBe(4);
  });

  it("falls back to the last word", () => {
    expect(accentWordIndex("Server vs Client Components", "export default function Page() {}")).toBe(3);
    expect(accentWordIndex("One two three")).toBe(2);
  });

  it("looks in the payoff sentence of a two-sentence hook", () => {
    const code = "fetch(`/api/user/${id}`).then(setUser)";
    expect(accentWordIndex("Click user 2. The page shows user 1", code)).toBe(6);
    expect(accentWordIndex("Add one todo. The checkmark jumps rows", "todos.map(todo => todo)")).toBe(6);
  });

  it("skips filler words when falling back", () => {
    expect(accentWordIndex("Your ref changed. The screen did not")).toBe(4);
  });
});

describe("fitHeadline", () => {
  const box = { maxWidth: 760, maxHeight: 430, maxLines: 3, minFontSize: 64, maxFontSize: 150, lineHeight: 1.04 };

  it("keeps a short headline on one line at the largest size", () => {
    const fit = fitHeadline({ ...box, text: "Go" });
    expect(fit).toEqual({ fontSize: 150, lines: ["Go"] });
  });

  it("balances lines and keeps every word, in order", () => {
    const text = "Stop wrapping everything in useMemo";
    const fit = fitHeadline({ ...box, text });
    expect(fit.lines.join(" ")).toBe(text);
    expect(fit.lines.length).toBeGreaterThan(1);
  });

  it("gets smaller as the text gets longer", () => {
    const a = fitHeadline({ ...box, text: "Fast loops" }).fontSize;
    const b = fitHeadline({ ...box, text: "Fast loops in Go without allocations" }).fontSize;
    expect(b).toBeLessThan(a);
  });

  it("breaks lines between sentences, not across them", () => {
    const fit = fitHeadline({ ...box, text: "Click user 2. The page shows user 1." });
    expect(fit.lines.some((l) => /\.\s/.test(l))).toBe(false);
    expect(fit.lines.join(" ")).toBe("Click user 2. The page shows user 1.");
  });

  it("does not treat a dotted name as a sentence end", () => {
    const fit = fitHeadline({ ...box, maxLines: 1, text: "Next.js params" });
    expect(fit.lines).toEqual(["Next.js params"]);
  });
});

describe("headlineFits", () => {
  const box = { maxWidth: 760, maxHeight: 430, maxLines: 3, minFontSize: 64, maxFontSize: 150, lineHeight: 1.04 };

  it("is false when even the smallest size overflows", () => {
    expect(headlineFits({ ...box, text: "Fast loops" })).toBe(true);
    expect(headlineFits({ ...box, maxLines: 1, text: "Why your Shopify Storefront API cart keeps resetting" })).toBe(false);
  });
});

describe("fitLine", () => {
  it("shrinks before cutting, then cuts at a word with an ellipsis", () => {
    expect(fitLine({ text: "SHORT", maxWidth: 800, minFontSize: 20, maxFontSize: 30 }).fontSize).toBe(30);
    const cut = fitLine({ text: "A VERY LONG TOPIC TAG THAT WILL NOT FIT", maxWidth: 300, minFontSize: 28, maxFontSize: 30 });
    expect(cut.fontSize).toBe(28);
    expect(cut.text.endsWith("...")).toBe(true);
    expect(measureInterBold(cut.text) * cut.fontSize).toBeLessThanOrEqual(300);
  });
});

describe("thumbnailContent", () => {
  const scripts = [
    ...exampleScripts,
    ["fixture: sample", sampleThumbnailScript] as const,
    ["fixture: long heading", longHeadingThumbnailScript] as const,
  ];

  for (const format of thumbnailFormatNames) {
    const f = thumbnailFormats[format];
    for (const [name, script] of scripts) {
      it(`${name} fits the ${format} format`, () => {
        const { headline, tag, snippet } = thumbnailContent(script, f);
        const words = headline.lines.join(" ").split(" ");
        expect(words.length).toBeLessThanOrEqual(10);
        expect(headline.lines.length).toBeLessThanOrEqual(f.headline.maxLines);
        expect(headline.fontSize).toBeGreaterThanOrEqual(f.headline.minFontSize);
        expect(headline.lines.length * headline.fontSize * f.headline.lineHeight).toBeLessThanOrEqual(
          f.headline.maxHeight,
        );
        for (const line of headline.lines) {
          expect(measureInterBold(line, f.headline.letterSpacingEm) * headline.fontSize).toBeLessThanOrEqual(
            f.textWidth,
          );
        }
        expect(headline.accentWord).toBeLessThan(words.length);
        if (tag) {
          expect(measureInterBold(tag.text, f.tag.letterSpacingEm) * tag.fontSize).toBeLessThanOrEqual(
            f.textWidth - 2 * f.tag.padX,
          );
        }
        // Prompt-only scripts (AI technique Shorts) have no code scene: headline only.
        if (script.scenes.some((s) => s.type === "code")) expect(snippet).toBeDefined();
        else expect(snippet).toBeUndefined();
        if (snippet) expect(snippet.end - snippet.start).toBeLessThanOrEqual(f.code.lines);
      });
    }
  }

  it("has no em dashes in any generated copy", () => {
    for (const [, script] of scripts) {
      for (const f of Object.values(thumbnailFormats)) {
        const { headline, tag } = thumbnailContent(script, f);
        expect(`${headline.lines.join(" ")} ${tag?.text ?? ""}`).not.toContain("—");
      }
    }
  });
});

describe("thumbnail outputs", () => {
  it("uses 1280x720 and 1080x1920 stills", () => {
    expect(thumbnailSizes.landscape).toEqual({ width: 1280, height: 720 });
    expect(thumbnailSizes.cover).toEqual({ width: 1080, height: 1920 });
    expect(thumbnailCompositionIds).toEqual({ landscape: "Thumbnail", cover: "ShortsCover" });
  });

  it("writes out/<slug>/thumbnail.png and cover.png", () => {
    const paths = pipelinePaths("demo");
    expect(paths.thumbnailImage).toBe("out/demo/thumbnail.png");
    expect(paths.cover).toBe("out/demo/cover.png");
  });
});
