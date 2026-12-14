import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { OUT, ramp } from "../lib/anim";
import { at, sceneData, word } from "../timing";
import { Kicker, RoomBg } from "../components/RoomBg";
import { Chip } from "../components/Panel";

/** S02 (labelled graphic): the four biggest of the snapshot's six losing bags, each with what it cost, what it's worth,
 *  what selling it would cost (pool exit impact) and the verdict. Figures computed from app/fixtures/sample.json into
 *  film.json S02.rows. Rows stamp on as their names are spoken. STUCK = the app's thin-exit rows. */
type Recon = { net: string; losers: string; winners: string; nW: number };
type Row = { sym: string; name: string; paid: string; value: string; exit: string; verdict: "KEEP" | "STUCK" | "SELL"; at: string; note: string };

const X = 150, W = 1620, TOP = 350, RH = 118;
const COLS = [{ k: "token", x: 0, w: 430 }, { k: "PAID (EST.)", x: 430, w: 260 }, { k: "WORTH NOW", x: 690, w: 250 }, { k: "EXIT COST", x: 940, w: 300 }, { k: "VERDICT", x: 1240, w: 380 }];
const ring = (v: string) => (v === "SELL" ? T.sell : v === "STUCK" ? T.loss : T.fg);

export const S02: React.FC<{ dur: number }> = () => {
  const f = useCurrentFrame();
  const d = sceneData<{ rows: Row[]; losers: { count: number; total: string }; recon: Recon }>("S02");
  const head = ramp(f, word("n02a", "Six", 0, -0.2), 10);
  const eat = word("n02b", "eat", 0, -0.1);
  return (
    <AbsoluteFill>
      <RoomBg poolX={50} poolY={40} />
      <div style={{ position: "absolute", left: X, top: 70, opacity: ramp(f, 2, 12) }}>
        <Kicker>Graphic · snapshot figures · 12 Dec 2026</Kicker>
      </div>
      <div style={{ position: "absolute", left: X, top: 120, opacity: head, translate: `0 ${(1 - head) * 14}px`, display: "flex", alignItems: "baseline", gap: 28 }}>
        <span style={{ fontFamily: T.sans, fontWeight: 600, fontSize: 84, color: T.fg, letterSpacing: "-0.02em" }}>{d.losers.count} losing bags:</span>
        <span style={{ fontFamily: T.mono, fontWeight: 600, fontSize: 84, color: T.loss }}>{d.losers.total}</span>
      </div>
      {/* v3: ties the hero's net total to this losers total (sums recomputed from app/fixtures/sample.json) */}
      <div style={{ position: "absolute", left: X, top: 228, fontFamily: T.mono, fontWeight: 500, fontSize: 30, color: T.labelC, opacity: head }}>
        net {d.recon.net} = {d.losers.count} losers {d.losers.total} + {d.recon.nW} winners {d.recon.winners}
      </div>
      <div style={{ position: "absolute", left: X, top: TOP - 52, width: W, display: "flex", opacity: ramp(f, 8, 12) }}>
        {COLS.map((c) => (
          <div key={c.k} style={{ position: "absolute", left: c.x + (c.k === "token" ? 28 : 0), fontFamily: T.mono, fontWeight: 500, fontSize: 28, letterSpacing: "0.1em", color: T.labelC, textTransform: "uppercase" }}>
            {c.k === "token" ? "4 largest of 6" : c.k}
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", left: X, top: TOP, width: W, height: RH * d.rows.length, background: T.card, border: `1px solid ${T.border}`,
        borderTopColor: T.borderTop, borderRadius: 20, opacity: ramp(f, 6, 12) }} />
      {d.rows.map((r, i) => {
        const st = at(r.at);
        const k = ramp(f, st, 10, OUT);
        const hot = r.verdict === "STUCK" ? ramp(f, eat, 10) * (0.75 + 0.25 * Math.sin((f - eat) / 5)) : 0;
        return (
          <div key={r.sym} style={{ position: "absolute", left: X, top: TOP + i * RH, width: W, height: RH, borderTop: i ? `1px solid ${T.border}` : "none",
            opacity: 0.25 + 0.75 * k }}>
            <div style={{ position: "absolute", left: 28, top: 22, display: "flex", alignItems: "center", gap: 22 }}>
              <div style={{ width: 64, height: 64, borderRadius: 32, background: T.raised, color: T.labelC, fontFamily: T.mono, fontWeight: 500, fontSize: 28,
                display: "flex", alignItems: "center", justifyContent: "center" }}>{r.sym.slice(0, 2)}</div>
              <div>
                <div style={{ fontFamily: T.sans, fontWeight: 600, fontSize: 38, color: T.fg, lineHeight: 1.05 }}>{r.sym}</div>
                <div style={{ fontFamily: T.sans, fontSize: 28, color: T.muted }}>{r.name}</div>
              </div>
            </div>
            <div style={{ position: "absolute", left: COLS[1].x, top: 34, fontFamily: T.mono, fontWeight: 500, fontSize: 40, color: T.fg }}>{r.paid}</div>
            <div style={{ position: "absolute", left: COLS[2].x, top: 34, fontFamily: T.mono, fontWeight: 500, fontSize: 40, color: T.fg }}>{r.value}</div>
            <div style={{ position: "absolute", left: COLS[3].x, top: 26, opacity: k }}>
              <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: 44, color: r.verdict === "STUCK" ? T.loss : T.fg, scale: `${1 + 0.08 * hot}`, transformOrigin: "0 50%" }}>{r.exit}</div>
              <div style={{ fontFamily: T.sans, fontSize: 28, color: T.muted }}>{r.note}</div>
            </div>
            <div style={{ position: "absolute", left: COLS[4].x, top: 30, opacity: k, scale: `${1.25 - 0.25 * k}`, transformOrigin: "0 50%" }}>
              <Chip text={r.verdict} ring={ring(r.verdict)} size={36} />
            </div>
          </div>
        );
      })}
      <div style={{ position: "absolute", left: X, top: TOP + RH * d.rows.length + 26, fontFamily: T.sans, fontSize: 28, color: T.muted, opacity: ramp(f, eat, 12) }}>
        Exit cost = CoinGecko pool estimate of the price impact of selling the whole bag. STUCK = the app's thin-exit rows.
      </div>
    </AbsoluteFill>
  );
};
