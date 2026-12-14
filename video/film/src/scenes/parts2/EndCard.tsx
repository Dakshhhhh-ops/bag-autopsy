// S08 end card: title, download line, CoinGecko attribution, one toe tag hanging beside the title.
// Slow drift, breathing lamp light, dust in the light; nothing holds still.
import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../../theme";
import { INOUT, lerp, ramp, rand } from "../../lib/anim";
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
        <div style={{ position: "absolute", left: 150, top: 250, color: T.fg }}>
          <div style={{ ...rise(cT), fontFamily: T.sans, fontWeight: 600, fontSize: 168, letterSpacing: "-0.02em", lineHeight: 1,
            textShadow: `0 0 ${30 + 20 * breathe}px rgba(255,244,220,.18)` }}>Bag Autopsy</div>
          <div style={{ ...rise(cT + 4), marginTop: 22, fontFamily: T.sans, fontSize: 44, color: T.muted }}>What your bags cost, and what you can get back</div>
          <div style={{ ...rise(cL), marginTop: 46, fontFamily: T.sans, fontSize: 40, color: T.fg }}>Install the APK · Open demo autopsy · no wallet needed</div>
          <div style={{ ...rise(cL + 4), marginTop: 18, fontFamily: T.sans, fontSize: 40 }}>
            <span style={{ position: "relative", fontFamily: T.mono, color: T.fg }}>github.com/Dakshhhhh-ops/bag-autopsy
              <span style={{ position: "absolute", left: 0, bottom: -8, height: 3, width: `${underline * 100}%`, background: T.purple }} />
            </span>
          </div>
          <div style={{ ...rise(cA), marginTop: 44, fontFamily: T.sans, fontSize: 34, color: T.fg }}>
            {FACTS.attribution.replace("CoinGecko API", "")}<span style={{ color: T.lamp, textDecoration: "underline", textUnderlineOffset: 6 }}>CoinGecko API</span>
            <span style={{ color: T.muted }}> · Not tax or financial advice</span>
          </div>
        </div>
        {/* QR to the latest GitHub release (dark on light: scans more reliably than inverted) */}
        <div style={{ ...rise(cG), position: "absolute", left: 1450, top: 300, width: 300, textAlign: "center" }}>
          <div style={{ background: "#FFFFFF", padding: 16, borderRadius: 12, boxShadow: "0 24px 40px -16px rgba(0,0,0,.85)" }}>
            <Img src={staticFile("stills/qr.png")} style={{ width: 268, height: 268, display: "block" }} />
          </div>
          <div style={{ marginTop: 16, fontFamily: T.mono, fontSize: 28, letterSpacing: "0.08em", color: T.labelC, textTransform: "uppercase" }}>Scan: latest APK</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
export default EndCard;
