import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { useLocalStorage } from "@subject";

beforeEach(() => localStorage.clear());

it("keeps a string, also after a remount", () => {
  const first = renderHook(() => useLocalStorage("name", ""));
  act(() => first.result.current[1]("Ada"));
  first.unmount();
  expect(renderHook(() => useLocalStorage("name", "")).result.current[0]).toBe("Ada");
});

it("keeps a Set, like useState does", () => {
  const { result } = renderHook(() => useLocalStorage<Set<number>>("picked", new Set()));
  act(() => result.current[1](new Set([1, 2])));
  expect(result.current[0]).toEqual(new Set([1, 2]));
});
