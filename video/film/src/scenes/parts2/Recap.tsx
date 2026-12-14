// S07 recap: five toe tags swing onto a steel rail and count up (41 · 35 · 2 · 1 · 17), then the camera tilts down to an
// empty steel tray under the warm lamp cone, and the lamp clicks off in the last second.
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { T } from "../../theme";
import { INOUT, OUT, lerp, ramp, rand } from "../../lib/anim";
import { Cam, Env, Spot, SyncCam, cuesOr, useProjector, useSteel } from "./world";
import { Tag } from "./Tag";
import { FACTS } from "./facts";
import { Chip } from "../../components/Panel";

type Props = { durationInFrames: number; cueFrames?: number[] };

const ITEMS = [
  { n: FACTS.bags, label: "accounts" },
  { n: FACTS.costsFound, label: "costs found" },
  { n: FACTS.neverBought, label: "never bought" },
  { n: FACTS.airdrops, label: "airdrops priced at receipt" },
  { n: FACTS.sell, label: "to sell", stamp: { text: "SELL", color: "#9a5f00" } }, // app amber, darkened to read on manila
  { n: FACTS.burn, label: "to burn", stamp: { text: "BURN", color: "#c23434" } }, // app loss red, darkened to read on manila
];
const N = ITEMS.length;
// the devnet run the film shows in S04 (captures/s04_flow: "Closed 2 accounts · +0.00150 SOL back")
const FINAL = "2 burned on devnet · +0.00150 SOL";

const FOV = 35, RAIL_Y = 4.2, RAIL_Z = -1, PITCH = 1.75;
const TRAY: [number, number, number] = [0, -1.5, 2.2];
const LAMP_Y = 3.6, CONE_R = 1.9;

const camAt = (f: number, p2: number, drift: number): Cam => {
  const a = { pos: new THREE.Vector3(-0.4 + 0.8 * drift, 3.4, 10.6 - 0.7 * drift), look: new THREE.Vector3(-0.15 + 0.3 * drift, 2.95, RAIL_Z) };
  const b = { pos: new THREE.Vector3(0.3 - 0.3 * drift, 2.3, 7.4 - 0.4 * drift), look: new THREE.Vector3(0, -1.1, TRAY[2]) };
  return { pos: a.pos.lerp(b.pos, p2), look: a.look.lerp(b.look, p2) };
};

