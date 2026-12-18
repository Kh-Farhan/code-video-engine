import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { GuessScene as GuessSceneData } from "../schema/script";
import { colors, fonts, presets, radius, spacing, type PresetName } from "../theme";
import { enter, riseIn } from "./animation";
import { CheckMark } from "./marks";
import { SceneFrame, visualZoneSize } from "./SceneFrame";
import { framesAt, guessFrames } from "./timing";
import type { SceneProps } from "./types";

/** Option label size. Big: these are the two things the viewer picks between. */
const OPTION: Record<PresetName, number> = { short: 72, long: 64 };
/** Question size bounds; long questions step down, never below 56 in `short`. */
const QUESTION: Record<PresetName, { max: number; min: number }> = {
  short: { max: 72, min: 56 },
  long: { max: 72, min: 52 },
};
/** How much the options grow at the top of each pulse. Gentle on purpose. */
export const GUESS_PULSE_SCALE = 0.035;
/** Seconds per pulse. */
const PULSE_SECONDS = 0.8;
/** Opacity the wrong option fades to. */
const WRONG_OPACITY = 0.25;

/** Question font size: shrinks with length, within the preset's bounds. */
export const guessQuestionSize = (question: string, preset: PresetName): number => {
  const { max, min } = QUESTION[preset];
  return Math.max(min, Math.min(max, Math.round(max - Math.max(0, question.length - 30) * 0.5)));
};

/**
 * 1 + a gentle pulse while the viewer is guessing (from `pulseStart` until
 * `reveal`), 1 otherwise. Each pulse eases up and back down.
 */
export const guessPulseScale = (frame: number, fps: number, pulseStart: number, reveal: number): number => {
  if (frame < pulseStart || frame >= reveal) return 1;
  const t = (frame - pulseStart) / Math.max(1, framesAt(fps, PULSE_SECONDS));
  return 1 + GUESS_PULSE_SCALE * Math.sin(Math.PI * (t % 1));
};

/**
 * A prediction moment: the question, then two big option buttons. During the
 * pause they pulse gently; on the cue word the right one turns green with a
 * check and the wrong one fades.
 */
export const GuessScene: React.FC<SceneProps<GuessSceneData>> = ({
  scene,
  preset,
  durationInFrames,
  words,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const zone = visualZoneSize(preset);
  const stacked = preset === "short";
  const at = guessFrames(durationInFrames, fps, words, scene.cue);
  const question = riseIn(enter(frame, fps, at.question));
  const pulse = guessPulseScale(frame, fps, at.pulseStart, at.reveal);
  const revealed = enter(frame, fps, at.reveal, true);
  const gap = stacked ? spacing.md : spacing.lg;
  const button = stacked
    ? { width: zone.width, height: Math.round(OPTION[preset] * 2.6) }
    : { width: Math.round((zone.width - gap) / 2), height: Math.round(OPTION[preset] * 3) };

  return (
    <SceneFrame preset={preset} durationInFrames={durationInFrames} align="center">
      <div
        style={{
          width: zone.width,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: stacked ? spacing.xl : spacing.lg,
        }}
      >
        <div
          style={{
            fontFamily: fonts.sans,
            fontWeight: 800,
            fontSize: guessQuestionSize(scene.question, preset),
            lineHeight: 1.15,
            textAlign: "center",
            color: colors.textStrong,
            maxWidth: zone.width,
            ...question,
          }}
        >
          {scene.question}
        </div>
        <div style={{ display: "flex", flexDirection: stacked ? "column" : "row", gap }}>
          {scene.options.map((option, i) => (
            <OptionButton
              key={i}
              label={option}
              letter={i === 0 ? "A" : "B"}
              correct={option === scene.answer}
              size={button}
              preset={preset}
              enterAt={at.options + i * framesAt(fps, 0.1)}
              pulse={pulse}
              revealed={revealed}
              revealAt={at.reveal}
            />
          ))}
        </div>
      </div>
    </SceneFrame>
  );
};

const OptionButton: React.FC<{
  label: string;
  letter: string;
  correct: boolean;
  size: { width: number; height: number };
  preset: PresetName;
  enterAt: number;
  pulse: number;
  /** 0 to 1 progress of the reveal (springy). */
  revealed: number;
  revealAt: number;
}> = ({ label, letter, correct, size, preset, enterAt, pulse, revealed, revealAt }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const font = OPTION[preset];
  const rise = riseIn(enter(frame, fps, enterAt), 60);
  const r = Math.min(1, Math.max(0, revealed));
  const isRevealed = frame >= revealAt;
  const border = correct && isRevealed ? colors.success : colors.accent;
  const fill = correct
    ? `rgba(158, 206, 106, ${(0.22 * r).toFixed(3)})`
    : "rgba(122, 162, 247, 0.08)";
  const opacity = Number(rise.opacity) * (correct ? 1 : interpolate(r, [0, 1], [1, WRONG_OPACITY]));
  const scale = pulse * (correct ? 1 + 0.05 * Math.sin(Math.PI * r) : 1 - 0.04 * r);
  const ring = Math.round(((pulse - 1) / GUESS_PULSE_SCALE) * 10 + (correct ? 10 * r : 0));
  const chip = Math.round(font * 1.25);
  const { fontSize } = presets[preset];

  return (
    <div
      style={{
        width: size.width,
        height: size.height,
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        gap: spacing.md,
        padding: `0 ${spacing.lg}px`,
        backgroundColor: colors.surface,
        backgroundImage: `linear-gradient(${fill}, ${fill})`,
        border: `5px solid ${border}`,
        borderRadius: radius.lg * 1.5,
        boxShadow: `0 20px 56px rgba(0, 0, 0, 0.45), 0 0 0 ${ring}px ${border}2e`,
        opacity,
        transform: `${rise.transform} scale(${scale})`,
      }}
    >
      <div
        style={{
          width: chip,
          height: chip,
          borderRadius: radius.md,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: fonts.sans,
          fontWeight: 800,
          fontSize: Math.max(fontSize.body, Math.round(font * 0.7)),
          color: correct && isRevealed ? colors.background : colors.accent,
          backgroundColor: correct && isRevealed ? colors.success : colors.surfaceRaised,
        }}
      >
        {letter}
      </div>
      <div
        style={{
          flex: 1,
          fontFamily: fonts.mono,
          fontWeight: 800,
          fontSize: font,
          lineHeight: 1.1,
          color: colors.textStrong,
          overflowWrap: "anywhere",
        }}
      >
        {label}
      </div>
      {correct && isRevealed ? (
        <div style={{ transform: `scale(${r})` }}>
          <CheckMark size={chip} draw={interpolate(frame, [revealAt, revealAt + framesAt(fps, 0.35)], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })} />
        </div>
      ) : null}
    </div>
  );
};
