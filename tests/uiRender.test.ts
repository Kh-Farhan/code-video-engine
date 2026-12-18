import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseManifest } from "../src/schema/manifest";
import { parseScript, type Script } from "../src/schema/script";
import { previewUiShots, previewUiSnippets, visualSceneManifest } from "../src/scenes/visualScenePreview";
import {
  ensureUiShots,
  openUiRenderer,
  pngSize,
  UI_BROWSER_EXECUTABLE_ENV,
  UI_DEVICE_SCALE,
  UI_RENDER_WIDTH,
  uiDocument,
  uiShotSrc,
  uiSnippetHash,
  type UiRenderer,
} from "../src/ui/render";

const SAMPLE = `<div style="padding:40px;background:#fff"><button style="font:600 32px Arial;padding:16px 32px;border-radius:12px;border:0;background:#2f54eb;color:#fff">Save</button></div>`;

/** Chromium for Playwright is installed (or pointed at), so real renders can run. */
const browserAvailable =
  !!process.env[UI_BROWSER_EXECUTABLE_ENV] || existsSync(chromium.executablePath());
if (!browserAvailable) {
  console.warn(
    "uiRender: no Chromium for Playwright, skipping real renders. Run: pnpm exec playwright-core install chromium",
  );
}

describe("ui snippet cache keys", () => {
  it("hashes the HTML with the render settings, stable and content-addressed", () => {
    expect(uiSnippetHash(SAMPLE)).toBe(uiSnippetHash(SAMPLE));
    expect(uiSnippetHash(SAMPLE)).not.toBe(uiSnippetHash(`${SAMPLE} `));
    expect(uiShotSrc(SAMPLE)).toMatch(/^ui\/[0-9a-f]{24}\.png$/);
  });

  it("wraps a fragment in a page and injects fonts into a full document", () => {
    expect(uiDocument("<p>Hi</p>", "/*fonts*/")).toMatch(/^<!doctype html><html><head>.*\/\*fonts\*\/.*<body><p>Hi<\/p><\/body><\/html>$/s);
    const full = uiDocument("<!doctype html><html><head><title>x</title></head><body>y</body></html>", "/*fonts*/");
    expect(full).toMatch(/<head><style>\/\*fonts\*\//);
    expect(full.match(/<body>/g)).toHaveLength(1);
  });
});

describe.skipIf(!browserAvailable)("ui snippet rendering (headless Chromium)", () => {
  let renderer: UiRenderer;
  let dir: string;
  beforeAll(async () => {
    renderer = await openUiRenderer();
    dir = mkdtempSync(join(tmpdir(), "ui-render-"));
  }, 30000);
  afterAll(async () => {
    await renderer?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("renders a sample snippet at 1080 CSS px wide, as tall as its content", async () => {
    const png = await renderer.render(SAMPLE);
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    const { width, height } = pngSize(png);
    expect(width).toBe(UI_RENDER_WIDTH * UI_DEVICE_SCALE);
    // 40px padding on both sides around a ~70px button.
    expect(height / UI_DEVICE_SCALE).toBeGreaterThan(120);
    expect(height / UI_DEVICE_SCALE).toBeLessThan(220);
  });

  it("is deterministic: the same snippet gives the same bytes", async () => {
    const a = await renderer.render(SAMPLE);
    const b = await renderer.render(SAMPLE);
    expect(a.equals(b)).toBe(true);
  });

  it("works offline: page scripts never run and remote requests are blocked without hanging", async () => {
    const plain = await renderer.render(SAMPLE);
    const started = Date.now();
    const hostile = await renderer.render(
      `${SAMPLE}<script>document.body.innerHTML = "<h1>changed</h1>"</script><img src="https://example.com/x.png" width="0" height="0" style="display:none">`,
    );
    expect(Date.now() - started).toBeLessThan(10000);
    expect(hostile.equals(plain)).toBe(true);
  });

  it("caches by content hash and only starts the browser for missing shots", async () => {
    const script = parseScript({
      title: "T",
      scenes: [
        { type: "title", heading: "H", narration: "Hello there." },
        { type: "ui", html: SAMPLE, afterHtml: SAMPLE.replace("Save", "Saved"), cue: "now", narration: "Before, and now after." },
      ],
    });
    if (!script.success) throw new Error(script.errors.join("\n"));
    let opened = 0;
    const open = async () => {
      opened++;
      return renderer;
    };
    const keepOpen = { ...renderer, close: async () => {} };
    const first = await ensureUiShots(script.data, { publicDir: dir, openRenderer: async () => (await open(), keepOpen) });
    expect(opened).toBe(1);
    expect(first[0]).toBeUndefined();
    expect(first[1]?.before.src).toBe(uiShotSrc(SAMPLE));
    expect(first[1]?.before.width).toBe(UI_RENDER_WIDTH);
    expect(existsSync(join(dir, first[1]!.after!.src))).toBe(true);
    const second = await ensureUiShots(script.data as Script, {
      publicDir: dir,
      openRenderer: async () => {
        throw new Error("should not start a browser on a cache hit");
      },
    });
    expect(second).toEqual(first);
  });

  it("matches the committed preview screenshots and their recorded sizes", async () => {
    for (const name of ["before", "after"] as const) {
      const committed = readFileSync(join("public", previewUiShots[name]!.src));
      const size = pngSize(committed);
      expect(size.width / UI_DEVICE_SCALE, name).toBe(previewUiShots[name]!.width);
      expect(size.height / UI_DEVICE_SCALE, name).toBe(previewUiShots[name]!.height);
      const fresh = pngSize(await renderer.render(previewUiSnippets[name]));
      expect(fresh, `${name}: run pnpm video ui-previews`).toEqual(size);
    }
  });
});

describe("ui preview manifest", () => {
  it("parses, with screenshots on the ui scene", () => {
    const parsed = parseManifest(visualSceneManifest("ui"));
    expect(parsed.success).toBe(true);
    expect(visualSceneManifest("ui").scenes[0]!.ui).toEqual(previewUiShots);
  });
});
