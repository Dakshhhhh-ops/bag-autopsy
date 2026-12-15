import React from "react";
import { AbsoluteFill, spring, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { ramp } from "../lib/anim";
import { at, sceneData } from "../timing";
import { Kicker, RoomBg } from "../components/RoomBg";
import { Phone, focusXf, speedAt, type Box, type Focus } from "../components/Phone";
import { COL, Chip, Provenance } from "../components/Panel";
import { Bin3D } from "../components/Bin3D";

/** S03 / S04: the real app on the real phone. Each callout pushes in on the capture region being spoken about (the
 *  app's own text is the number: no re-typeset crops, no count-ups), with a spotlight on that region and a short
 *  side column (title, chips, a note, the CoinGecko endpoint pills). Between callouts the phone sits at native size
 *  with the provenance strip; S03 ends on 17 tags dropping into a steel bin while the SOL counter runs. */
type Ch = { text: string; tone: "sell" | "loss" | "profit" | "fg" | "review" };
type Callout = { at: string; until?: string; note?: string; sub?: string; subSize?: number; box: Box; title: string; chips?: Ch[]; zoom?: boolean; instant?: boolean;
  focus?: Focus; tap?: [number, number, string] };
type Pill = { label: string; on: string; off: string };
type Data = { rest?: number; provenance: string[]; provenanceHold?: number; callouts?: Callout[]; pills?: Pill[]; bin?: { at: string; count: number; sol: number } };

const tone = (t?: string) => (t === "loss" ? T.loss : t === "profit" ? T.profit : t === "sell" ? T.sell : t === "review" ? T.review : T.fg);
const SIDE = { x: 1290, w: 560 };
// rest push-in anchor (stage px): keeps the scaled phone left of the caption band and the side column
const REST_AX = 470, REST_AY = 540;
const lin = (x: number) => x;
const sp = (f: number, d: number) => spring({ frame: f, fps: 30, config: { damping: 200 }, durationInFrames: d });
const lerpBox = (a: Box, b: Box, t: number): Box => [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * t) as Box;

type C = Callout & { f: number; end: number };
const callsOf = (id: string, dur: number): C[] => {
  const d = sceneData<Data>(id);
  const binAt = d.bin ? at(d.bin.at) : Infinity;
  const cs = (d.callouts ?? []).map((c) => ({ ...c, f: at(c.at), u: c.until ? at(c.until) : Infinity }));
  return cs.map((c, i) => ({ ...c, end: Math.min(cs[i + 1]?.f ?? binAt, c.u, binAt, dur) }));
};

/** zoom state at scene frame f: blend k (0 = phone at native size), the box being framed, the active callout */
export const zoomAt = (id: string, f: number, dur: number) => {
  const cs = callsOf(id, dur);
  const i = cs.reduce((a, c, j) => (f >= c.f && f < c.end + 12 ? j : a), -1);
  if (i < 0) return { k: 0, box: null as Box | null, c: null as C | null, i };
  const c = cs[i], prev = cs[i - 1], next = cs[i + 1];
  const z = (x?: C) => !!x && x.zoom !== false;
  if (!z(c)) return { k: 0, box: null, c, i };
  const joinPrev = z(prev) && prev!.end >= c.f - 1;
  const joinNext = z(next) && c.end >= next!.f - 1;
  const a = c.instant ? 1 : sp(f - c.f, 18);
  const kIn = joinPrev ? 1 : a;
  const kOut = joinNext ? 1 : 1 - sp(f - (c.end - 12), 12);
  const box = joinPrev ? lerpBox(prev!.box, c.box, a) : c.box;
  return { k: Math.max(0, Math.min(1, kIn * kOut)), box, c, i };
};

export const Product: React.FC<{ id: string; dur: number }> = ({ id, dur }) => {
  const f = useCurrentFrame();
  const d = sceneData<Data>(id);
  const binAt = d.bin ? at(d.bin.at) : Infinity;
  const binIn = d.bin ? ramp(f, binAt - 4, 12) : 0;
  const zs = zoomAt(id, f, dur);
  const { k, c } = zs;
  const fx0 = zs.box ? focusXf(zs.box, k, c?.focus) : null;
  // the spotlight follows the box through the rest push-in too (fx after the rest scale)
  const bk = 1 + ((d.rest ?? 1) - 1) * (1 - k);
  const fx = fx0 && { ...fx0, rect: { x: fx0.tx + fx0.s * (REST_AX + bk * (fx0.rect.x - fx0.tx) / fx0.s - bk * REST_AX),
    y: fx0.ty + fx0.s * (REST_AY + bk * (fx0.rect.y - fx0.ty) / fx0.s - bk * REST_AY), w: fx0.rect.w * bk, h: fx0.rect.h * bk } };
  const side = c && f < c.end + 6 ? Math.min(ramp(f, c.f, 10), 1 - ramp(f, c.end - 2, 6)) : 0;
  // v4: the "sped up" chip sits under the provenance strip; drop the side column below it while both show
  const chipUp = speedAt(id, f) > 1.04 && (!d.provenanceHold || f < d.provenanceHold * 30 + 15);
  const tapF = c?.tap ? at(c.tap[2]) : -1;
  const tapK = c?.tap ? (f - tapF) / 14 : -1;
  const ring = 160 + 215 * tapK;
  return (
    <AbsoluteFill>
      <RoomBg poolX={20} poolY={50} />
      <AbsoluteFill style={{ clipPath: fx ? `inset(0 ${1920 - SIDE.x + 30}px 0 0)` : undefined }}>
      <AbsoluteFill style={{ transform: fx ? fx.transform : undefined, transformOrigin: "0 0" }}>
      {/* v3 rest push-in: between callouts the phone is scaled up (film.json "rest") so the UI fills more of the frame */}
      <AbsoluteFill style={{ transform: `scale(${bk})`, transformOrigin: `${REST_AX}px ${REST_AY}px` }}>
        <Phone id={id}>
          {c?.tap && tapK >= 0 && tapK <= 1 && (
            <div style={{ position: "absolute", left: c.tap[0] - ring / 2, top: c.tap[1] - ring / 2, width: ring, height: ring, borderRadius: "50%",
              border: `10px solid ${T.lamp}`, opacity: 0.9 * (1 - tapK) }} />
          )}
        </Phone>
      </AbsoluteFill>
      </AbsoluteFill>
      </AbsoluteFill>
      {/* spotlight on the framed region: the rest of the screen dims while pushed in */}
      {fx && k > 0.01 && (
        <div style={{ position: "absolute", left: fx.rect.x - 14, top: fx.rect.y - 14, width: fx.rect.w + 28, height: fx.rect.h + 28, borderRadius: 18,
          boxShadow: `0 0 0 3000px rgba(8,10,12,${0.74 * k}), 0 0 40px rgba(244,233,207,${0.25 * k})`, border: `3px solid rgba(244,233,207,${0.55 * k})` }} />
      )}
      {/* provenance: always in the right column, never over the phone; provenanceHold (s) fades the strips after entry */}
      <Provenance items={d.provenance} speed={speedAt(id, f)} f={f} x={SIDE.x} top={40} w={SIDE.w}
        itemsO={d.provenanceHold ? 1 - ramp(f, d.provenanceHold * 30, 15, lin) : 1} />
      {c && side > 0 && (
        <div style={{ position: "absolute", left: fx ? SIDE.x : COL.x, top: fx ? (chipUp ? 262 : 210) : 300, width: fx ? SIDE.w : COL.w, opacity: side, translate: `0 ${(1 - side) * 12}px` }}>
          <div style={{ display: "inline-block", background: "rgba(0,0,0,0.72)", borderRadius: 12, padding: "10px 20px" }}>
            <Kicker color={T.lamp} style={{ fontSize: 30, whiteSpace: "nowrap" }}>{c.title}</Kicker>
          </div>
          {c.sub && <div style={{ fontFamily: T.sans, fontSize: c.subSize ?? 34, lineHeight: 1.25, color: T.fg, marginTop: 18 }}>{c.sub}</div>}
          {c.note && <div style={{ fontFamily: T.mono, fontSize: 28, lineHeight: 1.35, color: T.labelC, marginTop: 18, whiteSpace: "pre-line" }}>{c.note}</div>}
          {c.chips && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 18, marginTop: 22 }}>
              {c.chips.map((ch, j) => (
                <Chip key={j} text={ch.text} ring={tone(ch.tone)} size={36} style={{ scale: `${0.8 + 0.2 * ramp(f, c.f + 8 + j * 6, 8)}`, opacity: ramp(f, c.f + 6 + j * 6, 6) }} />
              ))}
            </div>
          )}
        </div>
      )}
      {d.pills && <Pills pills={d.pills} f={f} hide={binIn} zoomed={k > 0.3} />}
      {d.bin && f >= binAt - 6 && <BinBlock f={f} start={binAt} count={d.bin.count} sol={d.bin.sol} k={binIn} />}
    </AbsoluteFill>
  );
};

