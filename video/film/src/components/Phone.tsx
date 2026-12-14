import React from "react";
import { Img, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { T } from "../theme";
import { at, scene, sceneData } from "../timing";
import captures from "../captures.json";

// Screen space = the capture's own pixels (Seeker / Pixel-class portrait, 1080 x 2424).
export const IW = 1080, IH = 2424;
// Native portrait size on a 1080p frame: 404 x 907 CSS px (the device's ~2.67 density), bezel 12.
export const SW = 404, SH = Math.round((SW * IH) / IW), BZ = 12;
export const K = SW / IW; // capture px → stage px at scale 1
export const PX = 210, PY = Math.round((1080 - SH - BZ * 2) / 2); // centre-left
export type Box = [number, number, number, number];

export type Seg = { from: number; to: number; rate: number };
type Slide = { src: string; at: string; cut?: boolean };
/** cue-anchored time remap: capture seconds cap[0]→cap[1] play from cue `at` until `until` (default: the next part's
 *  `at`, or the scene end). cap[0] == cap[1] holds that frame (the UI was static there). */
type Remap = { cap: [number, number]; at: string; until?: string };
/** a frosted box over capture pixels while the capture time is inside cap (hides test-wallet debug controls) */
type Mask = { cap?: [number, number]; slide?: string; box: Box; fill?: string; blur?: number };
type SceneMedia = { slides?: Slide[]; segs?: Seg[]; remap?: Remap[]; masks?: Mask[] };
type Part = { from: number; to: number; rate: number; st: number; len: number };

const hasCapture = (id: string) => (captures as string[]).includes(`${id}.mp4`);
/** the scene's capture parts in scene frames (st, len) with the playback rate each needs */
export const partsOf = (id: string): Part[] => {
  const d = sceneData<SceneMedia>(id);
  if (d.remap) {
    const end = scene(id).dur;
    return d.remap.map((r, i) => {
      const st = at(r.at);
      const en = r.until ? at(r.until) : i + 1 < d.remap!.length ? at(d.remap![i + 1].at) : end;
      const len = Math.max(1, en - st);
      return { from: r.cap[0], to: r.cap[1], st, len, rate: ((r.cap[1] - r.cap[0]) * 30) / len };
    });
  }
  let acc = 0;
  return (d.segs ?? [{ from: 0, to: 9999, rate: 1 }]).map((g) => {
    const st = Math.round(acc); acc += ((g.to - g.from) / g.rate) * 30;
    return { ...g, st, len: Math.max(1, Math.round(acc) - st) };
  });
};
/** the speed of the capture part playing at frame f (1 when real time, held, or slides) */
export const speedAt = (id: string, f: number) => {
  if (!hasCapture(id)) return 1;
  const p = partsOf(id).find((g) => f >= g.st && f < g.st + g.len);
  return p ? p.rate : 1;
};
/** the capture second on screen at scene frame f */
export const capTimeAt = (id: string, f: number) => {
  const p = partsOf(id).find((g) => f >= g.st && f < g.st + g.len);
  return p ? p.from + ((f - p.st) * p.rate) / 30 : -1;
};
/** true when the scene plays any compressed part (reserves the "sped up" chip row) */
export const hasSpeedUp = (id: string) => hasCapture(id) && partsOf(id).some((g) => g.rate > 1.04);

/** What the phone shows, in capture pixels (IW x IH): the scene's capture public/captures/<id>.mp4 (listed in
 *  src/captures.json by tools/sync.mjs), else the scene's still slideshow. Rendered once in the phone and again inside
 *  each callout crop, so a crop always matches the phone frame for frame. */
export const ScreenContent: React.FC<{ id: string; still?: string }> = ({ id, still }) => {
  const f = useCurrentFrame();
  const d = sceneData<SceneMedia>(id);
  const box: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: IW, height: IH };
  if (still) return <Img src={staticFile(still)} style={box} />;
  if (hasCapture(id)) {
    const src = staticFile(`captures/${id}.mp4`);
    return (
      <div style={box}>
        {partsOf(id).map((g, i) => (
          <Sequence key={i} from={g.st} durationInFrames={g.len} layout="none">
            {/* a hold plays at 1% speed from its frame (Freeze inside nested Sequences landed on the wrong capture frame) */}
            <OffthreadVideo src={src} trimBefore={Math.round(g.from * 30)} playbackRate={g.rate === 0 ? 0.01 : g.rate} muted style={box} />
          </Sequence>
        ))}
        {(d.masks ?? []).map((m, i) => {
          const t = capTimeAt(id, f);
          if (!m.cap || t < m.cap[0] || t > m.cap[1]) return null;
          return <MaskBox key={`m${i}`} m={m} />;
        })}
      </div>
    );
  }
  const slides = (d.slides ?? []).map((s) => ({ ...s, f: at(s.at) }));
  return (
    <div style={box}>
      {slides.map((s, i) => {
        const next = slides[i + 1];
        if (f < s.f - 1 || (next && f > next.f + 8)) return null;
        const o = i === 0 || s.cut ? (f >= s.f ? 1 : 0) : Math.min(1, Math.max(0, (f - s.f) / 8));
        return (
          <div key={i} style={{ ...box, opacity: o }}>
            <Img src={staticFile(s.src)} style={box} />
            {(d.masks ?? []).filter((m) => m.slide === s.src).map((m, j) => <MaskBox key={j} m={m} />)}
          </div>
        );
      })}
    </div>
  );
};

