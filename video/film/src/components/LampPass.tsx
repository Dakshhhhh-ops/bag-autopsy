import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { INOUT, interp, rand } from "../lib/anim";

/** The signature transition (direction.md §2): the examination lamp swings across the frame. Its cone narrows onto the
 *  left of the outgoing scene while everything outside falls to black; at the cut (frame CUT) the cone sweeps left to
 *  right over the incoming scene, widens, and the room light comes back. Place it from (sceneStart - CUT). */
export const LAMP_LEN = 30, CUT = 12;

export const LampPass: React.FC = () => {
  const f = useCurrentFrame();
  // cone centre (px at the floor), half-width at the floor, darkness outside
  const cx = interp(f, [0, CUT, LAMP_LEN - 6], [960, 380, 1060], INOUT);
  const hw = interp(f, [0, CUT, LAMP_LEN - 8, LAMP_LEN], [1500, 330, 560, 2200], INOUT);
  const dark = interp(f, [0, 7, LAMP_LEN - 7, LAMP_LEN], [0, 1, 1, 0], INOUT);
  const apex = cx - 160 + (cx - 960) * 0.25; // the lamp hangs above, the cone leans as it swings
  const pts = `${apex - 26},-40 ${apex + 26},-40 ${cx + hw},1200 ${cx - hw},1200`;
  const inCone = (x: number, y: number) => {
    const t = (y + 40) / 1240, half = 26 + (hw - 26) * t, c = apex + (cx - apex) * t;
    return Math.abs(x - c) < half * 0.9;
  };
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <filter id="lp-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="34" /></filter>
          <mask id="lp-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <rect width="1920" height="1080" fill="white" />
            <polygon points={pts} fill="black" filter="url(#lp-soft)" />
          </mask>
          <linearGradient id="lp-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={T.lamp} stopOpacity="0.32" />
            <stop offset="1" stopColor={T.lamp} stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <rect width="1920" height="1080" fill={T.room} mask="url(#lp-mask)" opacity={dark} />
        <polygon points={pts} fill="url(#lp-beam)" filter="url(#lp-soft)" opacity={dark * 0.9} style={{ mixBlendMode: "screen" }} />
        {/* dust in the beam */}
        {Array.from({ length: 70 }).map((_, i) => {
          const x = rand(i) * 1920, y = ((rand(i + 99) * 1080 + f * (2 + rand(i + 7) * 3)) % 1080);
          if (!inCone(x, y)) return null;
          return <circle key={i} cx={x + Math.sin(f / 9 + i) * 6} cy={y} r={1.2 + rand(i + 3) * 2} fill={T.lamp} opacity={dark * (0.25 + rand(i + 5) * 0.5)} />;
        })}
        {/* the lamp shade at the top of the cone */}
        <g opacity={dark} transform={`translate(${apex},0)`}>
          <path d="M -70 -10 L 70 -10 L 44 28 L -44 28 Z" fill="#1d2329" stroke="#5d666f" strokeWidth="2" />
          <ellipse cx="0" cy="28" rx="44" ry="7" fill={T.lamp} />
        </g>
      </svg>
    </AbsoluteFill>
  );
};