const Pills: React.FC<{ pills: Pill[]; f: number; hide: number; zoomed: boolean }> = ({ pills, f, hide, zoomed }) => {
  const ps = pills.map((p) => ({ ...p, a: at(p.on), b: at(p.off) }));
  const show = ramp(f, ps[0].a - 14, 10) * (1 - hide);
  if (show <= 0) return null;
  return (
    <div style={{ position: "absolute", left: zoomed ? SIDE.x : COL.x, top: zoomed ? 510 : 640, width: zoomed ? SIDE.w : COL.w, opacity: show }}>
      <Kicker style={{ marginBottom: 14 }}>CoinGecko API · 5 endpoints</Kicker>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {ps.map((p) => {
          const lit = Math.min(ramp(f, p.a, 6), 1 - ramp(f, p.b, 10));
          const used = f >= p.b;
          return (
            <div key={p.label} style={{ display: "inline-flex", alignItems: "center", gap: 12, fontFamily: T.mono, fontWeight: 500, fontSize: 28, letterSpacing: "0.02em",
              padding: "6px 16px 6px 12px", borderRadius: 3, lineHeight: 1.25, whiteSpace: "nowrap",
              color: lit > 0.5 ? T.tagInk : used ? T.fg : T.muted, background: lit > 0.5 ? T.manila : used ? T.card : "rgba(0,0,0,0.55)",
              border: `1px solid ${lit > 0.5 ? T.manila : used ? T.borderStrong : T.border}`,
              boxShadow: lit > 0 ? `0 0 ${30 * lit}px rgba(255,236,196,${0.35 * lit})` : "none", scale: `${1 + 0.04 * lit}` }}>
              <span style={{ width: 11, height: 11, borderRadius: "50%", background: lit > 0.5 ? T.room : "transparent", flex: "none",
                boxShadow: `0 0 0 3px ${lit > 0.5 ? T.tagInk : used ? T.profit : T.borderStrong}` }} />
              {p.label}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const BinBlock: React.FC<{ f: number; start: number; count: number; sol: number; k: number }> = ({ f, start, count, sol, k }) => {
  const landed = Array.from({ length: count }).filter((_, i) => f >= start + 8 + i * 4 + 16).length;
  const run = landed / count; // SOL steps up as each tag lands
  return (
    <div style={{ position: "absolute", left: COL.x, top: 140, width: COL.w, height: 800, opacity: k }}>
      <Kicker color={T.lamp}>Dead: close for rent</Kicker>
      <div style={{ position: "absolute", left: 0, top: 40, width: COL.w, height: 520 }}>
        <Bin3D start={start} count={count} w={COL.w} h={520} />
      </div>
      <div style={{ position: "absolute", left: 0, top: 570, display: "flex", alignItems: "baseline", gap: 40 }}>
        <div>
          <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: T.h2, color: T.fg, lineHeight: 1 }}>{count}</div>
          <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 28, color: T.labelC, letterSpacing: "0.1em" }}>{count === 1 ? "DEAD ACCOUNT" : "DEAD ACCOUNTS"}</div>
        </div>
        <div>
          <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: T.h2, color: T.profit, lineHeight: 1 }}>~{(sol * run).toFixed(4)} SOL</div>
          <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 28, color: T.labelC, letterSpacing: "0.1em" }}>RENT BACK WHEN CLOSED</div>
        </div>
      </div>
    </div>
  );
};
