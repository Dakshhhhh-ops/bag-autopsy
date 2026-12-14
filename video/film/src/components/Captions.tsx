import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import { SCENES } from "../timing";
import { zoomAt } from "../scenes/Product";
import pages from "../captionPages.json";

/** Burned captions (film.json "captions": true): sentence pages from tools/pages.mjs (the same pages as the v2 SRT),
 *  at most 2 lines of 42 characters, white 44 px semibold on a dark rounded pill, bottom band 48 px up. Centred right of
 *  the phone while the phone is at native size, centred on the frame while it is pushed in. */
type Page = { fromMs: number; toMs: number; lines: string[] };
const PAGES = pages as Page[];

const centreX = (f: number) => {
  const s = SCENES.find((x) => f >= x.from && f < x.from + x.dur);
  if (!s) return 960;
  const r = f - s.from;
  if (s.id === "S01") return r < 18 ? 1190 : 960;
  if (s.id === "S03" || s.id === "S04") return zoomAt(s.id, r, s.dur).k < 0.3 ? 1190 : 960;
  return 960;
};

export const Captions: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (f / fps) * 1000;
  const page = PAGES.find((p) => ms >= p.fromMs && ms < p.toMs);
  if (!page) return null;
  const x = centreX(f);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", bottom: 48, left: x - 700, width: 1400, display: "flex", justifyContent: "center" }}>
        <div style={{ fontFamily: T.sans, fontWeight: 600, fontSize: 44, lineHeight: 1.22, color: "#FFFFFF", textAlign: "center",
          background: "rgba(0,0,0,0.72)", borderRadius: 12, padding: "10px 22px" }}>
          {page.lines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      </div>
    </AbsoluteFill>
  );
};
