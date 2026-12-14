import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { OUT, interp, rand, ramp } from "../lib/anim";
import { sceneData, word } from "../timing";
import { Kicker, RoomBg } from "../components/RoomBg";
import { fmt } from "../components/Panel";

/** S02 split: left, a drawn "typical wallet view" (labelled illustration): what you hold. Right, the same four tokens
 *  with toe tags flipping down from each row showing what was PAID (sample.json cost_basis_usd). Then the dead ones:
 *  17 blank tags hang in a row and a counter says they still lock rent. */
type Row = { sym: string; name: string; amount: string; value: string; paid: string };

const ROW_H = 112, TOP = 250, L = { x: 110, w: 760 }, R = { x: 1010, w: 800 };

/** the app's position row: one card sheet per section, hairline dividers, raised-circle mono initials, symbol in Sans
 *  SemiBold, name muted, value mono */
const Token: React.FC<{ r: Row; i: number }> = ({ r, i }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 22, height: ROW_H, padding: "0 28px", boxSizing: "border-box",
    borderTop: i ? `1px solid ${T.border}` : "none" }}>
    <div style={{ width: 60, height: 60, borderRadius: 30, background: T.raised, color: T.labelC, fontFamily: T.mono, fontWeight: 500, fontSize: 26,
      display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{r.sym.slice(0, 2)}</div>
    <div style={{ flex: 1 }}>
      <div style={{ fontFamily: T.sans, fontWeight: 600, fontSize: 34, letterSpacing: "-0.01em", color: T.fg }}>{r.sym}</div>
      <div style={{ fontFamily: T.sans, fontSize: 26, color: T.muted }}>{r.amount}</div>
    </div>
    <div style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 34, color: T.fg }}>{r.value}</div>
  </div>
);
const Sheet: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ position: "absolute", top: TOP, background: T.card, border: `1px solid ${T.border}`, borderTopColor: T.borderTop, borderRadius: 20, overflow: "hidden", ...style }}>{children}</div>
);

export const S02: React.FC<{ dur: number }> = () => {
  const f = useCurrentFrame();
  const d = sceneData<{ rows: Row[]; dead: number }>("S02");
  const paidAt = 10; // PAID tags come in from the start of the scene
  const deadAt = word("n02b", "dead", 0, -0.1);
  const rentAt = word("n02b", "rent.", 0, -0.2);
  const inL = ramp(f, 2, 14), inR = ramp(f, 8, 14);
  const dim = interp(f, [deadAt - 6, deadAt + 10], [1, 0.45]);
  return (
    <AbsoluteFill>
      <RoomBg poolX={68} poolY={40} />
      {/* left: the illustration */}
      <div style={{ position: "absolute", left: L.x, top: 120, width: L.w, opacity: inL * dim, translate: `0 ${(1 - inL) * 12}px` }}>
        <Kicker>What a wallet shows · illustration</Kicker>
        <div style={{ fontFamily: T.sans, fontSize: T.body, color: T.fg, marginTop: 12 }}>Worth now (exit value)</div>
      </div>
      <Sheet style={{ left: L.x, width: L.w, opacity: inL * dim }}>
        {d.rows.map((r, i) => <Token key={r.sym} r={r} i={i} />)}
      </Sheet>
      {/* divider: a steel rail */}
      <div style={{ position: "absolute", left: 938, top: 120, width: 4, height: interp(f, [0, 20], [0, 700], OUT), background: `linear-gradient(${T.steelHi}, ${T.steelLo})`, opacity: 0.5 }} />
      {/* right: the same rows, tagged */}
      <div style={{ position: "absolute", left: R.x, top: 120, width: R.w, opacity: inR, translate: `0 ${(1 - inR) * 12}px` }}>
        <Kicker color={T.lamp}>The same tokens, examined</Kicker>
        <div style={{ fontFamily: T.sans, fontSize: T.body, color: T.fg, marginTop: 12 }}>What you paid (est.)</div>
      </div>
      <Sheet style={{ left: R.x, width: R.w, opacity: inR * dim }}>
        {d.rows.map((r, i) => <Token key={r.sym} r={{ ...r, value: "" }} i={i} />)}
      </Sheet>
      {d.rows.map((r, i) => {
        // tags flip down in the order the rows are read, hinged at the top, a small swing after landing
        const st = paidAt + i * 6;
        const k = ramp(f, st, 12);
        const swing = Math.sin((f - st) / 7) * 7 * Math.exp(-Math.max(0, f - st - 12) / 18) * (k > 0 ? 1 : 0);
        return (
          <div key={r.sym} style={{ position: "absolute", left: R.x + R.w - 340, top: TOP + i * ROW_H + 12, width: 316, height: ROW_H - 24,
            perspective: 800, opacity: (k > 0 ? 1 : 0) * dim }}>
            <div style={{ position: "absolute", inset: 0, transformOrigin: "50% 0", transform: `rotateX(${(1 - k) * 88}deg) rotateZ(${swing}deg)`,
              background: T.manila, borderRadius: 3, boxShadow: "0 14px 22px -10px rgba(0,0,0,.8)",
              display: "flex", flexDirection: "column", justifyContent: "center", paddingLeft: 58, boxSizing: "border-box" }}>
              <div style={{ position: "absolute", left: 20, top: "50%", marginTop: -10, width: 20, height: 20, borderRadius: 10, background: T.room, boxShadow: `0 0 0 4px ${T.loss}` }} />
              <span style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 26, color: "rgba(27,24,19,.72)", letterSpacing: "0.1em", lineHeight: 1 }}>PAID · EST.</span>
              <span style={{ fontFamily: T.mono, fontWeight: 600, fontSize: 40, color: T.tagInk, lineHeight: 1.1 }}>{r.paid}</span>
            </div>
          </div>
        );
      })}
      {/* the dead ones: blank tags + the rent they still hold */}
      <div style={{ position: "absolute", left: L.x, top: 770, width: 1700, height: 150 }}>
        {Array.from({ length: d.dead }).map((_, i) => {
          const st = deadAt + i * 2;
          const k = ramp(f, st, 10);
          const sw = Math.sin((f - st) / 8 + i) * 5 * Math.exp(-Math.max(0, f - st) / 30);
          return (
            <div key={i} style={{ position: "absolute", left: i * 64, top: 0, width: 3, height: 34 + (rand(i) * 10), background: "rgba(242,240,234,.5)", opacity: k }}>
              <div style={{ position: "absolute", left: -22, top: 30 + rand(i) * 10, width: 46, height: 82, background: T.manila, opacity: 0.88,
                transformOrigin: "50% 0", transform: `translateY(${(1 - k) * -40}px) rotate(${sw}deg)`,
                clipPath: "polygon(0 14px, 50% 0, 100% 14px, 100% 100%, 0 100%)", boxShadow: "inset 0 0 0 3px #c9b88e" }} />
            </div>
          );
        })}
        <div style={{ position: "absolute", left: d.dead * 64 + 40, top: 22, opacity: ramp(f, deadAt + 20, 10) }}>
          <div style={{ fontFamily: T.mono, fontWeight: 600, fontSize: 60, color: T.fg }}>
            {fmt(Math.round(d.dead * ramp(f, deadAt, d.dead * 2 + 10)))} <span style={{ fontFamily: T.mono, fontWeight: 500, fontSize: 32, letterSpacing: "0.1em", color: T.labelC }}>DEAD ACCOUNTS</span>
          </div>
          <div style={{ fontFamily: T.sans, fontSize: 32, color: T.lamp, opacity: ramp(f, rentAt, 10) }}>still locking rent</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
