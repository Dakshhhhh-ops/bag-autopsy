import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import "./fonts";
import { T } from "./theme";
import { FILM, SCENES, cueEnd, word } from "./timing";
import { Captions } from "./components/Captions";
import { CUT, LAMP_LEN, LampPass } from "./components/LampPass";
import { S00 } from "./scenes/S00";
import { S01 } from "./scenes/S01";
import { S02 } from "./scenes/S02";
import { Product } from "./scenes/Product";
import { S05 } from "./scenes/S05";
import Cabinet from "./scenes/parts2/Cabinet";
import Recap from "./scenes/parts2/Recap";
import EndCard from "./scenes/parts2/EndCard";

// Word cues for the parts2 scenes, read from the voice (or estimated while timing is a placeholder).
const BODY: Record<string, React.FC<{ dur: number }>> = {
  S00, S01, S02, S05,
  S03: ({ dur }) => <Product id="S03" dur={dur} />,
  S04: ({ dur }) => <Product id="S04" dur={dur} />,
  S04B: ({ dur }) => <Product id="S04B" dur={dur} />,
  S06: ({ dur }) => <Cabinet durationInFrames={dur} cueFrames={["phone", "backend", "five", "Jupiter", "Solana"].map((w) => word("n06a", w))} />,
  S07: ({ dur }) => <Recap durationInFrames={dur} cueFrames={[...["41", "6", "1", "17"].map((w) => word("n07a", w, 0, -0.3)), cueEnd("n07a", 0.2)]} />,
  S08: ({ dur }) => <EndCard durationInFrames={dur} />, // its default cues: up as the lamp pass lands
};

// a slow camera drift on the flat scenes so no stretch reads as a frozen frame (S00/S01 keep the exact match cut)
const DRIFT = ["S01", "S02", "S03", "S04", "S04B", "S05"]; // v3: S01 drifts too (frame 0 is identity, the match cut holds)
const Drift: React.FC<{ dur: number; children: React.ReactNode }> = ({ dur, children }) => {
  const f = useCurrentFrame();
  const k = f / Math.max(1, dur);
  return <AbsoluteFill style={{ scale: `${1 + 0.035 * k}`, translate: `${14 * Math.sin(f / 70)}px ${6 * Math.sin(f / 90)}px` }}>{children}</AbsoluteFill>;
};

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: T.room }}>
    {SCENES.map((s) => {
      const Body = BODY[s.id];
      return (
        <Sequence key={s.id} from={s.from} durationInFrames={s.dur} name={s.id}>
          {Body ? (DRIFT.includes(s.id) ? <Drift dur={s.dur}><Body dur={s.dur} /></Drift> : <Body dur={s.dur} />) : null}
        </Sequence>
      );
    })}
    {/* the lamp pass at the section changes (direction.md §2) */}
    {SCENES.filter((s) => FILM.lampPass.includes(s.id)).map((s) => (
      <Sequence key={`lamp-${s.id}`} from={s.from - CUT} durationInFrames={LAMP_LEN} name={`lamp pass → ${s.id}`}>
        <LampPass />
      </Sequence>
    ))}
    {FILM.captions && <Captions />}
  </AbsoluteFill>
);
