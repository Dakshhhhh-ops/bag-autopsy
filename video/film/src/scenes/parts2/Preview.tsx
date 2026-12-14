// Temporary preview root for the parts2 scenes (own entry, does not touch the lead's Root).
// Sample comps (render --frames=0-N) freeze a list of frames so one render call checks many moments.
import React from "react";
import { Composition, Freeze, useCurrentFrame } from "remotion";
import "../../fonts";
import Cabinet from "./Cabinet";
import Recap from "./Recap";
import EndCard from "./EndCard";

const S = { fps: 30, width: 1920, height: 1080 } as const;
const sampler = (C: React.FC<{ durationInFrames: number }>, dur: number, at: number[]) => () => {
  const f = useCurrentFrame();
  return <Freeze frame={at[Math.min(f, at.length - 1)]}><C durationInFrames={dur} /></Freeze>;
};
const CAB = [40, 130, 200, 230, 300, 360, 440];
const REC = [20, 70, 140, 230, 280, 340, 385, 395, 412];
const END = [10, 40, 90, 170];
export const PreviewRoot: React.FC = () => (
  <>
    <Composition id="P2Cabinet" component={Cabinet} durationInFrames={480} defaultProps={{ durationInFrames: 480 }} {...S} />
    <Composition id="P2Recap" component={Recap} durationInFrames={420} defaultProps={{ durationInFrames: 420 }} {...S} />
    <Composition id="P2EndCard" component={EndCard} durationInFrames={180} defaultProps={{ durationInFrames: 180 }} {...S} />
    <Composition id="SCabinet" component={sampler(Cabinet, 480, CAB)} durationInFrames={480} {...S} />
    <Composition id="SRecap" component={sampler(Recap, 420, REC)} durationInFrames={420} {...S} />
    <Composition id="SEndCard" component={sampler(EndCard, 180, END)} durationInFrames={180} {...S} />
  </>
);
