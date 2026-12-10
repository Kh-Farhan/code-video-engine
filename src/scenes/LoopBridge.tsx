import React from "react";
import { AbsoluteFill, Freeze, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Backdrop } from "../components/Backdrop";
import type { ManifestScene } from "../schema/manifest";
import type { LookName } from "../schema/script";
import { colors, LOOP_BRIDGE_SECONDS, type PresetName } from "../theme";
import { SceneRenderer } from "./SceneRenderer";

type LoopBridgeProps = {
  /** The video's first scene (the title scene of a Short). */
  first: ManifestScene;
  look: LookName;
  preset: PresetName;
};

/**
 * The end of a Short: over its last LOOP_BRIDGE_SECONDS, frame 0 (backdrop
 * and first scene, frozen at their first frame) fades in over everything,
 * captions included. The last frame then matches frame 0, so when the Short
 * replays, the jump back to the start is invisible and the replay feels
 * intentional. Captions pop in again at frame 0 as usual.
 */
export const LoopBridge: React.FC<LoopBridgeProps> = ({ first, look, preset }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const bridge = Math.max(1, Math.round(LOOP_BRIDGE_SECONDS * fps));
  const start = durationInFrames - bridge;
  if (frame < start) return null;
  // Fully opaque on the last frame.
  const opacity = interpolate(frame, [start, durationInFrames - 1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ opacity, backgroundColor: colors.background }}>
      <Freeze frame={0}>
        <Backdrop look={look} />
        <SceneRenderer scene={first.scene} preset={preset} durationInFrames={first.durationInFrames} />
      </Freeze>
    </AbsoluteFill>
  );
};