const Recap: React.FC<Props> = ({ durationInFrames: dur, cueFrames }) => {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const cues = cuesOr(cueFrames, N + 1, Math.round(fps * 0.5), Math.round(dur * 0.6));
  const offAt = dur - Math.round(fps * 0.45); // the click, after "go."
  const p2s = Math.min(offAt - Math.round(fps * 2.6), cues[N] + Math.round(fps * 2.0));
  const p2 = ramp(f, p2s, 36, INOUT);
  const drift = ramp(f, 0, dur, INOUT);
  const c = camAt(f, p2, drift);
  const proj = useProjector(c, FOV, W, H);
  const off = ramp(f, offAt, 4, (x) => x); // a switch, not an ease
  const fadeOut = 0.72 * ramp(f, offAt + 4, Math.max(1, dur - offAt - 6), OUT); // never a full-black frame
  const tagsOut = 1 - ramp(f, p2s, 22);

  return (
    <AbsoluteFill style={{ background: T.room }}>
      <ThreeCanvas width={W} height={H} camera={{ fov: FOV, position: [c.pos.x, c.pos.y, c.pos.z], near: 0.1, far: 100 }}>
        <SyncCam c={c} />
        <Room f={f} p2={p2} off={off} fadeOut={fadeOut} />
      </ThreeCanvas>
      {tagsOut > 0 && ITEMS.map((it, i) => {
        if (f < cues[i]) return null;
        const t = f - cues[i];
        const [hx, hy] = proj((i - (N - 1) / 2) * PITCH, RAIL_Y - 0.1, RAIL_Z);
        const swing = 38 * Math.exp(-t / 15) * Math.cos((t * 2 * Math.PI) / 27) + 1.2 * Math.sin(f / 31 + i * 1.7);
        const yaw = 16 * Math.exp(-t / 20) * Math.sin((t * 2 * Math.PI) / 33) + 4 * Math.sin(f / 43 + i);
        const inn = ramp(f, cues[i], 8);
        const v = Math.round(it.n * ramp(f, cues[i] + 4, 22, OUT));
        const light = 0.8 + 0.2 * (1 - Math.abs(i - (N - 1) / 2) / 3) + (i === N - 1 ? 0.06 : 0);
        return (
          <Tag key={i} x={hx} y={hy - (1 - inn) * 60} angle={swing} yaw={yaw} caseNo={`No. ${String(i + 1).padStart(2, "0")}`}
            value={String(v)} label={it.label} stamp={it.stamp && f > cues[i] + 22 ? it.stamp : undefined}
            light={light} opacity={inn * tagsOut} width={236} labelSize={30} />
        );
      })}
      {tagsOut > 0 && f >= cues[N] && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 880, display: "flex", justifyContent: "center", opacity: ramp(f, cues[N], 10) * tagsOut,
          translate: `0 ${(1 - ramp(f, cues[N], 12)) * 14}px` }}>
          <Chip text={FINAL} ring={T.profit} size={34} style={{ boxShadow: "0 16px 30px -12px rgba(0,0,0,.8)" }} />
        </div>
      )}
      {/* rail-light vignette in phase 1, lamp-pool vignette in phase 2 */}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 75% at 50% ${lerp(38, 55, p2)}%, transparent 45%, rgba(7,9,12,.88) 100%)` }} />
      <AbsoluteFill style={{ background: "#000", opacity: fadeOut }} />
    </AbsoluteFill>
  );
};
export default Recap;

const Room: React.FC<{ f: number; p2: number; off: number; fadeOut: number }> = ({ f, p2, off, fadeOut }) => {
  const steel = useSteel(T.steel, 0.32);
  const dark = useSteel("#3c444c", 0.55, 0.7);
  const lit = (1 - off) * p2; // lamp is found as the camera arrives
  // soft beam: fades toward the silhouette edges and toward the tray (uniforms set per frame, nothing self-animates)
  const coneMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(T.lamp) }, opacity: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main() { vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main() { float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.5);
        gl_FragColor = vec4(color, opacity * edge * (0.2 + 0.8 * vUv.y)); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }), []);
  coneMat.uniforms.opacity.value = 0.3 * lit * (0.94 + 0.06 * Math.sin(f / 17));
  const dust = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(160 * 3), 3));
    return g;
  }, []);
  const pos = dust.getAttribute("position") as THREE.BufferAttribute;
  const h = LAMP_Y - TRAY[1];
  for (let k = 0; k < 160; k++) {
    const u = (rand(k) + f / (900 + rand(k + 3) * 600)) % 1; // slow fall through the beam
    const y = LAMP_Y - u * h;
    const r = Math.sqrt(rand(k + 11)) * CONE_R * u * 0.9;
    const a = rand(k + 23) * Math.PI * 2 + f / (200 + rand(k + 5) * 200);
    pos.setXYZ(k, TRAY[0] + r * Math.cos(a), y + 0.05 * Math.sin(f / 23 + k), TRAY[2] + r * Math.sin(a));
  }
  pos.needsUpdate = true;
  const collapse = 1 - off;
  const fill = 1 - fadeOut;
  return (
    <>
      <Env intensity={0.12 * fill} />
      <fog attach="fog" args={[T.room, 8, 22]} />
      <hemisphereLight args={[T.cold, "#050608", 0.9 * fill]} />
      <directionalLight position={[-6, 6, 6]} intensity={0.55 * fill} color="#8fa6bf" />
      {/* phase 1 rail light */}
      <Spot pos={[0, 8, 5]} at={[0, RAIL_Y - 1, RAIL_Z]} intensity={60 * (1 - p2)} angle={0.6} />
      {/* the examination lamp */}
      <Spot pos={[TRAY[0], LAMP_Y, TRAY[2]]} at={TRAY} intensity={45 * lit} angle={0.42} penumbra={0.55} />
      {/* back wall + rail */}
      <mesh position={[0, 2, -3]}><planeGeometry args={[40, 16]} /><meshStandardMaterial color="#0c1015" roughness={0.9} /></mesh>
      <mesh position={[0, RAIL_Y, RAIL_Z]} rotation={[0, 0, Math.PI / 2]} material={steel}><cylinderGeometry args={[0.05, 0.05, 12, 24]} /></mesh>
      {[-5.6, 5.6].map((x) => (
        <mesh key={x} position={[x, RAIL_Y + 0.5, RAIL_Z - 1]} material={steel}><boxGeometry args={[0.08, 1.1, 2.1]} /></mesh>
      ))}
      {ITEMS.map((_, i) => i - (N - 1) / 2).map((k) => (
        <mesh key={k} position={[k * PITCH, RAIL_Y - 0.06, RAIL_Z]} material={steel}><torusGeometry args={[0.07, 0.015, 8, 20]} /></mesh>
      ))}
      {/* table + empty tray */}
      <mesh position={[TRAY[0], TRAY[1] - 0.25, TRAY[2]]} material={dark}><boxGeometry args={[5, 0.4, 3]} /></mesh>
      <group position={TRAY}>
        <RoundedBox args={[3.2, 0.06, 1.9]} radius={0.02} smoothness={3} material={steel} />
        {[[0, 0.07, 0.93, 3.2, 0.14, 0.04], [0, 0.07, -0.93, 3.2, 0.14, 0.04], [1.58, 0.07, 0, 0.04, 0.14, 1.9], [-1.58, 0.07, 0, 0.04, 0.14, 1.9]].map(([x, y, z, w, hh, d], k) => (
          <mesh key={k} position={[x, y, z]} material={steel}><boxGeometry args={[w, hh, d]} /></mesh>
        ))}
        <mesh position={[0, 0.035, 0.5]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.05, 20]} /><meshBasicMaterial color="#050608" /></mesh>
      </group>
      {/* lamp head, cone, dust: only in the tray shot */}
      {p2 > 0.05 && (
        <>
          <group position={[TRAY[0], LAMP_Y + 0.15, TRAY[2]]}>
            <mesh material={dark}><cylinderGeometry args={[0.35, 0.55, 0.3, 32, 1, true]} /></mesh>
            <mesh position={[0, -0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.5, 32]} />
              <meshBasicMaterial color={new THREE.Color(T.lamp).multiplyScalar(Math.max(lit, 0.35 * p2 * off * (1 - fadeOut)))} />
            </mesh>
          </group>
          <mesh position={[TRAY[0], (LAMP_Y + TRAY[1]) / 2, TRAY[2]]} scale={[Math.max(0.001, collapse), 1, Math.max(0.001, collapse)]} material={coneMat}>
            <coneGeometry args={[CONE_R, h, 48, 1, true]} />
          </mesh>
          <points geometry={dust}>
            <pointsMaterial color={T.lamp} size={0.03} transparent opacity={0.55 * lit} depthWrite={false} blending={THREE.AdditiveBlending} />
          </points>
        </>
      )}
    </>
  );
};
