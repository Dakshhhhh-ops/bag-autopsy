// S06 "Under the hood": a steel morgue cabinet; five drawers slide out on their words, each with a steel label plate.
// Camera dollies along the row, then pulls back to show all five. Everything is a function of the frame.
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { T } from "../../theme";
import { INOUT, OUT, lerp, ramp } from "../../lib/anim";
import { Cam, Env, Spot, SyncCam, cuesOr, useProjector, useSteel } from "./world";

type Props = { durationInFrames: number; cueFrames?: number[] };

const DRAWERS = [
  { title: "Phone", short: "Phone", sub: "Mobile Wallet Adapter signs" },
  { title: "Backend", short: "Backend", sub: "the CoinGecko key stays here" },
  { title: "CoinGecko onchain API", short: "CoinGecko", sub: "5 endpoints",
    list: ["wallet PnL", "transfers", "price history · OHLCV", "pool depth · tokens/multi", "token info"] },
  { title: "Jupiter", short: "Jupiter", sub: "routes the sale" },
  { title: "Solana", short: "Solana", sub: "settles it" },
];

const SP = 2.4, RH = 1.6, DW = 2.15, DH = 1.4, SL = 1.9; // column pitch, row pitch, door size, slide length
const COLS = [-2, -1, 0, 1, 2, 3, 4, 5, 6];
const FOV = 34;

const camAt = (f: number, dur: number, cues: number[], pullAt: number): Cam => {
  // column the camera tracks: eases to each drawer as it opens
  let ci = -0.7 + 0.7 * ramp(f, 0, Math.max(1, cues[0]), INOUT);
  for (let i = 1; i < cues.length; i++) ci += ramp(f, cues[i] - 4, 20, INOUT);
  ci += 0.15 * ramp(f, 0, dur, INOUT); // slow drift underneath
  const lx = ci * SP;
  const pb = ramp(f, pullAt, 38, INOUT);
  const settle = ramp(f, pullAt + 38, Math.max(1, dur - pullAt - 38), INOUT);
  const near = { pos: new THREE.Vector3(lx - 2.0, 3.6, 7.9), look: new THREE.Vector3(lx + 0.4, 0.35, 0.7) };
  const far = { pos: new THREE.Vector3(2 * SP - 1.4 + 0.5 * settle, 2.3 - 0.2 * settle, 13 - 0.9 * settle), look: new THREE.Vector3(2 * SP + 0.4, -0.7, 0.4) };
  return { pos: near.pos.lerp(far.pos, pb), look: near.look.lerp(far.look, pb) };
};

