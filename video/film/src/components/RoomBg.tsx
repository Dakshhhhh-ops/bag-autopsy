import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { T } from "../theme";

/** The examination room as a 2D backdrop for the product beats: black-blue walls with faint steel panel seams,
 *  a cold fill from the top left, a warm lamp pool that drifts slowly (never static), film grain. */
export const RoomBg: React.FC<{ poolX?: number; poolY?: number; lamp?: number }> = ({ poolX = 30, poolY = 48, lamp = 1 }) => {
  const f = useCurrentFrame();
  const a = f / 200;
  const px = poolX + Math.sin(a) * 2.5, py = poolY + Math.cos(a * 0.7) * 2;
  return (
    <AbsoluteFill style={{ backgroundColor: T.room }}>
      {/* steel wall panels */}
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(90deg, rgba(154,164,174,.05) 2px, transparent 2px)`, backgroundSize: "320px 100%",
        backgroundPosition: `${-f * 0.15}px 0`, maskImage: "linear-gradient(180deg, black, transparent 85%)" }} />
      <AbsoluteFill style={{ background: `radial-gradient(70% 60% at 8% 0%, ${T.cold}55, transparent 70%)` }} />
      <AbsoluteFill style={{ opacity: lamp, background: `radial-gradient(38% 46% at ${px}% ${py}%, rgba(255,244,220,.13), rgba(255,244,220,.04) 55%, transparent 75%)` }} />
      {/* steel table edge */}
      <AbsoluteFill style={{ top: "auto", height: 120, background: "linear-gradient(180deg, rgba(154,164,174,.10), rgba(154,164,174,.02) 30%, transparent)",
        borderTop: "1px solid rgba(213,220,226,.10)" }} />
      <Grain />
      <AbsoluteFill style={{ background: "radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.55))" }} />
    </AbsoluteFill>
  );
};

export const Grain: React.FC<{ o?: number }> = ({ o = 0.07 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: o, mixBlendMode: "overlay", pointerEvents: "none" }}>
      <svg width="100%" height="100%">
        <filter id={`grain${f % 8}`}><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 8} /></filter>
        <rect width="100%" height="100%" filter={`url(#grain${f % 8})`} />
      </svg>
    </AbsoluteFill>
  );
};

/** The app's section header as a kicker: a 10 px square in the label colour (the tag-hole echo), Plex Mono Medium
 *  uppercase, +10% tracking, 26 px. */
export const Kicker: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color = T.labelC, style }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: T.mono, fontWeight: 500, fontSize: T.label, letterSpacing: "0.1em", textTransform: "uppercase", color, ...style }}>
    <span style={{ width: 10, height: 10, background: color, flex: "none" }} />{children}
  </div>
);
