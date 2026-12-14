import React, { useMemo } from "react";
import { useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { T } from "../theme";
import { INOUT, OUT, interp, rand } from "../lib/anim";
import { useTagTexture } from "./TagTexture";
import { Env } from "../scenes/parts2/world";

/** The number made physical (direction.md §4.4): `count` toe tags drop one by one into a steel bin. Pure function of
 *  the frame: each tag falls under constant acceleration for FALL frames, tumbling, and lands flat on the pile. */
export const FALL = 16, GAP = 4;
const BW = 2.7, BH = 0.5, BD = 1.6, WALL = 0.05;
const TW = 0.62, TH = (TW * 458) / 995;

export const binDone = (count: number) => GAP * (count - 1) + FALL;

export const Bin3D: React.FC<{ start: number; count: number; w: number; h: number }> = ({ start, count, w, h }) => (
  <ThreeCanvas width={w} height={h} shadows camera={{ fov: 30, position: [0, 3.4, 5.6], near: 0.05, far: 40 }}>
    <Scene start={start} count={count} />
  </ThreeCanvas>
);

const Scene: React.FC<{ start: number; count: number }> = ({ start, count }) => {
  const f = useCurrentFrame();
  const { camera } = useThree();
  const k = interp(f, [start, start + binDone(count) + 30], [0, 1], INOUT);
  camera.position.set(-0.4 + 0.8 * k, 4.9 - 0.3 * k, 3.6 - 0.3 * k);
  camera.lookAt(0, 0.1, 0);
  camera.updateMatrixWorld();
  const tex = useTagTexture(null, [0, 0, 0, 0]);
  const tagMats = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ color: T.manilaEdge, roughness: 0.9 });
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    return [side, side, side, side, face, face];
  }, [tex]);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: T.steel, metalness: 0.75, roughness: 0.33 }), []);
  const appear = OUT(Math.min(1, Math.max(0, (f - start + 10) / 14)));
  const walls: [number, number, number, number, number, number][] = [
    [0, WALL / 2, 0, BW, WALL, BD], // floor
    [0, BH / 2, BD / 2, BW, BH, WALL], [0, BH / 2, -BD / 2, BW, BH, WALL],
    [BW / 2, BH / 2, 0, WALL, BH, BD], [-BW / 2, BH / 2, 0, WALL, BH, BD],
  ];
  return (
    <>
      <Env intensity={0.45} />
      <hemisphereLight args={[T.cold, "#000", 0.7]} />
      <spotLight position={[0.6, 5, 2]} angle={0.55} penumbra={0.6} intensity={80} decay={1.6} distance={14} color={T.lamp} castShadow />
      <pointLight position={[-3, 2, 3]} intensity={1} color={T.cold} />
      <group position={[0, (1 - appear) * -0.6, 0]} scale={0.9 + 0.1 * appear}>
        {walls.map((b, i) => (
          <mesh key={i} position={[b[0], b[1], b[2]]} material={steel} castShadow receiveShadow>
            <boxGeometry args={[b[3], b[4], b[5]]} />
          </mesh>
        ))}
        {/* rolled rim */}
        {[[0, BH, BD / 2, BW + 0.08, 0.06, 0.08], [0, BH, -BD / 2, BW + 0.08, 0.06, 0.08], [BW / 2, BH, 0, 0.08, 0.06, BD], [-BW / 2, BH, 0, 0.08, 0.06, BD]].map((b, i) => (
          <mesh key={`r${i}`} position={[b[0], b[1], b[2]]}><boxGeometry args={[b[3], b[4], b[5]]} /><meshStandardMaterial color={T.steelHi} metalness={0.85} roughness={0.25} /></mesh>
        ))}
        {Array.from({ length: count }).map((_, i) => {
          const t = f - (start + 8 + i * GAP);
          if (t < 0) return null;
          const x = (rand(i + 1) - 0.5) * (BW - TW - 0.3), z = (rand(i + 2) - 0.5) * (BD - TH - 0.3);
          const yr = WALL + 0.01 + i * 0.006;
          const y0 = 3.6;
          const u = Math.min(1, t / FALL);
          const y = y0 - (y0 - yr) * u * u;
          const spinY = rand(i + 3) * Math.PI * 2;
          const tumble = (1 - u) * (2.2 + rand(i + 4) * 2);
          return (
            <mesh key={i} position={[x, y, z]} rotation={[-Math.PI / 2 + tumble, 0, spinY + tumble * 0.4]} material={tagMats} castShadow receiveShadow>
              <boxGeometry args={[TW, TH, 0.008]} />
            </mesh>
          );
        })}
      </group>
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[14, 10]} /><shadowMaterial opacity={0.55} /></mesh>
    </>
  );
};
