import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ManifestUi, UiShot } from "../schema/manifest";
import type { Script } from "../schema/script";

/**
 * Renders the HTML snippets of `ui` scenes in headless Chromium (Playwright)
 * and caches the screenshots by content hash under public/ui/. Node only.
 *
 * Offline and deterministic: page scripts never run, every network request
 * is blocked, motion is reduced, and the bundled Inter and JetBrains Mono
 * stand in for common system fonts, so the same snippet gives the same
 * pixels on every run of the same Chromium.
 */

/** Layout width of every snippet, in CSS px. */
export const UI_RENDER_WIDTH = 1080;
/** Pixels per CSS px in the PNG: 2 keeps text sharp when the long preset scales it up. */
export const UI_DEVICE_SCALE = 2;
/** Tallest snippet, in CSS px. Taller pages are cut off here. */
export const UI_MAX_HEIGHT = 3840;
/** Bump when the page setup changes, so cached screenshots are rendered again. */
export const UI_RENDER_VERSION = 1;
/** Folder under public/ for the screenshots. */
export const UI_PUBLIC_DIR = "ui";
/** Optional Chromium for snippet rendering. Defaults to Playwright's own. */
export const UI_BROWSER_EXECUTABLE_ENV = "UI_BROWSER_EXECUTABLE";

const FONT_DIR = join("public", "fonts");
const FONT_FACES: { family: string; file: string; weight: number }[] = [
  { family: "Inter", file: "inter-latin-400-normal.woff2", weight: 400 },
  { family: "Inter", file: "inter-latin-600-normal.woff2", weight: 600 },
  { family: "Inter", file: "inter-latin-800-normal.woff2", weight: 800 },
  { family: "JetBrains Mono", file: "jetbrains-mono-latin-400-normal.woff2", weight: 400 },
  { family: "JetBrains Mono", file: "jetbrains-mono-latin-700-normal.woff2", weight: 700 },
  { family: "JetBrains Mono", file: "jetbrains-mono-latin-800-normal.woff2", weight: 800 },
];
/** System font names mapped to the bundled fonts, so common font stacks render the same everywhere. */
const SANS_ALIASES = ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Helvetica", "Arial"];
const MONO_ALIASES = ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "Courier New"];

/** Cache key of a snippet: its HTML and everything about how it is rendered. */
export const uiSnippetHash = (html: string): string =>
  createHash("sha256")
    .update(JSON.stringify({ v: UI_RENDER_VERSION, width: UI_RENDER_WIDTH, scale: UI_DEVICE_SCALE, html }))
    .digest("hex")
    .slice(0, 24);

/** Path of a snippet's screenshot relative to public/, as the manifest stores it. */
export const uiShotSrc = (html: string): string => `${UI_PUBLIC_DIR}/${uiSnippetHash(html)}.png`;

