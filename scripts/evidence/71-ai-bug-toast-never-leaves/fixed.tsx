import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/* ---------- Types and constants ---------- */

type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastApi {
  /** Shows a toast and returns its id. */
  toast: (message: string, variant?: ToastVariant) => number;
  /** Removes a toast before its timer ends. */
  dismiss: (id: number) => void;
}

const TOAST_DURATION_MS = 3000;
const EXIT_DURATION_MS = 180;

const ICONS: Record<ToastVariant, string> = {
  success: "✓",
  error: "!",
  info: "i",
};

/* ---------- Context and hook ---------- */

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used inside a <ToastProvider>");
  }
  return context;
}

/* ---------- Provider ---------- */

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, variant: ToastVariant = "info") => {
      const id = ++nextId.current;
      setToasts((current) => [...current, { id, message, variant }]);
      return id;
    },
    [],
  );

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <style>{toastStyles}</style>
      {/* Always mounted, so screen readers notice toasts being added. */}
      <div
        className="toast-viewport"
        role="log"
        aria-live="polite"
        aria-label="Notifications"
      >
        {toasts.map((item) => (
          <Toast key={item.id} item={item} onRemove={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- Single toast ---------- */

function Toast({
  item,
  onRemove,
}: {
  item: ToastItem;
  onRemove: (id: number) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const remaining = useRef(TOAST_DURATION_MS);
  const paused = hovered || focused;

  // Count down, keeping the time left whenever the toast is paused.
  useEffect(() => {
    if (paused || leaving) return;

    const startedAt = Date.now();
    const timer = window.setTimeout(() => setLeaving(true), remaining.current);

    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(
        0,
        remaining.current - (Date.now() - startedAt),
      );
    };
  }, [paused, leaving]);

  // Remove the toast once its exit animation has played.
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => onRemove(item.id), EXIT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, item.id, onRemove]);

  return (
    <div
      className={`toast toast--${item.variant}${leaving ? " toast--leaving" : ""}`}
      onPointerEnter={(e) => setHovered(e.pointerType === "mouse")}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span className="toast__icon" aria-hidden="true">
        {ICONS[item.variant]}
      </span>
      <p className="toast__message">{item.message}</p>
      <button
        type="button"
        className="toast__close"
        aria-label="Dismiss notification"
        onClick={() => setLeaving(true)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

/* ---------- Demo ---------- */

function Demo() {
  const { toast } = useToast();

  return (
    <main className="demo">
      <style>{demoStyles}</style>
      <h1>Toast notifications</h1>
      <p>Each one disappears after 3 seconds. Hover over a toast to hold it.</p>
      <div className="demo__actions">
        <button
          type="button"
          onClick={() => toast("Your changes were saved.", "success")}
        >
          Show success
        </button>
        <button
          type="button"
          onClick={() =>
            toast("Couldn't save. Check your connection and retry.", "error")
          }
        >
          Show error
        </button>
        <button
          type="button"
          onClick={() => toast("A new version is available.")}
        >
          Show info
        </button>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Demo />
    </ToastProvider>
  );
}

/* ---------- Styles ---------- */

const toastStyles = `
.toast-viewport {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(360px, calc(100vw - 32px));
  pointer-events: none;
}
.toast {
  --accent: #245fa8;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid #d5dbd8;
  border-radius: 10px;
  background: #fff;
  color: #1c2623;
  box-shadow: 0 6px 20px rgb(20 35 30 / 14%);
  font: 14px/1.45 system-ui, sans-serif;
  pointer-events: auto;
  animation: toast-in 200ms ease-out;
}
.toast--success { --accent: #1c7550; }
.toast--error { --accent: #b3332b; }
.toast--leaving {
  animation: toast-out ${EXIT_DURATION_MS}ms ease-in forwards;
}
.toast__icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--accent);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}
.toast__message {
  flex: 1;
  min-width: 0;
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}
.toast__close {
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #53615c;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.toast__close:hover { background: #edf1ef; color: #1c2623; }
.toast__close:focus-visible { outline: 2px solid var(--accent); }

@keyframes toast-in {
  from { opacity: 0; transform: translateY(12px); }
}
@keyframes toast-out {
  to { opacity: 0; transform: translateX(16px); }
}
@media (prefers-reduced-motion: reduce) {
  .toast { animation: none; }
}
`;

const demoStyles = `
body { margin: 0; }
.demo {
  box-sizing: border-box;
  min-height: 100vh;
  padding: clamp(32px, 10vw, 96px) clamp(20px, 8vw, 96px);
  background: #f1f4f2;
  color: #1c2623;
  font: 16px/1.5 system-ui, sans-serif;
}
.demo h1 {
  margin: 0 0 8px;
  font-size: clamp(28px, 5vw, 40px);
  line-height: 1.15;
  letter-spacing: -0.02em;
}
.demo p { margin: 0 0 24px; max-width: 48ch; color: #46534e; }
.demo .toast p { margin: 2px 0 0; color: inherit; }
.demo__actions { display: flex; flex-wrap: wrap; gap: 10px; }
.demo__actions button {
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid #b9c4bf;
  border-radius: 8px;
  background: #fff;
  color: inherit;
  font: inherit;
  font-weight: 550;
  cursor: pointer;
}
.demo__actions button:hover { border-color: #1c2623; }
.demo__actions button:active { background: #e4eae7; }
.demo__actions button:focus-visible {
  outline: 2px solid #245fa8;
  outline-offset: 2px;
}
`;
