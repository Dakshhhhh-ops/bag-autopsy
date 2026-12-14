import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { OUT, ramp } from "../lib/anim";
import { at, sceneData } from "../timing";
import { Kicker, RoomBg } from "../components/RoomBg";
import { Crop, Phone, ScreenBox, hasSpeedUp, speedAt, type Box } from "../components/Phone";
import { COL, Chip, Provenance, belowProv, fmt, provRows } from "../components/Panel";
import { Bin3D } from "../components/Bin3D";

/** S03 / S04: the real app at native portrait size centre-left; right column: provenance strip, a callout that zooms the
 *  screen region being spoken about (the same region is framed on the phone), numbers counting up, CoinGecko endpoint
 *  pills lighting while they are named, and (S03) 17 tags dropping into a steel bin while the SOL counter runs. */
type Count = { to: number; decimals?: number; prefix?: string; suffix?: string; tone?: "loss" | "profit" | "fg" | "sell" };
type Callout = { at: string; until?: string; note?: string; sub?: string; still?: string; box: Box; title: string; count?: Count; chip?: Ch; chips?: Ch[] };
type Ch = { text: string; tone: "sell" | "loss" | "profit" | "fg" | "review" };
type Pill = { label: string; on: string; off: string };
type Data = { provenance: string[]; callouts?: Callout[]; pills?: Pill[]; bin?: { at: string; count: number; sol: number } };

const tone = (t?: string) => (t === "loss" ? T.loss : t === "profit" ? T.profit : t === "sell" ? T.sell : t === "review" ? T.review : T.fg);
const CROP_MAXH = 430;

export const Product: React.FC<{ id: string; dur: number }> = ({ id, dur }) => {
  const f = useCurrentFrame();
  const d = sceneData<Data>(id);
  const binAt = d.bin ? at(d.bin.at) : Infinity;
  const calls = (d.callouts ?? []).map((c) => ({ ...c, f: at(c.at), u: c.until ? at(c.until) : Infinity }));
  const idx = calls.reduce((a, c, i) => (f >= c.f ? i : a), -1);
  const binIn = d.bin ? ramp(f, binAt - 4, 12) : 0;
  const breathe = 1 + 0.012 * Math.sin((f / dur) * Math.PI);
  return (
    <AbsoluteFill>
      <RoomBg poolX={20} poolY={50} />
      <AbsoluteFill style={{ scale: `${breathe}`, transformOrigin: "22% 50%" }}>
        <Phone id={id}>
          {calls.map((c, i) => {
            const next = calls[i + 1]?.f ?? binAt;
            const o = Math.min(ramp(f, c.f, 8), 1 - ramp(f, Math.min(next, c.u, binAt, dur) - 4, 6));
            return o > 0 && !c.still ? <ScreenBox key={i} box={c.box} o={o} /> : null;
          })}
        </Phone>
      </AbsoluteFill>
      <Provenance items={d.provenance} speed={speedAt(id, f)} f={f} />
      {calls.map((c, i) => {
        const next = calls[i + 1]?.f ?? binAt;
        const end = Math.min(next, c.u, binAt, dur);
        if (f < c.f || f >= end + 6) return null;
        const k = ramp(f, c.f, 10);
        const out = ramp(f, end - 2, 6);
        const cv = c.count ? c.count.to * ramp(f, c.f + 6, 24) : 0;
        return (
          <div key={i} style={{ position: "absolute", left: COL.x, top: belowProv(provRows(d.provenance) + (hasSpeedUp(id) ? 1 : 0)), width: COL.w, opacity: k * (1 - out),
            translate: `0 ${(1 - k) * 12}px`, scale: `${0.96 + 0.04 * OUT(k)}`, transformOrigin: "0 50%" }}>
            <Kicker color={T.lamp} style={{ marginBottom: c.sub ? 6 : 18, whiteSpace: "nowrap" }}>{c.title}</Kicker>
            {c.sub && <div style={{ fontFamily: T.sans, fontSize: 34, color: T.fg, marginBottom: 18 }}>{c.sub}</div>}
            <Crop id={id} box={c.box} w={COL.w} maxH={CROP_MAXH} still={c.still} />
            {c.note && <div style={{ fontFamily: T.mono, fontSize: 30, color: T.labelC, marginTop: 20, wordBreak: "break-all" }}>{c.note}</div>}
            <div style={{ display: "flex", alignItems: "center", gap: 24, marginTop: 26 }}>
              {c.count && (
                <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: T.h2, color: tone(c.count.tone), lineHeight: 1 }}>
                  {c.count.prefix ?? ""}{fmt(cv, c.count.decimals ?? 0)}{c.count.suffix ?? ""}
                </div>
              )}
              {(c.chips ?? (c.chip ? [c.chip] : [])).map((ch, j) => (
                <Chip key={j} text={ch.text} ring={tone(ch.tone)} size={40} style={{ scale: `${0.8 + 0.2 * ramp(f, c.f + 8 + j * 6, 8)}`, opacity: ramp(f, c.f + 6 + j * 6, 6) }} />
              ))}
            </div>
          </div>
        );
      })}
      {d.pills && <Pills pills={d.pills} f={f} hide={binIn} />}
      {d.bin && f >= binAt - 6 && <BinBlock f={f} start={binAt} count={d.bin.count} sol={d.bin.sol} k={binIn} />}
    </AbsoluteFill>
  );
};

