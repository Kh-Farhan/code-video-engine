import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import PriceInput from "@subject";

const setup = async () => {
  let value: number | null = null;
  render(<PriceInput onChange={(v) => (value = v)} />);
  const input = screen.getByRole("textbox") as HTMLInputElement;
  const user = userEvent.setup();
  await user.click(input);
  return { user, input, value: () => value };
};

it("adds separators while typing and reports the number", async () => {
  const { user, input, value } = await setup();
  await user.keyboard("1299");
  expect(input.value).toBe("1,299");
  expect(value()).toBe(1299);
});

it("still works when a digit is deleted", async () => {
  const { user, input, value } = await setup();
  await user.keyboard("12999{Backspace}{Backspace}");
  expect(input.value).toBe("129");
  expect(value()).toBe(129);
});

it("reads a pasted US price", async () => {
  const { user, value } = await setup();
  await user.paste("$1,299.00");
  expect(value()).toBe(1299);
});

it("reads a pasted European price", async () => {
  const { user, value } = await setup();
  await user.paste("1.299,00");
  expect(value()).toBe(1299);
});
