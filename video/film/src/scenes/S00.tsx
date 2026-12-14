import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { T } from "../theme";
import { INOUT, interp, rand, ramp } from "../lib/anim";
import { cueEnd, sceneData, word } from "../timing";
import { HOLE, useTagTexture, type TagText } from "../components/TagTexture";
import { Crop, type Box } from "../components/Phone";
import { Grain } from "../components/RoomBg";
import { Provenance } from "../components/Panel";

/** S00 cold open: black, the lamp clicks on over a steel tray, one manila toe tag on a string swings in the beam with
 *  dust. Its rows stamp on as they are spoken; then the tag squares up to the camera and its card match-cuts into the
 *  app's W row (S01 starts on that exact framing). */

// The match rect: where the tag card ends and where S01's phone shows the W row (shared with S01).
import wrow from "../wrow.json";
const [CX1, CY1, CX2, CY2] = wrow.card; // the W card box in s00_wrow.json (capture px)
export const MATCH = { x: 340, y: Math.round((1080 - (1240 * (CY2 - CY1)) / (CX2 - CX1)) / 2), w: 1240, h: Math.round((1240 * (CY2 - CY1)) / (CX2 - CX1)) }; // the W card, centred
const TW = 2.0, TH = (TW * (CY2 - CY1)) / (CX2 - CX1), TD = 0.014;
const FOV = 35;
const PIVOT = new THREE.Vector3(0.3, 2.75, 0);
const HOLE_L = new THREE.Vector3(-TW / 2 + HOLE.x * TW, TH / 2 - HOLE.y * TH, 0); // hole in tag-local coords
const STRING = 1.15;
// tag centre relative to the pivot when hanging straight
const TAG_OFF = new THREE.Vector3(0, -STRING, 0).sub(HOLE_L);
const C_END = PIVOT.clone().add(TAG_OFF);
const D_END = (TW / 2) / (Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (16 / 9)) * (1920 / MATCH.w);

const LAMP = new THREE.Vector3(1.1, 3.7, 0.9);
const CONE_H = 3.9, CONE_R = 1.75;

export const lampLevel = (f: number, on: number) =>
  f < on ? 0 : f < on + 2 ? 0.9 : f < on + 5 ? 0.15 : Math.min(1, 0.6 + ramp(f, on + 5, 8) * 0.4);

type Data = { tag: TagText; matchStill: string; matchBox: Box };

export const S00: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const d = sceneData<Data>("S00");
  const ON = -12; // lamp already on at frame 0: the number is the first thing on screen
  const turn = dur - 44; // squares up to camera
  const reveal = [
    1,
    1, // PAID ~$9,656 from frame 0

    ramp(f, Math.min(word("n00c", "Worth", 0, -0.1), 150), 8),
    ramp(f, Math.min(cueEnd("n00c", 0.1), turn - 8), 8),
  ];
  const match = ramp(f, dur - 9, 8);
  return (
    <AbsoluteFill style={{ backgroundColor: "#030405" }}>
      <ThreeCanvas width={width} height={height} shadows camera={{ fov: FOV, position: [0, 1.5, 4.5], near: 0.05, far: 60 }}>
        <World f={f} on={ON} turn={turn} dur={dur} tag={d.tag} reveal={reveal} />
      </ThreeCanvas>
      <Grain o={0.08} />
      <AbsoluteFill style={{ background: "radial-gradient(110% 85% at 50% 45%, transparent 50%, rgba(0,0,0,.7))" }} />
      {match > 0 && (
        <div style={{ position: "absolute", left: MATCH.x, top: MATCH.y, opacity: match }}>
          <Crop id="S00" still={d.matchStill} box={d.matchBox} w={MATCH.w} maxH={MATCH.h + 2} />
        </div>
      )}
      {/* the W card is labelled from its first frame: the same strip S01 carries */}
      {match > 0 && <div style={{ opacity: match }}><Provenance items={sceneData<{ provenance: string[] }>("S01").provenance} f={99} /></div>}
    </AbsoluteFill>
  );
};