const MaskBox: React.FC<{ m: Mask }> = ({ m }) =>
  m.blur
    // soft blur over the test wallet's debug rows: no box, no text, the real controls stay sharp
    ? <div style={{ position: "absolute", left: m.box[0], top: m.box[1], width: m.box[2], height: m.box[3], backdropFilter: `blur(${m.blur}px)`,
        WebkitMaskImage: "linear-gradient(transparent, #000 40px, #000 calc(100% - 40px), transparent)" }} />
    : <div style={{ position: "absolute", left: m.box[0], top: m.box[1], width: m.box[2], height: m.box[3], background: m.fill ?? "#FFFFFF" }} />;

/** Seeker-proportion phone: graphite body, thin bezel, punch-hole camera, glass sheen. Children draw over the screen
 *  in capture pixels (highlight boxes). `tilt` turns it a little in 3D for establishing shots; detail beats stay flat. */
export const Phone: React.FC<{ id: string; still?: string; tilt?: number; x?: number; y?: number; children?: React.ReactNode }> =
  ({ id, still, tilt = 0, x = PX, y = PY, children }) => {
    const bw = SW + BZ * 2, bh = SH + BZ * 2;
    return (
      <div style={{ position: "absolute", left: x, top: y, width: bw, height: bh, perspective: 1600 }}>
        <div style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: `rotateY(${tilt}deg) rotateX(${Math.abs(tilt) * 0.15}deg)` }}>
          {/* side thickness */}
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} style={{ position: "absolute", inset: 0, borderRadius: 40, transform: `translateZ(${-i * 2.2}px)`, background: i < 2 ? "#8b949c" : "#262c33" }} />
          ))}
          <div style={{ position: "absolute", inset: 0, borderRadius: 40, padding: BZ, background: "linear-gradient(160deg, #2a3037, #12161b 60%)",
            boxShadow: "0 50px 90px -30px rgba(0,0,0,.85), inset 0 0 0 1.5px #59626b, inset 0 1px 0 2px rgba(255,255,255,.07)" }}>
            <div style={{ width: SW, height: SH, borderRadius: 28, overflow: "hidden", position: "relative", background: T.appBg }}>
              <div style={{ position: "absolute", left: 0, top: 0, width: IW, height: IH, transform: `scale(${K})`, transformOrigin: "0 0" }}>
                <ScreenContent id={id} still={still} />
                {children}
              </div>
              {/* punch-hole camera */}
              <div style={{ position: "absolute", left: SW / 2 - 7, top: 9, width: 14, height: 14, borderRadius: 7, background: "#050608", boxShadow: "0 0 0 2px #1b2026" }} />
              <div style={{ position: "absolute", inset: 0, pointerEvents: "none",
                background: `linear-gradient(${120 + tilt}deg, rgba(255,255,255,0) 35%, rgba(255,255,255,.06) 50%, rgba(255,255,255,0) 65%)` }} />
            </div>
          </div>
        </div>
      </div>
    );
  };

export const usesStills = (id: string) => !hasCapture(id);

/** Push-in on the real phone: the transform (origin 0 0) that brings capture box `box` to the focus point F at blend k.
 *  The box is sized to fit W x H stage px (default 1120 x 640: left of the side column, above the caption band). */
export type Focus = { maxS?: number; fx?: number; fy?: number; w?: number; h?: number; x?: number; y?: number };
export const focusScale = (box: Box, o: Focus = {}) =>
  Math.max(1, Math.min((o.w ?? 1120) / (box[2] * K), (o.h ?? 640) / (box[3] * K), o.maxS ?? 3.2));
export const focusXf = (box: Box, k: number, o: Focus = {}) => {
  const ox = (o.x ?? PX) + BZ, oy = (o.y ?? PY) + BZ;
  const c = { x: ox + (box[0] + box[2] / 2) * K, y: oy + (box[1] + box[3] / 2) * K };
  const s = focusScale(box, o);
  const sk = 1 + (s - 1) * k;
  const P = { x: c.x + ((o.fx ?? 660) - c.x) * k, y: c.y + ((o.fy ?? 480) - c.y) * k };
  return { transform: `translate(${P.x - c.x * sk}px, ${P.y - c.y * sk}px) scale(${sk})`, s: sk, tx: P.x - c.x * sk, ty: P.y - c.y * sk,
    // the box on the stage at this k (for the spotlight and the tap ripple)
    rect: { x: P.x - (box[2] / 2) * K * sk, y: P.y - (box[3] / 2) * K * sk, w: box[2] * K * sk, h: box[3] * K * sk } };
};

/** A highlight frame drawn on the phone screen around a capture-pixel box (shows where the callout zoom came from). */
export const ScreenBox: React.FC<{ box: Box; o: number; color?: string }> = ({ box, o, color = T.lamp }) => (
  <div style={{ position: "absolute", left: box[0] - 8, top: box[1] - 8, width: box[2] + 16, height: box[3] + 16, border: `6px solid ${color}`,
    borderRadius: 22, opacity: o, boxShadow: `0 0 36px ${color}55` }} />
);

/** A crop of the screen content, zoomed to fill `w` px wide (height follows the box, capped at `maxH`). */
export const Crop: React.FC<{ id: string; box: Box; w: number; maxH: number; still?: string }> = ({ id, box, w, maxH, still }) => {
  const s = Math.min(w / box[2], maxH / box[3]);
  const cw = box[2] * s, ch = box[3] * s;
  return (
    <div style={{ width: cw, height: ch, overflow: "hidden", position: "relative", borderRadius: 20, background: T.appBg,
      border: `1px solid ${T.border}`, borderTopColor: T.borderTop, boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: IW, height: IH, transform: `scale(${s}) translate(${-box[0]}px, ${-box[1]}px)`, transformOrigin: "0 0" }}>
        <ScreenContent id={id} still={still} />
      </div>
    </div>
  );
};
