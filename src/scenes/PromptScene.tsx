import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { PromptScene as PromptSceneData } from "../schema/script";
import { colors, fonts, radius, spacing, type PresetName } from "../theme";
import { enter, riseIn } from "./animation";
import { SceneFrame, visualZoneSize } from "./SceneFrame";
import { framesAt, promptFrames } from "./timing";
import type { SceneProps } from "./types";

/** Prompt and reply text sizes. `short` never goes below the 48px phone minimum. */
const TEXT: Record<PresetName, { prompt: number; reply: number; label: number }> = {
  short: { prompt: 52, reply: 48, label: 40 },
  long: { prompt: 48, reply: 44, label: 34 },
};
/** Longest prompt (in characters) that keeps the larger size; longer ones step down. */
const LONG_PROMPT = 120;
const INNER: Record<PresetName, number> = { short: spacing.md, long: 40 };

/** Prompt font size: one step down for long prompts, never below 48 in `short`. */
export const promptFontSize = (prompt: string, preset: PresetName): number => {
  const base = TEXT[preset].prompt;
  return prompt.length > LONG_PROMPT ? Math.max(preset === "short" ? 48 : 40, base - 4) : base;
};

/** A four-point spark: the generic "assistant" mark. No product logo. */
const Spark: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: "block", flexShrink: 0 }}>
    <path
      d="M50 6 C54 34 66 46 94 50 C66 54 54 66 50 94 C46 66 34 54 6 50 C34 46 46 34 50 6 Z"
      fill={color}
    />
  </svg>
);

/**
 * A chat card: the prompt types into a composer over about 1.5 seconds, the
 * send button lights up, then an optional reply bubble from the assistant
 * comes in after a short "thinking" beat.
 */
export const PromptScene: React.FC<SceneProps<PromptSceneData>> = ({
  scene,
  preset,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const zone = visualZoneSize(preset);
  const inner = INNER[preset];
  const text = TEXT[preset];
  const promptSize = promptFontSize(scene.prompt, preset);
  const at = promptFrames(durationInFrames, fps);

  const card = riseIn(enter(frame, fps, 0));
  const typed = Math.round(
    interpolate(frame, [at.typeStart, at.typeEnd], [0, scene.prompt.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );
  const typing = frame < at.typeEnd;
  const blinkOn = Math.floor(frame / Math.max(1, framesAt(fps, 0.5))) % 2 === 0;
  const sent = enter(frame, fps, at.typeEnd, true);
  const sendSize = Math.round(promptSize * 1.6);
  const showThinking = scene.reply !== undefined && frame >= at.thinking && frame < at.reply;
  const reply = scene.reply !== undefined ? enter(frame, fps, at.reply) : 0;
  const avatar = Math.round(text.reply * 1.5);

  return (
    <SceneFrame preset={preset} durationInFrames={durationInFrames} align="center">
      <div
        style={{
          width: zone.width,
          maxHeight: zone.height,
          display: "flex",
          flexDirection: "column",
          gap: spacing.md,
          ...card,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: spacing.sm,
            fontFamily: fonts.sans,
            fontWeight: 800,
            fontSize: text.label,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: colors.accentAlt,
          }}
        >
          <Spark size={Math.round(text.label * 0.9)} color={colors.accentAlt} />
          {scene.label ?? "Prompt"}
        </div>
        <div
          style={{
            backgroundColor: colors.surface,
            border: `3px solid ${typing ? colors.accent : colors.border}`,
            borderRadius: radius.lg,
            padding: inner,
            display: "flex",
            flexDirection: "column",
            gap: spacing.sm,
            boxShadow: `0 24px 64px rgba(0, 0, 0, 0.45)${typing ? `, 0 0 0 6px ${colors.accent}22` : ""}`,
          }}
        >
          <div
            style={{
              fontFamily: fonts.sans,
              fontWeight: 600,
              fontSize: promptSize,
              lineHeight: 1.3,
              color: colors.text,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              position: "relative",
            }}
          >
            {/* The full prompt holds the space, so the card never grows while typing. */}
            <span style={{ visibility: "hidden" }}>{scene.prompt}</span>
            <span style={{ position: "absolute", inset: 0 }}>
              {scene.prompt.slice(0, typed)}
              {typing || frame < at.typeStart ? (
                <span
                  style={{
                    display: "inline-block",
                    width: Math.max(4, Math.round(promptSize * 0.08)),
                    height: Math.round(promptSize * 1.1),
                    marginLeft: 2,
                    verticalAlign: "text-bottom",
                    backgroundColor: colors.accent,
                    opacity: blinkOn ? 1 : 0,
                  }}
                />
              ) : null}
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <div
              style={{
                width: sendSize,
                height: sendSize,
                borderRadius: sendSize,
                backgroundColor: sent > 0.5 ? colors.accent : colors.surfaceRaised,
                border: `2px solid ${colors.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `scale(${1 + 0.12 * Math.sin(Math.PI * Math.min(1, sent))})`,
              }}
            >
              <svg width={sendSize * 0.5} height={sendSize * 0.5} viewBox="0 0 100 100">
                <path
                  d="M50 82 V22 M24 46 L50 20 L76 46"
                  fill="none"
                  stroke={sent > 0.5 ? colors.background : colors.textMuted}
                  strokeWidth={12}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>
        </div>
        {scene.reply !== undefined ? (
          <div style={{ display: "flex", alignItems: "flex-start", gap: spacing.sm }}>
            <div
              style={{
                width: avatar,
                height: avatar,
                borderRadius: avatar,
                flexShrink: 0,
                backgroundColor: colors.surfaceRaised,
                border: `2px solid ${colors.accentAlt}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                opacity: frame >= at.thinking ? 1 : 0,
              }}
            >
              <Spark size={Math.round(avatar * 0.55)} color={colors.accentAlt} />
            </div>
            {showThinking ? (
              <ThinkingDots size={Math.round(text.reply * 0.4)} frame={frame - at.thinking} fps={fps} height={avatar} />
            ) : (
              <div
                style={{
                  backgroundColor: colors.surfaceRaised,
                  border: `2px solid ${colors.border}`,
                  borderRadius: radius.lg,
                  borderTopLeftRadius: radius.sm,
                  padding: `${spacing.sm}px ${inner}px`,
                  fontFamily: fonts.sans,
                  fontWeight: 600,
                  fontSize: text.reply,
                  lineHeight: 1.3,
                  color: colors.text,
                  ...riseIn(reply, 24),
                }}
              >
                {scene.reply}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </SceneFrame>
  );
};

const ThinkingDots: React.FC<{ size: number; frame: number; fps: number; height: number }> = ({
  size,
  frame,
  fps,
  height,
}) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.6, height, paddingLeft: spacing.sm }}>
    {[0, 1, 2].map((i) => {
      const t = (frame / fps) * 2 * Math.PI * 2 - i * 0.9;
      return (
        <div
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size,
            backgroundColor: colors.textMuted,
            opacity: 0.45 + 0.55 * Math.max(0, Math.sin(t)),
          }}
        />
      );
    })}
  </div>
);
