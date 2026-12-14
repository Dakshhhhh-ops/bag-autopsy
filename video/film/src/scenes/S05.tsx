import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { T, brushed } from "../theme";
import { OUT, interp, ramp } from "../lib/anim";
import { word } from "../timing";
import { Kicker, RoomBg } from "../components/RoomBg";
import { fmt } from "../components/Panel";
import refusal from "../refusal.json";
import pass from "../pass.json";

/** S05 the refusal: the logged live mainnet quote (video/proof/refusal.json) that the app's guard refused, shown as its
 *  record with the impact on a gauge against the 5% limit and the app's own red error line; the W quote that passes for
 *  contrast (pass.json). Then three steel rules are stamped, each on the words that say it. */
const LIMIT = 5, MAX = 12;
const when = (iso: string) => {
  const d = new Date(iso);
  const mon = d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return `${d.getUTCDate()} ${mon} ${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
};

const Stamp: React.FC<{ f: number; at: number; text: string; sub: string; y: number }> = ({ f, at, text, sub, y }) => {
  const k = ramp(f, at, 6, OUT);
  if (f < at) return null;
  const shake = f < at + 10 ? Math.sin((f - at) * 2.6) * (1 - (f - at) / 10) * 4 : 0;
  return (
    <div style={{ position: "absolute", left: 1090, top: y, width: 730, minHeight: 196, background: brushed(90), borderRadius: 10,
      boxShadow: `0 ${30 - 20 * k}px ${50 - 20 * k}px -18px rgba(0,0,0,.9), inset 0 2px 0 rgba(255,255,255,.18), inset 0 -3px 0 rgba(0,0,0,.4)`,
      scale: `${1.3 - 0.3 * k}`, opacity: k, translate: `${shake}px 0`, padding: "28px 36px", boxSizing: "border-box" }}>
      {[[16, 16], [700, 16], [16, 166], [700, 166]].map(([x, yy], i) => (
        <div key={i} style={{ position: "absolute", left: x, top: yy, width: 14, height: 14, borderRadius: 7, background: "radial-gradient(circle at 35% 35%, #c9d0d6, #4a535c)" }} />
      ))}
      <div style={{ fontFamily: T.sans, fontWeight: 600, fontSize: 44, lineHeight: 1.15, color: "#ECEEF0", letterSpacing: "-0.01em", textShadow: "0 -1px 0 rgba(0,0,0,.6), 0 1px 0 rgba(255,255,255,.25)" }}>{text}</div>
      <div style={{ fontFamily: T.mono, fontSize: 26, color: "#c3cad0", marginTop: 10 }}>{sub}</div>
    </div>
  );
};

export const S05: React.FC<{ dur: number }> = () => {
  const f = useCurrentFrame();
  const r = refusal, p = pass;
  const inAt = 18; // after the lamp pass has swept the empty room (nothing half-lit leaks through the cone)
  const needleAt = word("n05b", "lose", 0, -0.1);
  const refusedAt = word("n05b", "Refused,", 0, -0.1);
  const passAt = word("n05b", "signed.", 0, 0.2);
  const s2 = word("n05c", "Missing", 0, -0.1), s3 = word("n05c", "SKR", 0, -0.1);
  const card = ramp(f, inAt, 12);
  const imp = r.impact_percent * ramp(f, needleAt, 22);
  const gx = (v: number) => (Math.min(MAX, v) / MAX) * 780;
  const pair = `${r.token.symbol} → ${r.output_symbol}`;
  return (
    <AbsoluteFill>
      <RoomBg poolX={30} poolY={45} />
      {/* a log record (not an app screen): mono key/value lines on the card surface, hairlines, the file it came from */}
      <div style={{ position: "absolute", left: 110, top: 96, width: 900, opacity: card, translate: `0 ${(1 - card) * 12}px` }}>
        <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 26, color: T.fg, background: T.raised, borderLeft: `3px solid ${T.sell}`,
          borderRadius: 8, padding: "8px 16px", lineHeight: 1.4, whiteSpace: "nowrap", letterSpacing: "-0.02em", width: "max-content" }}>
          {/* one line: the test size sits in the amount row, assertPriceImpact on the stamp */}
          Live mainnet Jupiter quote · run off-device · nothing signed
        </div>
        <div style={{ marginTop: 18, background: T.card, border: `1px solid ${T.border}`, borderTopColor: T.borderTop, borderRadius: 20, padding: "26px 34px 24px",
          fontFamily: T.mono, fontSize: 28, color: T.fg }}>
          <Kicker>Sell guard log · {when(r.captured_at_utc)}</Kicker>
          {[
            ["pair", pair],
            ["amount", `${fmt(r.input_amount.ui)} ${r.token.symbol}`],
            ["route", r.quote_route_labels.join(" > ")],
          ].map(([k, v]) => (
            <div key={k} style={{ display: "flex", gap: 20, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <span style={{ width: 130, color: T.muted }}>{k}</span><span>{v}</span>
            </div>
          ))}
          {/* gauge: price impact vs the 5% limit */}
          <div style={{ position: "relative", marginTop: 18, height: 140 }}>
            <div style={{ position: "absolute", left: 0, top: 50, width: 780, height: 16, borderRadius: 3, background: T.raised }} />
            <div style={{ position: "absolute", left: 0, top: 50, width: gx(imp), height: 16, borderRadius: 3, background: imp > LIMIT ? T.loss : T.profit }} />
            <div style={{ position: "absolute", left: gx(LIMIT) - 2, top: 34, width: 4, height: 48, background: T.lamp }} />
            <div style={{ position: "absolute", left: gx(LIMIT) - 80, top: 0, width: 160, textAlign: "center", fontSize: 26, color: T.lamp }}>5% limit</div>
            <div style={{ position: "absolute", left: Math.max(0, gx(imp) - 90), top: 82, fontWeight: 600, fontSize: 46, color: imp > LIMIT ? T.loss : T.fg,
              opacity: ramp(f, needleAt, 6) }}>{imp.toFixed(1)}%</div>
          </div>
          <div style={{ display: "flex", gap: 20, padding: "8px 0", borderTop: `1px solid ${T.border}`, opacity: ramp(f, refusedAt, 8) }}>
            <span style={{ width: 130, color: T.muted, flex: "none" }}>result</span>
            <span style={{ color: T.loss, lineHeight: 1.3, translate: `0 ${(1 - ramp(f, refusedAt, 10)) * 8}px` }}>
              <span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 7, background: T.loss, marginRight: 12 }} />{r.result} · "{r.error_message}"
            </span>
          </div>
          <div style={{ fontSize: 26, color: T.muted, marginTop: 10 }}>logged: video/proof/refusal.json</div>
        </div>
        <div style={{ marginTop: 18, display: "inline-flex", gap: 12, alignItems: "center", fontFamily: T.mono, fontSize: 28, color: T.fg,
          background: T.raised, borderLeft: `3px solid ${T.profit}`, borderRadius: 8, padding: "8px 18px", opacity: ramp(f, passAt, 10), translate: `0 ${(1 - ramp(f, passAt, 10)) * 12}px` }}>
          <span style={{ width: 12, height: 12, borderRadius: 6, background: T.profit }} />
          {p.token.symbol} → {p.output_symbol}, live {new Date(p.captured_at_utc).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}: {p.impact_percent.toFixed(2)}% · passes
        </div>
      </div>
      <Stamp f={f} at={needleAt} y={130} text=">5% price impact: refused" sub="assertPriceImpact · app/lib/jupiter.ts" />
      <Stamp f={f} at={s2} y={370} text="Missing data: never BURN" sub="backend/app/verdict.py · app/lib/burn.ts" />
      <Stamp f={f} at={s3} y={610} text="SKR & Seeker Genesis Token: never burned or sold" sub="majors.ts · dropGenesisTokens (chain.ts)" />
      <div style={{ position: "absolute", left: 1090, top: 838, width: 730, fontFamily: T.mono, fontSize: 26, color: T.muted, lineHeight: 1.35,
        opacity: interp(f, [s3 + 10, s3 + 22], [0, 1]) }}>
        Tests: app/__tests__/safety.test.ts<br />app/__tests__/swap-safety.test.ts
      </div>
    </AbsoluteFill>
  );
};