const Cabinet: React.FC<Props> = ({ durationInFrames: dur, cueFrames }) => {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const cues = cuesOr(cueFrames, 5, Math.round(fps * 0.5), Math.round(dur * 0.58));
  const last = cues[4];
  const pullAt = Math.min(dur - Math.round(fps * 2.5), last + Math.round(fps * 2.5));
  const c = camAt(f, dur, cues, pullAt);
  const proj = useProjector(c, FOV, W, H);
  const slide = cues.map((q) => ramp(f, q + 7, 16)); // tray follows the door
  const active = cues.reduce((a, q, i) => (f >= q ? i : a), -1);
  const compact = ramp(f, pullAt - 8, 10);
  const pb = ramp(f, pullAt, 38, INOUT);

  return (
    <AbsoluteFill style={{ background: T.room }}>
      <ThreeCanvas width={W} height={H} camera={{ fov: FOV, position: [c.pos.x, c.pos.y, c.pos.z], near: 0.1, far: 100 }}>
        <SyncCam c={c} />
        <World f={f} slide={slide} active={active} lookX={c.look.x} cues={cues} />
      </ThreeCanvas>
      {/* cold vignette */}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 75% 70% at 55% 45%, transparent 40%, rgba(7,9,12,.85) 100%)" }} />
      {DRAWERS.map((d, i) => {
        if (f < cues[i] + 3) return null;
        const [ax, ay] = proj(i * SP, DH / 2 + 0.06, 0.12);
        const inn = ramp(f, cues[i] + 3, 9);
        const isActive = i === active;
        const showSub = isActive ? 1 - compact : i === 2 && active === 3 ? 1 - ramp(f, cues[3] + 12, 8) : 0; // the endpoint list stays readable past the next word
        const subIn = ramp(f, cues[i] + 6, 9) * showSub;
        return (
          <div key={d.title} style={{ position: "absolute", left: ax, top: ay + (1 - inn) * 12, opacity: inn * (isActive || compact > 0 ? 1 : 0.62) * Math.min(1, Math.max(0, (ax - (d.list ? 300 : 150)) / 120)), // v4: fade a plate (half its width in) before the frame edge cuts it
            transform: `translate(-50%, -100%) scale(${lerp(1, 0.8, pb)})`, transformOrigin: "50% 100%" }}>
            <Plate n={i + 1} title={compact > 0.5 ? d.short : d.title} sub={d.sub} subIn={subIn} list={d.list} f={f} at={cues[i] + 10} lit={isActive ? 1 : 0} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
export default Cabinet;

const Plate: React.FC<{ n: number; title: string; sub: string; subIn: number; list?: string[]; f: number; at: number; lit: number }> = (p) => (
  <div style={{ position: "relative", padding: "16px 30px 18px", minWidth: 230, maxWidth: 560, boxSizing: "border-box", color: "#0f1216",
    background: `repeating-linear-gradient(90deg, rgba(255,255,255,.05) 0 1px, rgba(0,0,0,.05) 1px 3px), linear-gradient(180deg, #DDE3E8 0%, ${T.steel} 60%, #838D97 100%)`,
    borderRadius: 4, boxShadow: `0 0 0 2px #59626b, 0 10px 30px rgba(0,0,0,.55), 0 0 ${24 * p.lit}px rgba(255,244,220,${0.35 * p.lit})` }}>
    {[[8, 8], [8, "auto"], ["auto", 8], ["auto", "auto"]].map(([t, l], k) => (
      <div key={k} style={{ position: "absolute", width: 10, height: 10, borderRadius: "50%", top: t === "auto" ? undefined : t, bottom: t === "auto" ? 8 : undefined,
        left: l === "auto" ? undefined : l, right: l === "auto" ? 8 : undefined, background: "radial-gradient(circle at 35% 35%, #f4f6f8, #5a636c)" }} />
    ))}
    <div style={{ display: "flex", alignItems: "baseline", gap: 14, whiteSpace: "nowrap" }}>
      <span style={{ fontFamily: T.mono, fontSize: 34, fontWeight: 600, opacity: 0.6 }}>{String(p.n).padStart(2, "0")}</span>
      <span style={{ fontFamily: T.sans, fontSize: 42, fontWeight: 600, letterSpacing: "-0.01em" }}>{p.title}</span>
    </div>
    {p.subIn > 0.01 && (
      <div style={{ opacity: p.subIn, marginTop: 4, marginLeft: 50 }}>
        <div style={{ fontFamily: T.sans, fontSize: 32, fontWeight: 500, color: "#1d232a" }}>{p.sub}</div>
        {p.list && (
          <div style={{ marginTop: 10, borderTop: "2px solid rgba(15,18,22,.3)", paddingTop: 8 }}>
            {p.list.map((e, k) => {
              const o = ramp(p.f, p.at + k * 3, 6);
              return (
                <div key={e} style={{ fontFamily: T.mono, fontSize: 28, lineHeight: 1.32, opacity: o, transform: `translateY(${(1 - o) * 10}px)` }}>
                  <span style={{ opacity: 0.55 }}>{k + 1} </span>{e}
                </div>
              );
            })}
          </div>
        )}
      </div>
    )}
  </div>
);

const World: React.FC<{ f: number; slide: number[]; active: number; lookX: number; cues: number[] }> = ({ f, slide, active, lookX, cues }) => {
  const steel = useSteel(T.steel, 0.34);
  const body = useSteel("#5d666f", 0.5);
  const dark = useSteel("#2b3138", 0.6, 0.6);
  return (
    <>
      <Env intensity={0.15} />
      <fog attach="fog" args={[T.room, 9, 24]} />
      <hemisphereLight args={[T.cold, "#050608", 0.5]} />
      <directionalLight position={[8, 3, 5]} intensity={0.35} color="#8fa6bf" />
      <Spot pos={[lookX - 0.6, 4.8, 4]} at={[lookX + 0.3, -0.3, 1.2]} intensity={110} angle={0.5} />
      {/* cabinet body */}
      <mesh position={[2 * SP, 0, -1.35]} material={body}>
        <boxGeometry args={[COLS.length * SP + 0.3, 3 * RH + 0.35, 2.6]} />
      </mesh>
      {/* floor */}
      <mesh position={[2 * SP, -2.6, 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40, 14]} />
        <meshStandardMaterial color="#0b0e12" roughness={0.7} metalness={0.3} />
      </mesh>
      {COLS.flatMap((col) => [-1, 0, 1].map((row) => {
        const i = row === 0 && col >= 0 && col <= 4 ? col : -1;
        const s = i >= 0 ? slide[i] : 0;
        const glow = i >= 0 ? s * (i === active ? 1 : 0.55) * (0.9 + 0.1 * Math.sin(f / 11 + i)) : 0;
        return (
          <group key={`${col}:${row}`} position={[col * SP, row * RH, 0]}>
            {/* recess behind the door, glows when open */}
            {i >= 0 && (
              <mesh position={[0, 0, 0.005]}>
                <planeGeometry args={[DW - 0.08, DH - 0.08]} />
                <meshBasicMaterial color={new THREE.Color("#050608").lerp(new THREE.Color(T.lamp), 0.035 * glow)} />
              </mesh>
            )}
            <group position={[DW / 2, 0, 0]} rotation={[0, i >= 0 ? 1.75 * ramp(f, cues[i], 12, INOUT) : 0, 0]}>
             <group position={[-DW / 2, 0, 0]}>
              <RoundedBox args={[DW, DH, 0.1]} radius={0.03} smoothness={3} position={[0, 0, 0.05]} material={steel} />
              {/* plate frame + handle */}
              <mesh position={[0, DH / 2 - 0.28, 0.105]} material={dark}><boxGeometry args={[0.9, 0.26, 0.01]} /></mesh>
              <mesh position={[0, -0.33, 0.2]} rotation={[0, 0, Math.PI / 2]} material={steel}><cylinderGeometry args={[0.035, 0.035, 0.9, 16]} /></mesh>
              {[-0.42, 0.42].map((hx) => (
                <mesh key={hx} position={[hx, -0.33, 0.15]} rotation={[Math.PI / 2, 0, 0]} material={steel}><cylinderGeometry args={[0.03, 0.03, 0.1, 12]} /></mesh>
              ))}
             </group>
            </group>
            <group position={[0, 0, s * SL]}>
              {i >= 0 && s > 0 && (
                <group position={[0, -0.42, -SL / 2]}>
                  <mesh material={steel}><boxGeometry args={[DW - 0.3, 0.06, SL]} /></mesh>
                  <mesh position={[0, 0.12, SL / 2]} material={steel}><boxGeometry args={[DW - 0.3, 0.24, 0.04]} /></mesh>
                  {[-1, 1].map((k) => (
                    <mesh key={k} position={[k * (DW - 0.32) / 2, 0.12, 0]} material={steel}><boxGeometry args={[0.04, 0.22, SL]} /></mesh>
                  ))}
                  <Contents i={i} f={f} at={cues[i]} />
                  <pointLight position={[0, 0.7, 0.2]} intensity={4 * glow} distance={3.5} color={T.lamp} decay={2} />
                </group>
              )}
            </group>
          </group>
        );
      }))}
    </>
  );
};

/** What lies in each drawer: phone, server, five endpoint cards, a route, a settled stack. */
const Contents: React.FC<{ i: number; f: number; at: number }> = ({ i, f, at }) => {
  const t = f - at;
  const steel = useSteel(T.steel, 0.3);
  const manila = useMemo(() => new THREE.MeshStandardMaterial({ color: T.manila, roughness: 0.85 }), []);
  if (i === 0) return (
    <group position={[0, 0.07, 0.15]} rotation={[0, 0.25, 0]}>
      <RoundedBox args={[0.5, 0.05, 0.98]} radius={0.04} smoothness={3}><meshStandardMaterial color="#111418" metalness={0.5} roughness={0.3} /></RoundedBox>
      <mesh position={[0, 0.027, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.42, 0.88]} />
        <meshBasicMaterial color={new THREE.Color(T.purple).multiplyScalar(0.35 + 0.15 * Math.sin(t / 9))} />
      </mesh>
    </group>
  );
  if (i === 1) return (
    <group position={[0, 0.2, 0.1]}>
      <mesh material={steel}><boxGeometry args={[1.0, 0.32, 0.7]} /></mesh>
      {[-0.08, 0, 0.08].map((y) => <mesh key={y} position={[0, y, 0.352]}><boxGeometry args={[0.8, 0.025, 0.005]} /><meshBasicMaterial color="#14181d" /></mesh>)}
      <mesh position={[0.42, 0.1, 0.355]}><circleGeometry args={[0.025, 16]} /><meshBasicMaterial color={(Math.floor(t / 12) % 2 === 0) ? T.sell : "#5a4a20"} /></mesh>
    </group>
  );
  if (i === 2) return (
    <group position={[0, 0.05, 0.2]}>
      {[0, 1, 2, 3, 4].map((k) => {
        const u = ramp(f, at + 14 + k * 5, 10, OUT);
        return (
          <mesh key={k} material={manila} position={[(k - 2) * 0.33, 0.2 * u, 0]} rotation={[-0.25, (k - 2) * 0.06, 0]} scale={[1, Math.max(0.01, u), 1]}>
            <boxGeometry args={[0.26, 0.38, 0.012]} />
          </mesh>
        );
      })}
    </group>
  );
  if (i === 3) {
    const k = ((t % 40) + 40) % 40 / 40;
    const a = Math.PI * OUT(k);
    return (
      <group position={[0, 0.06, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh material={steel}><torusGeometry args={[0.45, 0.025, 10, 48, Math.PI]} /></mesh>
        <mesh position={[0.45 * Math.cos(a), 0.45 * Math.sin(a), 0.03]}><sphereGeometry args={[0.06, 16, 16]} /><meshBasicMaterial color={T.sell} /></mesh>
      </group>
    );
  }
  return (
    <group position={[0, 0.04, 0.2]}>
      {[0, 1, 2].map((k) => {
        const drop = k === 2 ? 1 - ramp(f, at + 16, 12, OUT) : 0;
        return <mesh key={k} material={steel} position={[(k - 1) * 0.06, 0.05 + k * 0.09 + drop * 0.5, 0]}><boxGeometry args={[0.9, 0.07, 0.6]} /></mesh>;
      })}
    </group>
  );
};

