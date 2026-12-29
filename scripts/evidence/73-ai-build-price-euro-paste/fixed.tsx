import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";

export interface PriceInputProps {
  /** Pass a number or null to control the input. Omit it for uncontrolled use. */
  value?: number | null;
  defaultValue?: number | null;
  /** Called with the parsed number, or null when the field is empty. */
  onChange?: (value: number | null) => void;
  label?: string;
  currencySymbol?: string;
  decimals?: number;
  placeholder?: string;
  name?: string;
  disabled?: boolean;
}

// Keeps values well inside the range where numbers store cents exactly.
const MAX_INTEGER_DIGITS = 12;

/** Reduces any text to digits with at most one decimal point. */
function sanitize(text: string, decimals: number): string {
  // A pasted European price, like 1.299,00
  if (/\.\d{3},\d{1,2}$/.test(text)) {
    text = text.replace(/\./g, "").replace(",", ".");
  }
  const cleaned = text.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  const integer = (dot === -1 ? cleaned : cleaned.slice(0, dot)).replace(
    /^0+(?=\d)/,
    "",
  );
  if (dot === -1 || decimals === 0) return integer;
  const fraction = cleaned.slice(dot + 1).replace(/\./g, "");
  return `${integer}.${fraction.slice(0, decimals)}`;
}

function integerLength(raw: string): number {
  const dot = raw.indexOf(".");
  return dot === -1 ? raw.length : dot;
}

function addSeparators(raw: string): string {
  const end = integerLength(raw);
  return (
    raw.slice(0, end).replace(/\B(?=(\d{3})+$)/g, ",") + raw.slice(end)
  );
}

function toNumber(raw: string): number | null {
  return raw === "" || raw === "." ? null : Number(raw);
}

function fromNumber(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return "";
  const text = Number.isInteger(value)
    ? String(value)
    : value.toFixed(decimals);
  return sanitize(text, decimals);
}

/** Finds the position in formatted text that follows `count` non-comma characters. */
function caretPosition(formatted: string, count: number): number {
  let position = 0;
  let seen = 0;
  while (position < formatted.length && seen < count) {
    if (formatted.charAt(position) !== ",") seen++;
    position++;
  }
  return position;
}

export default function PriceInput({
  value,
  defaultValue = null,
  onChange,
  label = "Price",
  currencySymbol = "$",
  decimals = 2,
  placeholder = "0.00",
  name,
  disabled = false,
}: PriceInputProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // `caret` counts digits and the decimal point, ignoring commas.
  const [edit, setEdit] = useState<{ raw: string; caret: number | null }>(
    () => ({
      raw: fromNumber(value === undefined ? defaultValue : value, decimals),
      caret: null,
    }),
  );

  // Keep in-progress text such as "12." unless the parent's value differs.
  const raw =
    value !== undefined && value !== toNumber(edit.raw)
      ? fromNumber(value, decimals)
      : edit.raw;
  const formatted = addSeparators(raw);

  // Reformatting moves the caret, so put it back after each edit.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input || edit.caret === null || document.activeElement !== input) {
      return;
    }
    const position = caretPosition(input.value, edit.caret);
    input.setSelectionRange(position, position);
  }, [edit]);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const text = event.target.value;
    const selection = event.target.selectionStart ?? text.length;
    const inputType = (event.nativeEvent as InputEvent).inputType;

    let next = sanitize(text, decimals);
    let caret = sanitize(text.slice(0, selection), decimals).length;

    // If only a comma was deleted, delete the neighboring digit instead.
    if (next === raw) {
      if (inputType === "deleteContentBackward" && caret > 0) {
        next = sanitize(raw.slice(0, caret - 1) + raw.slice(caret), decimals);
        caret -= 1;
      } else if (inputType === "deleteContentForward") {
        next = sanitize(raw.slice(0, caret) + raw.slice(caret + 1), decimals);
      }
    }

    // Reject oversized edits and leave the existing value in place.
    if (integerLength(next) > MAX_INTEGER_DIGITS) {
      const added = Math.max(0, text.length - formatted.length);
      setEdit({ raw, caret: Math.max(0, caret - added) });
      return;
    }

    setEdit({ raw: next, caret });

    const nextNumber = toNumber(next);
    if (nextNumber !== toNumber(raw)) onChange?.(nextNumber);
  }

  function handleBlur() {
    // Tidy partial entries: "12." becomes "12" and "12.5" becomes "12.50".
    setEdit({ raw: fromNumber(toNumber(raw), decimals), caret: null });
  }

  return (
    <div style={{ maxWidth: 280, fontFamily: "system-ui, sans-serif" }}>
      <label
        htmlFor={id}
        style={{
          display: "block",
          marginBottom: 6,
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        {label}
      </label>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span aria-hidden="true">{currencySymbol}</span>
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          inputMode={decimals > 0 ? "decimal" : "numeric"}
          autoComplete="off"
          placeholder={placeholder}
          disabled={disabled}
          value={formatted}
          onChange={handleChange}
          onBlur={handleBlur}
          style={{
            flex: 1,
            minWidth: 0,
            boxSizing: "border-box",
            padding: "10px 12px",
            border: "1px solid #8a8f98",
            borderRadius: 8,
            fontSize: 16,
            fontVariantNumeric: "tabular-nums",
          }}
        />
      </div>
    </div>
  );
}
