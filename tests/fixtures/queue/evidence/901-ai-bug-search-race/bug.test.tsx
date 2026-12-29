import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import Search from "@subject";

const setup = () => {
  const pending: Record<string, (r: string[]) => void> = {};
  render(<Search search={(q) => new Promise((resolve) => (pending[q] = resolve))} />);
  const type = (value: string) => fireEvent.change(screen.getByLabelText("Search"), { target: { value } });
  const answer = (q: string, r: string[]) => act(async () => pending[q]!(r));
  const shown = () => screen.queryAllByRole("listitem").map((li) => li.textContent);
  return { type, answer, shown };
};

it("shows the results of a search", async () => {
  const { type, answer, shown } = setup();
  type("react");
  await answer("react", ["React docs"]);
  expect(shown()).toEqual(["React docs"]);
});

it("keeps the latest results when an older request answers last", async () => {
  const { type, answer, shown } = setup();
  type("re");
  type("react");
  await answer("react", ["React docs"]);
  await answer("re", ["Redis"]);
  expect(shown()).toEqual(["React docs"]);
});
