// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { openSubject } from "../../../src/queue/browser";

let close = async () => {};
afterEach(() => close());

const BROKEN = "data:image/png;base64,AAAA";
const open = async (entry: string) => {
  const { page, browser } = await openSubject(`import Avatar from "@subject";\n${entry}`);
  close = () => browser.close();
  return page;
};

it("shows the initials when the photo fails in a client-rendered page", async () => {
  const page = await open(`
    import { createRoot } from "react-dom/client";
    createRoot(document.getElementById("root")!).render(<Avatar name="Ada Lovelace" src="${BROKEN}" />);
  `);
  await page.getByText("AL").waitFor({ timeout: 2000 });
});

it("shows the initials when the photo failed before React hydrated the page", async () => {
  const page = await open(`
    import { hydrateRoot } from "react-dom/client";
    import { renderToString } from "react-dom/server";
    const app = <Avatar name="Ada Lovelace" src="${BROKEN}" />;
    const root = document.getElementById("root")!;
    root.innerHTML = renderToString(app);
    // The server's HTML is on screen and its image has already failed.
    root.querySelector("img")!.addEventListener("error", () => setTimeout(() => {
      hydrateRoot(root, app);
      setTimeout(() => (document.title = "hydrated"), 500);
    }, 50));
  `);
  await page.waitForFunction(() => document.title === "hydrated");
  expect(await page.locator("#root").innerText()).toBe("AL");
});
