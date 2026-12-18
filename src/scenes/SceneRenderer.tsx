import React from "react";
import type { TimedWord } from "../captions/types";
import type { ManifestUi } from "../schema/manifest";
import type { Scene } from "../schema/script";
import type { PresetName } from "../theme";
import { CodeScene } from "./CodeScene";
import { CompareScene } from "./CompareScene";
import { FlowScene } from "./FlowScene";
import { GuessScene } from "./GuessScene";
import { KeywordScene } from "./KeywordScene";
import { ListScene } from "./ListScene";
import { OutputScene } from "./OutputScene";
import { OutroScene } from "./OutroScene";
import { PromptScene } from "./PromptScene";
import { StatScene } from "./StatScene";
import { TextScene } from "./TextScene";
import { TitleScene } from "./TitleScene";
import { UiScene } from "./UiScene";

type SceneRendererProps = {
  scene: Scene;
  preset: PresetName;
  durationInFrames: number;
  handle?: string;
  words?: readonly TimedWord[];
  ui?: ManifestUi;
};

/** Picks the scene component for `scene.type`. */
export const SceneRenderer: React.FC<SceneRendererProps> = ({ scene, handle, words, ui, ...rest }) => {
  switch (scene.type) {
    case "title":
      return <TitleScene scene={scene} {...rest} />;
    case "code":
      return <CodeScene scene={scene} words={words} {...rest} />;
    case "text":
      return <TextScene scene={scene} {...rest} />;
    case "list":
      return <ListScene scene={scene} {...rest} />;
    case "outro":
      return <OutroScene scene={scene} handle={handle} {...rest} />;
    case "compare":
      return <CompareScene scene={scene} {...rest} />;
    case "keyword":
      return <KeywordScene scene={scene} {...rest} />;
    case "output":
      return <OutputScene scene={scene} {...rest} />;
    case "flow":
      return <FlowScene scene={scene} {...rest} />;
    case "stat":
      return <StatScene scene={scene} {...rest} />;
    case "prompt":
      return <PromptScene scene={scene} {...rest} />;
    case "ui":
      return <UiScene scene={scene} words={words} ui={ui} {...rest} />;
    case "guess":
      return <GuessScene scene={scene} words={words} {...rest} />;
  }
};
