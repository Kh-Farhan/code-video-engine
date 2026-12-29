// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { openSubject } from "../../../src/queue/browser";

let close = async () => {};
afterEach(() => close());

/** Opens the modal from a button, then types "Ada" without clicking anywhere. */
const typeAfterOpening = async (field: string) => {
  const { page, browser } = await openSubject(`
    import { useState } from "react";
    import { createRoot } from "react-dom/client";
    import Modal from "@subject";
    function App() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Rename</button>
          <Modal isOpen={open} onClose={() => setOpen(false)} title="Rename">${field}</Modal>
        </>
      );
    }
    createRoot(document.getElementById("root")!).render(<App />);
  `);
  close = () => browser.close();
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("dialog").waitFor();
  return page;
};

it("opens, and accepts typing after a click on the field", async () => {
  const page = await typeAfterOpening('<input aria-label="Name" />');
  await page.getByRole("textbox").click();
  await page.keyboard.type("Ada");
  expect(await page.getByRole("textbox").inputValue()).toBe("Ada");
});

it("lets an autoFocus field keep the focus when the modal opens", async () => {
  const page = await typeAfterOpening('<input aria-label="Name" autoFocus />');
  await page.keyboard.type("Ada");
  expect(await page.getByRole("textbox").inputValue()).toBe("Ada");
});
