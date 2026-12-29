import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";

// Subscribers in this tab. The native "storage" event only fires in other tabs.
const listeners = new Map<string, Set<() => void>>();

// Holds values that could not be written (storage blocked or full), so state
// still updates for the lifetime of the page.
const memoryFallback = new Map<string, string | null>();

function readRaw(key: string): string | null {
  if (memoryFallback.has(key)) return memoryFallback.get(key) ?? null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, raw: string | null): void {
  try {
    if (raw === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, raw);
    memoryFallback.delete(key);
  } catch (error) {
    memoryFallback.set(key, raw);
    console.warn(`useLocalStorage: could not save "${key}"`, error);
  }
  listeners.get(key)?.forEach((notify) => notify());
}

const saveSet = (_: string, v: unknown) =>
  v instanceof Set ? { set: [...v] } : v;
const loadSet = (_: string, v: any) =>
  Array.isArray(v?.set) ? new Set(v.set) : v;

function parse<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw, loadSet) as T;
  } catch {
    return fallback;
  }
}

/**
 * Works like useState, but persists the value in localStorage as JSON.
 * Setting the value to undefined removes the entry and restores the initial value.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  // Captured once, as useState does, so inline objects stay stable.
  const [initial] = useState<T>(initialValue);

  const subscribe = useCallback(
    (notify: () => void) => {
      const onStorage = (event: StorageEvent) => {
        // event.key is null when localStorage.clear() is called.
        if (event.key === key || event.key === null) {
          memoryFallback.delete(key);
          notify();
        }
      };

      const keyListeners = listeners.get(key) ?? new Set<() => void>();
      keyListeners.add(notify);
      listeners.set(key, keyListeners);
      window.addEventListener("storage", onStorage);

      return () => {
        keyListeners.delete(notify);
        if (keyListeners.size === 0 && listeners.get(key) === keyListeners) {
          listeners.delete(key);
        }
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );

  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null, // Server render and hydration use the initial value.
  );

  const value = useMemo(() => parse(raw, initial), [raw, initial]);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      // Read the latest value so consecutive functional updates accumulate.
      const next =
        typeof action === "function"
          ? (action as (previous: T) => T)(parse(readRaw(key), initial))
          : action;
      writeRaw(key, JSON.stringify(next, saveSet) ?? null);
    },
    [key, initial],
  );

  return [value, setValue];
}

export default function LocalStorageDemo() {
  const [name, setName] = useLocalStorage("demo:name", "");
  const [count, setCount] = useLocalStorage("demo:count", 0);

  return (
    <main
      style={{
        maxWidth: 360,
        margin: "48px auto",
        padding: "0 16px",
        fontFamily: "system-ui, sans-serif",
        lineHeight: 1.5,
      }}
    >
      <h1 style={{ fontSize: 24 }}>Hello{name ? `, ${name}` : ""}</h1>
      <p>Change these values, then reload the page.</p>

      <label style={{ display: "block", marginBottom: 24 }}>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          style={{
            display: "block",
            width: "100%",
            boxSizing: "border-box",
            marginTop: 4,
            padding: 8,
            font: "inherit",
          }}
        />
      </label>

      <p>
        Count: <output>{count}</output>
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" onClick={() => setCount((c) => c - 1)}>
          Decrease
        </button>
        <button type="button" onClick={() => setCount((c) => c + 1)}>
          Increase
        </button>
        <button type="button" onClick={() => setCount(0)}>
          Reset
        </button>
      </div>
    </main>
  );
}
