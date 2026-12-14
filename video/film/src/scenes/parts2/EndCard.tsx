// S08 end card: title, download line, CoinGecko attribution, one toe tag hanging beside the title.
// Slow drift, breathing lamp light, dust in the light; nothing holds still.
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../../theme";
import { INOUT, lerp, ramp, rand } from "../../lib/anim";
import { Tag } from "./Tag";
import { FACTS } from "./facts";

type Props = { durationInFrames: number; cueFrames?: number[] };

const EndCard: React.FC<Props> = ({ durationInFrames: dur, cueFrames }) => {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  // cues: title, download line, attribution, tag
  const [cT, cL, cA, cG] = cueFrames && cueFrames.length >= 4 ? cueFrames : [6, 16, 26, 10].map((x) => Math.round((x / 30) * fps));
  const drift = ramp(f, 0, dur, INOUT);
  const breathe = 0.5 + 0.5 * Math.sin((f / fps) * Math.PI * 0.9);
  const lampUp = ramp(f, 0, Math.round(fps * 0.8));
  const rise = (at: number) => {
    const k = ramp(f, at, 18);
    return { opacity: k, transform: `translateY(${(1 - k) * 12}px)` };
  };
  const tagT = f - cG;
  const swing = f < cG ? 30 : 24 * Math.exp(-tagT / 16) * Math.cos((tagT * 2 * Math.PI) / 30) + 2.2 * Math.sin(f / 28);
  const underline = ramp(f, cL + 8, 18);

  return (
    <AbsoluteFill style={{ background: T.room, overflow: "hidden" }}>
      {/* breathing lamp pool */}
      <AbsoluteFill style={{ opacity: lampUp * (0.75 + 0.25 * breathe),
        background: `radial-gradient(ellipse 48% 62% at ${lerp(60, 57, drift)}% 36%, rgba(255,244,220,.20) 0%, rgba(255,244,220,.07) 45%, transparent 75%), radial-gradient(ellipse 90% 80% at 30% 70%, rgba(59,74,90,.35), transparent 70%)` }} />
      {/* dust in the light */}
      {Array.from({ length: 46 }).map((_, k) => {
        const sp = 0.25 + rand(k + 4) * 0.5;
        const x = (rand(k) * W + f * sp * 0.6) % W;
        const y = (rand(k + 9) * H - f * sp + H * 4) % H;
        const s = 2 + rand(k + 13) * 3;
        return <div key={k} style={{ position: "absolute", left: x, top: y, width: s, height: s, borderRadius: "50%", background: T.lamp,
          opacity: lampUp * (0.08 + 0.22 * rand(k + 2)) * (0.6 + 0.4 * Math.sin(f / 19 + k)) }} />;
      })}
      <AbsoluteFill style={{ transform: `scale(${lerp(1, 1.035, drift)}) translateX(${lerp(0, -14, drift)}px)` }}>
        <div style={{ position: "absolute", left: 170, top: 330, color: T.fg }}>
          <div style={{ ...rise(cT), fontFamily: T.sans, fontWeight: 600, fontSize: 168, letterSpacing: "-0.02em", lineHeight: 1,
            textShadow: `0 0 ${30 + 20 * breathe}px rgba(255,244,220,.18)` }}>Bag Autopsy</div>
          <div style={{ ...rise(cL), marginTop: 44, fontFamily: T.sans, fontSize: 44 }}>
            <div style={{ color: T.muted, marginBottom: 6 }}>Download the APK:</div>
            <span style={{ position: "relative", fontFamily: T.mono, color: T.fg }}>github.com/Dakshhhhh-ops/bag-autopsy
              <span style={{ position: "absolute", left: 0, bottom: -8, height: 3, width: `${underline * 100}%`, background: T.purple }} />
            </span>
          </div>
          <div style={{ ...rise(cA), marginTop: 40, fontFamily: T.sans, fontSize: 36, color: T.fg }}>
            {FACTS.attribution.replace("CoinGecko API", "")}<span style={{ color: T.lamp, textDecoration: "underline", textUnderlineOffset: 6 }}>CoinGecko API</span>
          </div>
          <div style={{ ...rise(cA + 8), marginTop: 22, fontFamily: T.mono, fontWeight: 500, fontSize: 28, letterSpacing: "0.1em", textTransform: "uppercase", color: T.labelC }}>
            Built for Seeker · Solana Mobile
          </div>
        </div>
        {/* pin + tag */}
        <div style={{ position: "absolute", left: 1409, top: 196, width: 22, height: 22, borderRadius: "50%", opacity: lampUp,
          background: `radial-gradient(circle at 35% 35%, ${T.steelHi}, ${T.steelLo})` }} />
        <Tag x={1420} y={207} angle={swing} yaw={6 * Math.sin(f / 37)} caseNo="Final report" value={String(FACTS.bags)} label="accounts shown"
          opacity={ramp(f, cG, 10)} light={0.85 + 0.15 * breathe} width={290} stringLen={90} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
export default EndCard;
