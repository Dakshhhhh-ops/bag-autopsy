import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { INOUT, interp, lerp, ramp } from "../lib/anim";
import { sceneData, word } from "../timing";
import { RoomBg } from "../components/RoomBg";
import { BZ, IH, IW, K, Phone, PX, PY, type Box } from "../components/Phone";
import { COL, Provenance, TagChip } from "../components/Panel";
import { MATCH } from "./S00";

/** S01: starts on the W row exactly where the tag card ended (match cut), pulls back to the whole phone at native size,
 *  the hero card (-$32,421) comes up; the name and three tags (what it cost, what it's worth, what to do) beside it. */
export const S01: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const d = sceneData<{ matchStill: string; matchBox: Box; provenance: string[] }>("S01");
  const b = d.matchBox;
  // camera: from the match framing back to 1x
  const m = ramp(f, 4, 46, INOUT);
  const z0 = MATCH.w / (b[2] * K);
  const z = Math.pow(z0, 1 - m) * (1 + 0.05 * ramp(f, 60, Math.max(1, dur - 60), INOUT)); // a slow push after the pull-back: never a frozen frame
  const p = { x: PX + BZ + b[0] * K, y: PY + BZ + b[1] * K }; // W row top-left at 1x
  const P = { x: lerp(MATCH.x, p.x, m), y: lerp(MATCH.y, p.y, m) };
  const tx = P.x - z * p.x, ty = P.y - z * p.y;
  const xray = 1 - ramp(f, 46, 12); // the W-row still hands over to the scene's own screen
  const tilt = interp(f, [50, 90], [0, -13]) + Math.sin(f / 60) * 1.5 * ramp(f, 90, 20);
  const chips = [
    { w: "cost", label: "WHAT IT COST (EST.)", value: "~$9,656", ring: T.loss },
    { w: "worth", label: "WHAT IT'S WORTH", value: "$466" },
    { w: "remains.", label: "WHAT TO DO", value: "SELL", ring: T.sell },
  ];
  const side = ramp(f, 40, 14);
  return (
    <AbsoluteFill>
      <RoomBg lamp={ramp(f, 0, 30)} />
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${z})`, transformOrigin: "0 0" }}>
        <Phone id="S01" tilt={tilt}>
          {xray > 0 && <Img src={staticFile(d.matchStill)} style={{ position: "absolute", left: 0, top: 0, width: IW, height: IH, opacity: xray }} />}
        </Phone>
      </AbsoluteFill>
      <Provenance items={d.provenance} f={f + 20} />
      <div style={{ position: "absolute", left: COL.x + 20, top: 210, opacity: side, translate: `0 ${(1 - side) * 12}px` }}>
        <div style={{ fontFamily: T.sans, fontWeight: 600, fontSize: T.h1, letterSpacing: "-0.02em", color: T.fg, lineHeight: 1 }}>Bag Autopsy</div>
        <div style={{ fontFamily: T.sans, fontSize: T.body, color: T.muted, marginTop: 18 }}>A Seeker app for your Solana wallet, token by token</div>
      </div>
      <div style={{ position: "absolute", left: COL.x + 20, top: 500, display: "flex", flexDirection: "column", gap: 26 }}>
        {chips.map((c, i) => {
          const k = ramp(f, word("n01b", c.w, 0, -0.1), 10);
          return (
            <div key={i} style={{ opacity: k, translate: `${(1 - k) * 30}px 0`, rotate: `${(1 - k) * -6 + Math.sin(f / 50 + i) * 0.6}deg`, transformOrigin: "0 50%" }}>
              <TagChip label={c.label} value={c.value} w={470} ring={(c as { ring?: string }).ring} />
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: COL.x + 520, top: 560, width: 470, fontFamily: T.sans, fontSize: 30, color: T.muted, opacity: ramp(f, word("n01b", "cost", 0, 0.3), 12) }}>
        The W tag, from the snapshot wallet
      </div>
    </AbsoluteFill>
  );
};
