// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { openSubject } from "../../../src/queue/browser";

let close = async () => {};
afterEach(() => close());

/** Shows one toast on a touch screen. */
const showToast = async () => {
  const { page, browser } = await openSubject(
    `
    import { createRoot } from "react-dom/client";
    import { ToastProvider, useToast } from "@subject";
    function Save() {
      const { toast } = useToast();
      return <button onClick={() => toast("Saved")}>Save</button>;
    }
    createRoot(document.getElementById("root")!).render(<ToastProvider><Save /></ToastProvider>);
  `,
    { touch: true, viewport: { width: 390, height: 800 } },
  );
  close = () => browser.close();
  await page.getByRole("button", { name: "Save" }).tap();
  await page.getByText("Saved").waitFor();
  return page;
};

it("removes a toast after 3 seconds", { timeout: 15_000 }, async () => {
  const page = await showToast();
  await page.waitForTimeout(4000);
  expect(await page.getByText("Saved").count()).toBe(0);
});

it("removes a toast after it was tapped on a phone", { timeout: 20_000 }, async () => {
  const page = await showToast();
  await page.getByText("Saved").tap();
  // More than three times the 3 seconds it is meant to stay.
  await page.waitForTimeout(10_000);
  expect(await page.getByText("Saved").count()).toBe(0);
});
