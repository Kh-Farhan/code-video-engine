import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { UiShot } from "../schema/manifest";
import type { UiScene as UiSceneData } from "../schema/script";
import { colors, fonts, presets, radius, spacing, type PresetName } from "../theme";
import { enter, riseIn } from "./animation";
import { SceneFrame, visualZoneSize } from "./SceneFrame";
import { cuedRevealFrame, framesAt, UI_WIPE_SECONDS } from "./timing";
import type { SceneProps } from "./types";

/** Gap between the Before/After tag and the screenshot. */
const TAG_GAP = spacing.sm;

/** Tag pill height for a preset, in px. */
const tagHeight = (preset: PresetName): number => Math.round(presets[preset].fontSize.body * 1.5);

/**
 * Scale the screenshots are drawn at: as large as every one of them fits
 * `box`, so BEFORE and AFTER share one scale and compare like for like.
 * Small snippets are scaled up too, so a button fills the frame.
 */
export const fitScale = (
  shots: readonly Pick<UiShot, "width" | "height">[],
  box: { width: number; height: number },
): number => Math.min(...shots.map((s) => Math.min(box.width / s.width, box.height / s.height)));

/**
 * Real rendered UI: the screenshot from build-manifest, fitted to the visual
 * zone. With an AFTER shot it opens on BEFORE (red tag), then wipes left to
 * right to AFTER (green tag) on the cue word.
 */
export const UiScene: React.FC<SceneProps<UiSceneData>> = ({ scene, preset, durationInFrames, words, ui }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const zone = visualZoneSize(preset);
  const card = riseIn(enter(frame, fps, 0));

  if (!ui) {
    return (
      <SceneFrame preset={preset} durationInFrames={durationInFrames} align="center">
        <div
          style={{
            width: zone.width,
            padding: spacing.lg,
            border: `3px dashed ${colors.border}`,
            borderRadius: radius.lg,
            fontFamily: fonts.mono,
            fontSize: presets[preset].fontSize.body,
            color: colors.textMuted,
            textAlign: "center",
            ...card,
          }}
        >
          UI screenshot missing: run pnpm video build-manifest
        </div>
      </SceneFrame>
    );
  }

  const tagged = ui.after !== undefined;
  const tag = tagHeight(preset);
  const box = { width: zone.width, height: zone.height - (tagged ? tag + TAG_GAP : 0) };
  const scale = fitScale(ui.after ? [ui.before, ui.after] : [ui.before], box);
  const size = (shot: UiShot) => ({ width: Math.round(shot.width * scale), height: Math.round(shot.height * scale) });
  const before = size(ui.before);
  const after = ui.after ? size(ui.after) : before;
  const wipeAt = cuedRevealFrame(durationInFrames, words ?? [], scene.cue, framesAt(fps, 0.5));
  const wipe = tagged
    ? interpolate(frame, [wipeAt, wipeAt + framesAt(fps, UI_WIPE_SECONDS)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.inOut(Easing.cubic),
      })
    : 0;
  // The frame grows or shrinks with the wipe, so neither shot shows empty bars.
  const frameSize = {
    width: Math.max(before.width, after.width),
    height: Math.round(interpolate(wipe, [0, 1], [before.height, after.height])),
  };
  const afterTag = enter(frame, fps, wipeAt + framesAt(fps, UI_WIPE_SECONDS * 0.6), true);

  return (
    <SceneFrame preset={preset} durationInFrames={durationInFrames} align="center">
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: TAG_GAP, ...card }}>
        {tagged ? (
          <div style={{ position: "relative", height: tag, width: frameSize.width }}>
            <Tag label="Before" color={colors.danger} height={tag} style={{ opacity: 1 - wipe }} />
            <Tag
              label="After"
              color={colors.success}
              height={tag}
              style={{ opacity: Math.min(1, afterTag), transform: `scale(${0.8 + 0.2 * afterTag})` }}
            />
          </div>
        ) : null}
        <div
          style={{
            position: "relative",
            width: frameSize.width,
            height: frameSize.height,
            borderRadius: radius.lg,
            overflow: "hidden",
            border: `3px solid ${wipe > 0.5 ? colors.success : tagged ? colors.danger : colors.border}`,
            boxShadow: "0 24px 64px rgba(0, 0, 0, 0.5)",
            backgroundColor: colors.surface,
          }}
        >
          <Shot shot={ui.before} size={before} />
          {ui.after ? (
            <>
              <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${((1 - wipe) * 100).toFixed(3)}% 0 0)` }}>
                <div style={{ position: "absolute", inset: 0, backgroundColor: colors.surface }} />
                <Shot shot={ui.after} size={after} />
              </div>
              {wipe > 0 && wipe < 1 ? (
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: `${(wipe * 100).toFixed(3)}%`,
                    width: 8,
                    marginLeft: -4,
                    backgroundColor: colors.success,
                    boxShadow: `0 0 24px 6px ${colors.success}`,
                  }}
                />
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </SceneFrame>
  );
};

/** One screenshot, at the top of the frame and centered across it. */
const Shot: React.FC<{ shot: UiShot; size: { width: number; height: number } }> = ({ shot, size }) => (
  <Img
    src={staticFile(shot.src)}
    style={{
      position: "absolute",
      left: "50%",
      top: 0,
      width: size.width,
      height: size.height,
      transform: "translateX(-50%)",
      display: "block",
    }}
  />
);

const Tag: React.FC<{ label: string; color: string; height: number; style?: React.CSSProperties }> = ({
  label,
  color,
  height,
  style,
}) => (
  <div
    style={{
      position: "absolute",
      left: 0,
      top: 0,
      height,
      display: "flex",
      alignItems: "center",
      padding: `0 ${Math.round(height * 0.45)}px`,
      borderRadius: height,
      backgroundColor: color,
      color: colors.background,
      fontFamily: fonts.sans,
      fontWeight: 800,
      fontSize: Math.round(height * 0.62),
      letterSpacing: "0.04em",
      transformOrigin: "left center",
      ...style,
    }}
  >
    {label}
  </div>
);
