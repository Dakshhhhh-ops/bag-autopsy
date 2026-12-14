// Manila toe tag hanging from a pivot (string + reinforced hole + card). Pure HTML/SVG, all motion from props.
import React from "react";
import { T } from "../../theme";

export type TagProps = {
  x: number; y: number; // pivot (string top) in px
  angle: number; // swing, degrees
  yaw?: number; // slight turn, degrees
  width?: number;
  stringLen?: number;
  caseNo: string;
  value: string;
  label: string;
  stamp?: { text: string; color: string };
  light?: number; // 0..1.2 brightness from the lamp
  opacity?: number;
  scale?: number;
  labelSize?: number;
};

export const Tag: React.FC<TagProps> = ({ x, y, angle, yaw = 0, width = 290, stringLen = 70, caseNo, value, label, stamp,
  light = 1, opacity = 1, scale = 1, labelSize = 36 }) => {
  const hole = 40;
  return (
    <div style={{ position: "absolute", left: x - width / 2, top: y, width, opacity, transformOrigin: "50% 0",
      transform: `perspective(1400px) scale(${scale}) rotate(${angle}deg) rotateY(${yaw}deg)`, filter: `brightness(${light})` }}>
      <svg width={width} height={stringLen + hole / 2} style={{ display: "block", marginBottom: -hole / 2 - 26 }}>
        <path d={`M${width / 2},0 L${width / 2 - 9},${stringLen + hole / 2 - 4} M${width / 2},0 L${width / 2 + 9},${stringLen + hole / 2 - 4}`}
          stroke={T.string} strokeWidth={2.2} fill="none" opacity={0.9} />
      </svg>
      <div style={{ position: "relative", width, paddingTop: 26 + hole + 14, paddingBottom: 26, paddingInline: 26, boxSizing: "border-box",
        background: `linear-gradient(170deg, #EFE4C6 0%, ${T.manila} 45%, #D9CBA6 100%)`, color: T.tagInk,
        clipPath: "polygon(22% 0, 78% 0, 100% 9%, 100% 100%, 0 100%, 0 9%)",
        boxShadow: `inset 0 0 0 2px ${T.manilaEdge}`, fontFamily: T.sans }}>
        {/* reinforced hole */}
        <div style={{ position: "absolute", left: width / 2 - hole / 2, top: 20, width: hole, height: hole, borderRadius: "50%",
          background: T.room, boxShadow: `0 0 0 7px ${T.manilaEdge}, 0 0 0 9px #b5a479` }} />
        <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 26, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.72 }}>{caseNo}</div>
        <div style={{ fontFamily: T.mono, fontSize: 132, fontWeight: 600, lineHeight: 1, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>{value}</div>
        <div style={{ height: 2, background: T.tagInk, opacity: 0.35, margin: "14px 0 12px" }} />
        <div style={{ fontFamily: T.sans, fontSize: labelSize, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.1, minHeight: 80 }}>{label}</div>
        {stamp && (
          <div style={{ display: "inline-block", marginTop: 14, padding: "4px 14px", border: `3px solid ${stamp.color}`, color: stamp.color,
            fontFamily: T.mono, fontWeight: 600, fontSize: 30, letterSpacing: "0.1em", borderRadius: 3, filter: "saturate(1.2) brightness(0.85)" }}>{stamp.text}</div>
        )}
      </div>
    </div>
  );
};
