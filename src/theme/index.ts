/**
 * Theme: timing, aspect-ratio presets, colors, fonts, spacing.
 * Pure data, safe to import from Node (CLI, tests) and from components.
 * Font loading for the browser lives in ./fonts.ts.
 */

export const FPS = 30;

export const secondsToFrames = (seconds: number): number =>
  Math.round(seconds * FPS);

/**
 * Silence added after each scene's audio before the next scene starts. Only
 * used with --per-scene-audio; continuous narration has no padding.
 */
export const SCENE_PADDING_SECONDS = 0.4;
export const SCENE_PADDING_FRAMES = secondsToFrames(SCENE_PADDING_SECONDS);

/**
 * Continuous narration: how long the video runs on after the last spoken
 * word. At most 0.5s: Shorts end on the payoff and loop, with no static end
 * card (viewers left at the old outro card).
 */
export const NARRATION_TAIL_SECONDS = 0.5;

/**
 * The last LOOP_BRIDGE_SECONDS of a Short fade into a still of frame 0 (the
 * backdrop and the title scene's first frame), so the replay from frame 0
 * looks seamless. See LoopBridge.
 */
export const LOOP_BRIDGE_SECONDS = 0.4;

/** Look and caption style used when the script does not set them. */
export const DEFAULT_LOOK = "grid" as const;
export const DEFAULT_CAPTION_STYLE = "pop" as const;

/** Background music levels used when the script does not set them (0 to 1). */
export const MUSIC_VOLUME = 0.3;
export const MUSIC_DUCKED_VOLUME = 0.08;

/** How background music moves, in seconds. Converted to frames at the manifest fps. */
export const musicTiming = {
  /** Ramp down before narration starts. */
  attack: 0.25,
  /** Ramp back up after narration stops. */
  release: 0.6,
  /** Pauses shorter than this stay ducked, so the music does not pump between scenes. */
  hold: 1,
  /** Fade in at the start of the video. */
  fadeIn: 1,
  /** Fade out at the end of the video. */
  fadeOut: 1.5,
} as const;

export const presetNames = ["short", "long"] as const;
export type PresetName = (typeof presetNames)[number];

export type Preset = {
  name: PresetName;
  width: number;
  height: number;
  /** Outer padding around scene content, in px. */
  padding: number;
  fontSize: {
    heading: number;
    subheading: number;
    /** Body text. Never below 48 in `short` so it stays readable on a phone. */
    body: number;
    code: number;
    caption: number;
  };
};

export const presets: Record<PresetName, Preset> = {
  short: {
    name: "short",
    width: 1080,
    height: 1920,
    padding: 72,
    fontSize: { heading: 96, subheading: 56, body: 56, code: 40, caption: 52 },
  },
  long: {
    name: "long",
    width: 1920,
    height: 1080,
    padding: 120,
    fontSize: { heading: 104, subheading: 52, body: 52, code: 36, caption: 44 },
  },
};

/** Dark palette tuned for code on screen. */
export const colors = {
  background: "#0b0f17",
  surface: "#121826",
  surfaceRaised: "#1a2233",
  border: "#2a3447",
  text: "#e6edf3",
  /** Hook headings: the highest contrast on the dark backdrop. */
  textStrong: "#ffffff",
  textMuted: "#8b98ad",
  accent: "#7aa2f7",
  accentAlt: "#bb9af7",
  success: "#9ece6a",
  warning: "#e0af68",
  danger: "#f7768e",
  /** The spoken word in "pop" captions: bright enough to read over any backdrop. */
  captionHighlight: "#ffd43b",
  /** Background behind highlighted code lines. */
  highlight: "rgba(122, 162, 247, 0.16)",
  /** Opacity applied to code lines outside the current highlight. */
  dimOpacity: 0.35,
} as const;

/** Shiki theme id that matches the palette above. */
export const codeTheme = "tokyo-night";

export const fonts = {
  sans: '"Inter", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

export const spacing = {
  xs: 8,
  sm: 16,
  md: 32,
  lg: 48,
  xl: 80,
} as const;

export const radius = {
  sm: 8,
  md: 16,
  lg: 24,
} as const;

/** Insets from each frame edge, in px. */
export type Insets = { top: number; right: number; bottom: number; left: number };

/**
 * Platform safe area: the part of the frame no app UI draws over. Captions
 * and key visuals stay inside it.
 *
 * `short` defaults are conservative across YouTube Shorts, Instagram Reels and
 * TikTok at 1080x1920 (each app's overlay is smaller than this on its own):
 * - bottom 480 (25%): title, description, music and caption UI
 * - right 144: like, comment, share and remix buttons
 * - top 192 (10%): status bar, search, tabs and the Reels header
 * - left 64: a small margin; no app puts buttons on the left
 *
 * `long` (16:9 YouTube) has no permanent overlays, so it only uses the preset
 * padding. Edit these values to retune every layout that depends on them.
 */
export const platformSafeArea: Record<PresetName, Insets> = {
  short: { top: 192, right: 144, bottom: 480, left: 64 },
  long: { top: 0, right: 0, bottom: 0, left: 0 },
};
