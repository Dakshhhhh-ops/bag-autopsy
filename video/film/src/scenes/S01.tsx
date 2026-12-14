import React from "react";
import { AbsoluteFill, Img, spring, staticFile, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { INOUT, lerp, ramp } from "../lib/anim";
import { sceneData, word } from "../timing";
import { Kicker, RoomBg } from "../components/RoomBg";
import { BZ, IH, IW, K, Phone, PX, PY, focusXf, type Box } from "../components/Phone";
import { Provenance, TagChip } from "../components/Panel";
import { MATCH } from "./S00";

/** S01: hard cut onto the W row exactly where the tag card ended (match cut), pull back to the whole phone, then push
 *  in on the real hero card (-$32,421 net, 6 bags at a loss -$32,610). The name and three tags sit beside it. */
const HERO: Box = [42, 540, 996, 300];
const FOCUS = { fx: 560, fy: 470, w: 900, h: 600 };
const RX = 1090;

export const S01: React.FC<{ dur: number }> = () => {
  const f = useCurrentFrame();
  const d = sceneData<{ matchStill: string; matchBox: Box; provenance: string[]; heroNote: string; wNote: string }>("S01");
  // v3: at "how much the pools will really pay back" a hard cut to the real W card (Paid / Exit lines): no frozen hero hold
  const cutW = word("n01a", "how", 0, -0.15);
  const onW = f >= cutW;
  const b = d.matchBox;
  // camera: from the match framing back to 1x
  const m = 0.35 * ramp(f, 4, 18, INOUT); // a short pull-back only: the phone never sits small
  const z0 = MATCH.w / (b[2] * K);
  const z = Math.pow(z0, 1 - m);
  const p = { x: PX + BZ + b[0] * K, y: PY + BZ + b[1] * K }; // W row top-left at 1x
  const P = { x: lerp(MATCH.x, p.x, m), y: lerp(MATCH.y, p.y, m) };
  const tx = P.x - z * p.x, ty = P.y - z * p.y;
  const xray = f < 18 || onW ? 1 : 0; // hard hand-over to the scene's own screen: no double exposure
  const kz = f >= 18 ? 1 : 0; // hard cut from the W row onto the framed hero card
  const fx = onW ? focusXf(b, 1, FOCUS) : focusXf(HERO, kz, FOCUS);
  const tilt = 0; // v3: no tilted establishing beat (the phone never sits small)
  const chips = [
    { w: "cost,", label: "WHAT IT COST (EST.)", value: "~$9,656", ring: T.loss },
    { w: "pools", label: "WHAT IT'S WORTH", value: "$466" },
    { w: "back.", label: "WHAT TO DO", value: "SELL", ring: T.sell },
  ];
  const side = ramp(f, 40, 14);
  return (
    <AbsoluteFill>
      <RoomBg lamp={ramp(f, 0, 30)} />
      <AbsoluteFill style={{ transform: fx.transform, transformOrigin: "0 0" }}>
        <AbsoluteFill style={{ transform: f < 18 ? `translate(${tx}px, ${ty}px) scale(${z})` : undefined, transformOrigin: "0 0" }}>
          <Phone id="S01" tilt={tilt}>
            {xray > 0 && <Img src={staticFile(d.matchStill)} style={{ position: "absolute", left: 0, top: 0, width: IW, height: IH }} />}
          </Phone>
        </AbsoluteFill>
      </AbsoluteFill>
      {kz > 0.01 && (
        <div style={{ position: "absolute", left: fx.rect.x - 14, top: fx.rect.y - 14, width: fx.rect.w + 28, height: fx.rect.h + 28, borderRadius: 18,
          boxShadow: `0 0 0 3000px rgba(8,10,12,${0.74 * kz})`, border: `3px solid rgba(244,233,207,${0.55 * kz})` }} />
      )}
      {kz > 0.5 && (
        <div style={{ position: "absolute", left: fx.rect.x - 14, top: fx.rect.y + fx.rect.h + 34, fontFamily: T.mono, fontWeight: 500, fontSize: 30,
          lineHeight: 1.3, color: T.labelC, background: "rgba(0,0,0,0.82)", borderRadius: 10, padding: "8px 16px", width: "max-content", opacity: onW ? 1 : ramp(f, 30, 10) }}>{onW ? d.wNote : d.heroNote}</div>
      )}
      {/* after the pull-back only, in the right column above the name: never over the phone */}
      <Provenance items={d.provenance} f={f - 60} x={RX} top={40} w={780} />
      <div style={{ position: "absolute", left: RX, top: 170, width: 830, opacity: side, translate: `0 ${(1 - side) * 12}px` }}>
        <div style={{ fontFamily: T.sans, fontWeight: 600, fontSize: T.h1, letterSpacing: "-0.02em", color: T.fg, lineHeight: 1 }}>Bag Autopsy</div>
        <div style={{ fontFamily: T.sans, fontSize: 34, color: T.muted, marginTop: 16 }}>What each bag cost, and what the pools pay back</div>
      </div>
      <div style={{ position: "absolute", left: RX, top: 430, opacity: ramp(f, word("n01a", "cost,", 0, -0.3), 10) }}>
        <Kicker color={T.lamp}>The W tag · snapshot wallet</Kicker>
      </div>
      <div style={{ position: "absolute", left: RX, top: 490, display: "flex", flexDirection: "column", gap: 22 }}>
        {chips.map((c, i) => {
          const k = ramp(f, word("n01a", c.w, 0, -0.1), 10);
          return (
            <div key={i} style={{ opacity: k, translate: `${(1 - k) * 30}px 0`, rotate: `${(1 - k) * -6 + Math.sin(f / 50 + i) * 0.6}deg`, transformOrigin: "0 50%" }}>
              <TagChip label={c.label} value={c.value} w={470} ring={(c as { ring?: string }).ring} />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
