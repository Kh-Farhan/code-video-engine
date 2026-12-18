import React, { useMemo } from "react";
import { AbsoluteFill, Html5Audio, Series, staticFile } from "remotion";
import { sceneCaptions } from "../captions/pages";
import { chunksFromManifestCaptions } from "../captions/scene";
import { Backdrop } from "../components/Backdrop";
import { BackgroundMusic } from "../components/BackgroundMusic";
import { BrandHandle } from "../components/BrandHandle";
import { Caption } from "../components/Caption";
import { ProgressBar } from "../components/ProgressBar";
import { SafeAreaOverlay } from "../components/SafeAreaOverlay";
import { colors, DEFAULT_CAPTION_STYLE, DEFAULT_LOOK } from "../theme";
import type { ExplainerVideoProps } from "./explainerMetadata";
import { LoopBridge } from "./LoopBridge";
import { SceneRenderer } from "./SceneRenderer";

/**
 * The full video: every manifest scene in order, each with its duration and
 * captions, plus optional background music ducked under the narration.
 * Narration is one continuous track from frame 0 (`manifest.narration`), or,
 * in older and --per-scene-audio manifests, one file per scene. Total length
 * is set by `calculateExplainerMetadata`.
 */
export const ExplainerVideo: React.FC<ExplainerVideoProps> = ({
  manifest,
  preset,
  withAudio = true,
  withCaptions = true,
  look,
  debugSafeArea = false,
  loop,
}) => {
  const resolvedLook = look ?? manifest.style?.look ?? DEFAULT_LOOK;
  // Shorts replay on their own, so they end on a still of frame 0; long-form videos do not.
  const loopBack = (loop ?? preset === "short") && manifest.scenes.length > 0;
  const captionStyle = manifest.style?.captions ?? DEFAULT_CAPTION_STYLE;
  // Caption[] per scene: word timings when the manifest has them, estimated otherwise.
  const captions = useMemo(
    () => manifest.scenes.map((entry) => sceneCaptions(entry, manifest.fps)),
    [manifest],
  );
  // Word timings in frames, for scenes that time steps to spoken cues.
  const sceneWords = useMemo(
    () =>
      manifest.scenes.map((entry) =>
        chunksFromManifestCaptions(entry.captions).flatMap((c) => c.words),
      ),
    [manifest],
  );
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      <Backdrop look={resolvedLook} />
      <Series>
        {manifest.scenes.map((entry, i) => (
          <Series.Sequence
            key={i}
            name={`${i + 1}. ${entry.scene.type}`}
            durationInFrames={entry.durationInFrames}
          >
            <SceneRenderer
              scene={entry.scene}
              preset={preset}
              durationInFrames={entry.durationInFrames}
              handle={manifest.brand?.handle}
              words={sceneWords[i]}
              ui={entry.ui}
            />
            {withAudio && entry.audio && !manifest.narration ? (
              <Html5Audio src={staticFile(entry.audio)} />
            ) : null}
            {withCaptions ? (
              <Caption captions={captions[i] ?? []} preset={preset} variant={captionStyle} />
            ) : null}
          </Series.Sequence>
        ))}
      </Series>
      {withAudio && manifest.narration ? (
        <Html5Audio src={staticFile(manifest.narration.src)} name="Narration" />
      ) : null}
      {withAudio && manifest.music ? (
        <BackgroundMusic music={manifest.music} scenes={manifest.scenes} />
      ) : null}
      {manifest.brand ? <BrandHandle handle={manifest.brand.handle} preset={preset} /> : null}
      <ProgressBar />
      {loopBack ? <LoopBridge first={manifest.scenes[0]!} look={resolvedLook} preset={preset} /> : null}
      {debugSafeArea ? <SafeAreaOverlay preset={preset} /> : null}
    </AbsoluteFill>
  );
};
