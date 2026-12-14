import React from "react";
import { T } from "../theme";
import { ramp } from "../lib/anim";

/** Right-hand column of every product beat (x 760 → 1824). */
export const COL = { x: 760, w: 1064 };
/** y below the provenance strip (one chip per row, ~52 px each) */
export const belowProv = (n: number) => 64 + n * 52 + 26;
/** provenance rows: one per item (items never wrap: nowrap, kept under ~66 mono chars) */
export const provRows = (items: string[]) => items.length;

/** Provenance strip: the app's banner (raised surface, 3px lamp rail, radius 8), one per fact, plus a lamp toe-tag
 *  "SPED UP Nx" while a compressed segment plays. */
/** x/top/w place it in free space beside the phone; with w it wraps instead of running over the device.
 *  itemsO fades the strips alone (the sped-up chip stays while the capture is compressed). */
export const Provenance: React.FC<{ items: string[]; speed?: number; f: number; x?: number; top?: number; w?: number; itemsO?: number }> = ({ items, speed = 1, f, x = COL.x, top = 64, w, itemsO = 1 }) => (
  <div style={{ position: "absolute", left: x, top, width: w ?? COL.w, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10, opacity: ramp(f, 4, 10) }}>
    {itemsO > 0 && items.map((t) => (
      <div key={t} style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 28, letterSpacing: "-0.02em", whiteSpace: w ? "normal" : "nowrap", color: T.fg, padding: "6px 16px 6px 14px", lineHeight: 1.35, opacity: itemsO,
        background: T.raised, borderLeft: `3px solid ${T.sell}`, borderRadius: 8 }}>{t}</div>
    ))}
    {speed > 1.04 && <Chip text={`sped up ${speed < 2 ? speed.toFixed(1) : Math.round(speed)}x`} ring={T.room} fill={T.lamp} />}
  </div>
);

/** The app's verdict chip (toe tag): manila (or lamp) fill, ink mono uppercase, radius 3, a punched hole ringed in the
 *  verdict colour on the left. */
export const Chip: React.FC<{ text: string; ring?: string; fill?: string; size?: number; style?: React.CSSProperties }> = ({ text, ring = T.tagInk, fill = T.manila, size = 28, style }) => (
  <div style={{ display: "inline-flex", alignItems: "center", gap: size * 0.5, fontFamily: T.mono, fontWeight: 500, fontSize: size, letterSpacing: "0.1em",
    textTransform: "uppercase", color: T.tagInk, background: fill, borderRadius: 3, padding: `${size * 0.22}px ${size * 0.6}px ${size * 0.22}px ${size * 0.45}px`, lineHeight: 1.25, ...style }}>
    <span style={{ width: size * 0.42, height: size * 0.42, borderRadius: "50%", background: T.room, boxShadow: `0 0 0 ${Math.max(2, size * 0.1)}px ${ring}`, flex: "none" }} />
    {text}
  </div>
);

/** A toe tag (DESIGN.md "film overlay"): manila, ink, radius 3, punched hole ringed in the verdict colour on the left;
 *  mono uppercase label on the first line, the value in mono 600 under it. */
export const TagChip: React.FC<{ label: string; value?: string; w?: number; tone?: string; ring?: string; style?: React.CSSProperties }> = ({ label, value, w = 300, tone = T.tagInk, ring = T.tagInk, style }) => (
  <div style={{ position: "relative", width: w, height: 112, background: T.manila, borderRadius: 3, boxShadow: "0 18px 30px -14px rgba(0,0,0,.8)",
    padding: "14px 18px 0 64px", boxSizing: "border-box", ...style }}>
    <div style={{ position: "absolute", left: 22, top: 42, width: 22, height: 22, borderRadius: 11, background: T.room, boxShadow: `0 0 0 4px ${ring}` }} />
    <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 28, letterSpacing: "0.1em", color: "rgba(27,24,19,.8)" }}>{label}</div>
    {value && <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: 44, color: tone, lineHeight: 1.1 }}>{value}</div>}
  </div>
);

export const fmt = (v: number, decimals = 0) => v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
