import { build } from "esbuild";
import { chromium, type Browser, type Page } from "playwright-core";
import { SUBJECT_ENV } from "./runEvidence";

/**
 * For evidence tests that need a real browser (focus order, layout, native
 * dialogs): bundles `entry`, where `@subject` is the code under test, and
 * opens it in headless Chromium. The page has an empty <div id="root">.
 * Such a test file starts with `// @vitest-environment node`.
 */
export const openSubject = async (
  entry: string,
  {
    css = "",
    viewport = { width: 1080, height: 900 },
    touch = false,
  }: { css?: string; viewport?: { width: number; height: number }; /** A phone: touch input, no mouse. */ touch?: boolean } = {},
): Promise<{ page: Page; browser: Browser }> => {
  const subject = process.env[SUBJECT_ENV];
  if (!subject) throw new Error(`${SUBJECT_ENV} is not set: run this through "pnpm queue evidence <slug>"`);
  const out = await build({
    stdin: { contents: entry, loader: "tsx", resolveDir: process.cwd() },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    alias: { "@subject": subject },
    define: { "process.env.NODE_ENV": '"development"' },
    logLevel: "silent",
  });
  const browser = await chromium.launch(process.env.UI_BROWSER_EXECUTABLE ? { executablePath: process.env.UI_BROWSER_EXECUTABLE } : {});
  try {
    const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch });
    await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body><div id="root"></div></body></html>`);
    await page.addScriptTag({ content: out.outputFiles[0]!.text });
    return { page, browser };
  } catch (err) {
    await browser.close();
    throw err;
  }
};