const World: React.FC<{ f: number; on: number; turn: number; dur: number; tag: TagText; reveal: number[] }> = ({ f, on, turn, dur, tag, reveal }) => {
  const { camera } = useThree();
  const lamp = lampLevel(f, on);
  // pendulum swing that settles for the turn; a slow twist on the string
  const settle = 1 - ramp(f, turn - 20, 40, INOUT);
  const swing = 0.07 * Math.sin((f / 100) * Math.PI * 2) * settle;
  const yaw = (-0.22 + 0.06 * Math.sin(f / 70)) * (1 - ramp(f, turn, 34, INOUT));
  // camera: slow push in, then square onto the card
  const k = Math.min(1, f / Math.max(1, turn));
  const camA = new THREE.Vector3(-0.55 + 0.25 * k, 1.5 - 0.1 * k, 3.1 - 0.3 * k); // close on the tag from frame 0: the number reads at once
  const lookA = C_END.clone().add(new THREE.Vector3(0.1, -0.1, 0));
  const m = ramp(f, turn, 40, INOUT);
  const camB = C_END.clone().add(new THREE.Vector3(0, 0, D_END));
  camera.position.copy(camA.lerp(camB, m));
  camera.lookAt(lookA.lerp(C_END, m));
  camera.updateMatrixWorld();

  const tex = useTagTexture(tag, reveal);
  const cardMats = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ color: T.manilaEdge, roughness: 0.9 });
    return [side, side, side, side, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), new THREE.MeshStandardMaterial({ color: T.manila, roughness: 0.9 })];
  }, [tex]);
  const coneMat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uInt: { value: 0 }, uCol: { value: new THREE.Color(T.lamp) } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ vY = position.y / ${CONE_H.toFixed(2)} + 0.5; vec4 mv = modelViewMatrix * vec4(position,1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uInt; uniform vec3 uCol; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float edge = pow(abs(dot(vN, vV)), 2.0); float a = uInt * (0.16 + 0.34 * vY) * edge; gl_FragColor = vec4(uCol * a, a); }`,
  }), []);
  coneMat.uniforms.uInt.value = lamp;
  // dust motes inside the beam, positions a pure function of the frame
  const N = 420;
  const dust = useMemo(() => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3)), []);
  const pos = dust.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < N; i++) {
    const h = (rand(i) + f * (0.0006 + rand(i + 5) * 0.0008)) % 1; // height up the beam (0 = floor)
    const r = CONE_R * (1 - h) * Math.sqrt(rand(i + 11)) * 0.9, a = rand(i + 23) * Math.PI * 2 + f * 0.003;
    pos.setXYZ(i, LAMP.x + Math.cos(a) * r + Math.sin(f / 40 + i) * 0.02, LAMP.y - CONE_H + h * CONE_H, LAMP.z + Math.sin(a) * r);
  }
  pos.needsUpdate = true;

  const string = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -STRING, 0)]);
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: T.string }));
  }, []);
  const spotTarget = useMemo(() => { const o = new THREE.Object3D(); o.position.set(1.0, 0.6, 0); return o; }, []);

  return (
    <>
      <color attach="background" args={["#040506"]} />
      <hemisphereLight args={[T.cold, "#000000", 0.35]} />
      <primitive object={spotTarget} />
      <spotLight position={LAMP.toArray()} target={spotTarget} angle={0.46} penumbra={0.55} intensity={lamp * 42} distance={14} decay={1.6}
        color={T.lamp} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} />
      <pointLight position={[-3, 2.5, 3]} intensity={0.6} color={T.cold} />
      {/* lamp shade + bulb */}
      <group position={LAMP.toArray()}>
        <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.16, 0.42, 0.3, 40, 1, true]} /><meshStandardMaterial color="#20262c" metalness={0.6} roughness={0.4} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}><circleGeometry args={[0.38, 40]} /><meshBasicMaterial color={new THREE.Color(T.lamp).multiplyScalar(0.15 + lamp * 1.2)} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 0.7, 0]}><cylinderGeometry args={[0.02, 0.02, 1.2, 8]} /><meshStandardMaterial color="#2a3036" /></mesh>
      </group>
      <mesh position={[LAMP.x, LAMP.y - CONE_H / 2, LAMP.z]} material={coneMat}><coneGeometry args={[CONE_R, CONE_H, 64, 1, true]} /></mesh>
      <points geometry={dust}><pointsMaterial size={0.014} color={T.lamp} transparent opacity={0.75 * lamp} depthWrite={false} blending={THREE.AdditiveBlending} /></points>
      {/* steel tray on a steel table */}
      <mesh position={[0.6, -0.08, 0]} receiveShadow><boxGeometry args={[9, 0.1, 4]} /><meshStandardMaterial color="#2c3238" metalness={0.55} roughness={0.5} /></mesh>
      <group position={[0.9, 0.0, 0.2]}>
        <RoundedBox args={[3.4, 0.05, 1.9]} radius={0.02} receiveShadow><meshStandardMaterial color="#6f7881" metalness={0.7} roughness={0.42} /></RoundedBox>
        {[[0, 0.06, 0.95, 3.4, 0.14, 0.04], [0, 0.06, -0.95, 3.4, 0.14, 0.04], [1.7, 0.06, 0, 0.04, 0.14, 1.9], [-1.7, 0.06, 0, 0.04, 0.14, 1.9]].map((b, i) => (
          <mesh key={i} position={[b[0], b[1], b[2]]} castShadow receiveShadow><boxGeometry args={[b[3], b[4], b[5]]} /><meshStandardMaterial color={T.steelHi} metalness={0.8} roughness={0.3} /></mesh>
        ))}
      </group>
      {/* back wall: cold steel panels */}
      <mesh position={[0.5, 2, -3]} receiveShadow><planeGeometry args={[16, 8]} /><meshStandardMaterial color="#0d1116" metalness={0.3} roughness={0.7} /></mesh>
      {/* the tag on its string */}
      <group position={PIVOT.toArray()} rotation={[0, yaw, swing]}>
        <primitive object={string} />
        <group position={TAG_OFF.toArray()}>
          <mesh castShadow material={cardMats}><boxGeometry args={[TW, TH, TD]} /></mesh>
        </group>
      </group>
    </>
  );
};