const Pills: React.FC<{ pills: Pill[]; f: number; hide: number }> = ({ pills, f, hide }) => {
  const ps = pills.map((p) => ({ ...p, a: at(p.on), b: at(p.off) }));
  const show = ramp(f, ps[0].a - 14, 10) * (1 - hide);
  if (show <= 0) return null;
  return (
    <div style={{ position: "absolute", left: COL.x, top: 790, width: COL.w, opacity: show }}>
      <Kicker style={{ marginBottom: 14 }}>CoinGecko API · onchain endpoints</Kicker>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        {ps.map((p) => {
          const lit = Math.min(ramp(f, p.a, 6), 1 - ramp(f, p.b, 10));
          const used = f >= p.b;
          return (
            <div key={p.label} style={{ display: "inline-flex", alignItems: "center", gap: 14, fontFamily: T.mono, fontWeight: 500, fontSize: 28, letterSpacing: "0.04em",
              padding: "8px 20px 8px 14px", borderRadius: 3, lineHeight: 1.25,
              color: lit > 0.5 ? T.tagInk : used ? T.fg : T.muted, background: lit > 0.5 ? T.manila : used ? T.card : "transparent",
              border: `1px solid ${lit > 0.5 ? T.manila : used ? T.borderStrong : T.border}`,
              boxShadow: lit > 0 ? `0 0 ${30 * lit}px rgba(255,236,196,${0.35 * lit})` : "none", scale: `${1 + 0.04 * lit}` }}>
              <span style={{ width: 12, height: 12, borderRadius: "50%", background: lit > 0.5 ? T.room : "transparent", flex: "none",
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
      <div style={{ position: "absolute", left: 0, top: 40, width: COL.w, height: 560 }}>
        <Bin3D start={start} count={count} w={COL.w} h={560} />
      </div>
      <div style={{ position: "absolute", left: 0, top: 610, display: "flex", alignItems: "baseline", gap: 40 }}>
        <div>
          <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: T.h2, color: T.fg, lineHeight: 1 }}>{count}</div>
          <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 26, color: T.labelC, letterSpacing: "0.1em" }}>{count === 1 ? "DEAD ACCOUNT" : "DEAD ACCOUNTS"}</div>
        </div>
        <div>
          <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: T.h2, color: T.profit, lineHeight: 1 }}>~{(sol * run).toFixed(4)} SOL</div>
          <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 26, color: T.labelC, letterSpacing: "0.1em" }}>RENT BACK WHEN CLOSED</div>
        </div>
      </div>
    </div>
  );
};
