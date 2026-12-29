// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { openSubject } from "../../../../../src/queue/browser";

let close = async () => {};
afterEach(() => close());

const open = async () => {
  const { page, browser } = await openSubject(`
    import { createRoot } from "react-dom/client";
    import Modal from "@subject";
    createRoot(document.getElementById("root")!).render(
      <><button>Behind</button><Modal open><button>Save</button></Modal></>
    );
  `);
  close = () => browser.close();
  await page.getByRole("button", { name: "Save" }).waitFor();
  return page;
};

it("shows the dialog", async () => {
  expect(await (await open()).getByRole("dialog").isVisible()).toBe(true);
});

it("never tabs to the page behind it", async () => {
  const page = await open();
  const seen: (string | null)[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    seen.push(await page.evaluate(() => document.activeElement!.textContent));
  }
  expect(seen).not.toContain("Behind");
});
