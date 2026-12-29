import { useState, type CSSProperties } from "react";

export interface AvatarProps {
  /** The user's full name, used for alt text and the initials fallback. */
  name: string;
  /** URL of the user's photo. Initials are shown if it is missing or fails to load. */
  src?: string | null;
}

const SIZE = 48;

const baseStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  width: SIZE,
  height: SIZE,
  borderRadius: "50%",
  overflow: "hidden",
  backgroundColor: "#e2e8f0",
  color: "#334155",
  fontFamily: "system-ui, sans-serif",
  fontSize: SIZE * 0.4,
  fontWeight: 600,
  lineHeight: 1,
  userSelect: "none",
};

const imageStyle: CSSProperties = {
  ...baseStyle,
  display: "inline-block",
  objectFit: "cover",
  // Hides the alt text while the photo is loading; it stays available to screen readers.
  color: "transparent",
};

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";

  // Array.from keeps characters outside the basic Unicode range intact.
  const firstChar = (word: string) => Array.from(word)[0] ?? "";
  const first = firstChar(words[0]);
  const last = words.length > 1 ? firstChar(words[words.length - 1]) : "";

  return (first + last).toUpperCase();
}

export default function Avatar({ name, src }: AvatarProps) {
  // Storing the failed URL, not a boolean, means a new src is tried automatically.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const label = name.trim() || "Unknown user";

  if (src && src !== failedSrc) {
    return (
      <img
        key={src}
        src={src}
        alt={label}
        title={label}
        width={SIZE}
        height={SIZE}
        style={imageStyle}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  return (
    <span role="img" aria-label={label} title={label} style={baseStyle}>
      {getInitials(name)}
    </span>
  );
}