/** Width and height of a PNG, from its IHDR chunk. */
export const pngSize = (png: Uint8Array): { width: number; height: number } => {
  const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (buf.length < 24 || buf.toString("latin1", 1, 4) !== "PNG") throw new Error("not a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
};

/** @font-face rules for the bundled fonts under each alias, as data URLs (no network). */
export const bundledFontCss = async (fontDir = FONT_DIR): Promise<string> => {
  const rules: string[] = [];
  for (const face of FONT_FACES) {
    const data = (await readFile(join(fontDir, face.file))).toString("base64");
    const aliases = face.family === "Inter" ? SANS_ALIASES : MONO_ALIASES;
    for (const alias of aliases) {
      rules.push(
        `@font-face{font-family:"${alias}";font-weight:${face.weight};font-style:normal;src:url(data:font/woff2;base64,${data}) format("woff2");}`,
      );
    }
  }
  return rules.join("\n");
};

/**
 * The page a snippet is rendered in: bundled fonts, no margin, white
 * background and Inter by default. A full document (with <html> or a
 * doctype) keeps its own structure and gets the fonts in its <head>.
 */
export const uiDocument = (html: string, fontCss: string): string => {
  const base = `<style>${fontCss}\nhtml,body{margin:0;padding:0}html{background:#fff;color:#111;font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}</style>`;
  if (/^\s*(<!doctype|<html)/i.test(html)) {
    return /<head[^>]*>/i.test(html)
      ? html.replace(/<head[^>]*>/i, (m) => `${m}${base}`)
      : html.replace(/<html[^>]*>/i, (m) => `${m}<head>${base}</head>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${base}</head><body>${html}</body></html>`;
};

export type UiRenderer = {
  /** PNG of the snippet at UI_RENDER_WIDTH CSS px wide, as tall as its content. */
  render: (html: string) => Promise<Buffer>;
  close: () => Promise<void>;
};

const missingBrowserHelp = (err: unknown) =>
  new Error(
    `Could not start Chromium to render ui scenes: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}\n` +
      `Install it once with: pnpm exec playwright-core install chromium\n` +
      `or point ${UI_BROWSER_EXECUTABLE_ENV} at a Chrome or Chromium binary.`,
  );

/** Starts headless Chromium. Close it when done. */
export const openUiRenderer = async (
  executablePath = process.env[UI_BROWSER_EXECUTABLE_ENV],
  fontDir = FONT_DIR,
): Promise<UiRenderer> => {
  const { chromium } = await import("playwright-core");
  const fontCss = await bundledFontCss(fontDir);
  let browser: Awaited<ReturnType<typeof chromium.launch>>;
  try {
    browser = await chromium.launch(executablePath ? { executablePath } : {});
  } catch (err) {
    throw missingBrowserHelp(err);
  }
  const context = await browser.newContext({
    viewport: { width: UI_RENDER_WIDTH, height: 16 },
    deviceScaleFactor: UI_DEVICE_SCALE,
    javaScriptEnabled: false,
    offline: true,
    reducedMotion: "reduce",
    colorScheme: "light",
    locale: "en-US",
    timezoneId: "UTC",
  });
  // Belt and braces with `offline`: nothing leaves the machine.
  await context.route("**/*", (route) => route.abort());
  return {
    render: async (html) => {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: UI_RENDER_WIDTH, height: 16 });
        await page.setContent(uiDocument(html, fontCss), { waitUntil: "load", timeout: 15000 });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const height = await page.evaluate(() =>
          Math.ceil(Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)),
        );
        await page.setViewportSize({ width: UI_RENDER_WIDTH, height: Math.min(UI_MAX_HEIGHT, Math.max(1, height)) });
        return await page.screenshot({ type: "png", animations: "disabled", caret: "hide", scale: "device" });
      } finally {
        await page.close();
      }
    },
    close: () => browser.close(),
  };
};

/** One screenshot, rendered unless it is already cached. */
export const ensureUiShot = async (
  html: string,
  publicDir: string,
  getRenderer: () => Promise<UiRenderer>,
): Promise<{ shot: UiShot; cached: boolean }> => {
  const src = uiShotSrc(html);
  const file = join(publicDir, src);
  let cached = existsSync(file);
  let png: Buffer;
  if (cached) {
    png = await readFile(file);
  } else {
    png = await (await getRenderer()).render(html);
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, png);
    await rename(tmp, file);
  }
  const { width, height } = pngSize(png);
  return {
    shot: { src, width: Math.round(width / UI_DEVICE_SCALE), height: Math.round(height / UI_DEVICE_SCALE) },
    cached,
  };
};

export type UiShotsOptions = {
  publicDir: string;
  log?: (message: string) => void;
  /** Starts the browser; only called when a screenshot is not cached. */
  openRenderer?: () => Promise<UiRenderer>;
};

/**
 * Screenshots for every `ui` scene of a script, by scene index (undefined
 * for other scenes). Cached ones are reused; the browser starts only when
 * something needs rendering.
 */
export const ensureUiShots = async (
  script: Pick<Script, "scenes">,
  { publicDir, log = () => {}, openRenderer = () => openUiRenderer() }: UiShotsOptions,
): Promise<(ManifestUi | undefined)[]> => {
  let renderer: Promise<UiRenderer> | undefined;
  const getRenderer = () => (renderer ??= openRenderer());
  try {
    const out: (ManifestUi | undefined)[] = [];
    for (const [i, scene] of script.scenes.entries()) {
      if (scene.type !== "ui") {
        out.push(undefined);
        continue;
      }
      const before = await ensureUiShot(scene.html, publicDir, getRenderer);
      const after = scene.afterHtml !== undefined ? await ensureUiShot(scene.afterHtml, publicDir, getRenderer) : undefined;
      for (const [label, r] of [["before", before], ["after", after]] as const) {
        if (!r) continue;
        log(
          `scene ${i + 1} (ui)${after ? ` ${label}` : ""}: ${r.shot.width}x${r.shot.height} ${r.cached ? "cached" : "rendered"} -> ${publicDir}/${r.shot.src}`,
        );
      }
      out.push({ before: before.shot, ...(after ? { after: after.shot } : {}) });
    }
    return out;
  } finally {
    if (renderer) await (await renderer).close();
  }
};
