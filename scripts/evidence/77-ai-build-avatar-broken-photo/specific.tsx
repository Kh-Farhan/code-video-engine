import { useState, type CSSProperties } from "react";

export interface AvatarProps {
  /** The user's full name, used for alt text and the initials fallback. */
  name: string;
  /** Photo URL. Initials are shown if it is missing or fails to load. */
  src?: string | null;
}

const SIZE = 40;

const baseStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  width: SIZE,
  height: SIZE,
  borderRadius: "50%",
  overflow: "hidden",
};

const imageStyle: CSSProperties = {
  ...baseStyle,
  objectFit: "cover",
};

const initialsStyle: CSSProperties = {
  ...baseStyle,
  backgroundColor: "#e2e8f0",
  color: "#1e293b",
  fontFamily: "system-ui, sans-serif",
  fontSize: SIZE * 0.4,
  fontWeight: 600,
  lineHeight: 1,
  userSelect: "none",
};

/** "Ada Lovelace" -> "AL", "Mary Jane Watson" -> "MW", "Cher" -> "C" */
function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";

  // Array.from splits by code point, so characters outside the BMP stay intact.
  const firstChar = (word: string) => Array.from(word)[0] ?? "";

  const first = firstChar(words[0]);
  const last = words.length > 1 ? firstChar(words[words.length - 1]) : "";
  return (first + last).toUpperCase();
}

export default function Avatar({ name, src }: AvatarProps) {
  // Storing the URL that failed, rather than a boolean, means a new src
  // is automatically tried without needing an effect to reset state.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const label = name.trim() || "Unknown user";

  if (src && src !== failedSrc) {
    return (
      <img
        key={src}
        src={src}
        alt={label}
        width={SIZE}
        height={SIZE}
        style={imageStyle}
        onError={() => setFailedSrc(src)}
        ref={(img) => {
          // Catches images that failed before React attached onError (e.g. SSR).
          if (img?.complete && img.naturalWidth === 0) setFailedSrc(src);
        }}
      />
    );
  }

  return (
    <span role="img" aria-label={label} title={label} style={initialsStyle}>
      {getInitials(name)}
    </span>
  );
}
