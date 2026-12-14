// Shared bits for the parts2 scenes: steel, environment, camera sync, projection, cue spacing.
import React, { useMemo } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { rand } from "../../lib/anim";
import { T } from "../../theme";

/** cueFrames from the lead if complete, else n evenly spaced frames in [from, to]. */
export const cuesOr = (cueFrames: number[] | undefined, n: number, from: number, to: number) =>
  cueFrames && cueFrames.length >= n
    ? cueFrames.slice(0, n)
    : Array.from({ length: n }, (_, i) => Math.round(from + (i * (to - from)) / Math.max(1, n - 1)));

/** Dim neutral reflections so metal reads as metal (no network HDR). */
export const Env: React.FC<{ intensity?: number }> = ({ intensity = 0.35 }) => {
  const { gl, scene } = useThree();
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }, [gl, scene]);
  scene.environmentIntensity = intensity;
  return null;
};

/** Horizontal brush streaks, deterministic. */
const brushTex = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#7a7a7a";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3000; i++) {
    const v = (100 + rand(i + 7000) * 60) | 0;
    g.fillStyle = `rgba(${v},${v},${v},0.4)`;
    g.fillRect(rand(i + 9000) * 512, rand(i) * 512, 40 + rand(i + 5000) * 300, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** Brushed stainless material (one per colour/roughness, memoised). */
export const useSteel = (color: string = T.steel, roughness = 0.36, metalness = 0.85) =>
  useMemo(() => {
    const tex = brushTex();
    return new THREE.MeshStandardMaterial({ color, roughness, metalness, roughnessMap: tex, bumpMap: tex, bumpScale: 0.6 });
  }, [color, roughness, metalness]);

export type Cam = { pos: THREE.Vector3; look: THREE.Vector3 };

/** Projection camera for HTML overlays, matching the canvas camera. */
export const useProjector = (c: Cam, fov: number, W: number, H: number) => {
  const cam = useMemo(() => new THREE.PerspectiveCamera(fov, W / H, 0.1, 100), [fov, W, H]);
  cam.position.copy(c.pos);
  cam.lookAt(c.look);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return (x: number, y: number, z: number) => {
    const q = new THREE.Vector3(x, y, z).project(cam);
    return [((q.x + 1) / 2) * W, ((1 - q.y) / 2) * H] as const;
  };
};

/** Inside ThreeCanvas: drive the canvas camera from the frame. */
export const SyncCam: React.FC<{ c: Cam }> = ({ c }) => {
  const { camera } = useThree();
  camera.position.copy(c.pos);
  camera.lookAt(c.look);
  camera.updateMatrixWorld();
  return null;
};

/** A spot light with its target in the scene (so the target can move with the frame). */
export const Spot: React.FC<{ pos: [number, number, number]; at: [number, number, number]; intensity: number; color?: string;
  angle?: number; penumbra?: number; distance?: number }> = ({ pos, at, color = T.lamp, angle = 0.5, penumbra = 0.8, distance = 0, intensity }) => {
  const target = useMemo(() => new THREE.Object3D(), []);
  target.position.set(...at);
  target.updateMatrixWorld();
  return (
    <>
      <primitive object={target} />
      <spotLight position={pos} target={target} intensity={intensity} color={color} angle={angle} penumbra={penumbra} decay={2} distance={distance} />
    </>
  );
};
