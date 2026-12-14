import { useEffect, useMemo, useState } from "react";
import { continueRender, delayRender } from "remotion";
import * as THREE from "three";
import { T } from "../theme";
import { rand } from "../lib/anim";

// The toe tag card is laid out on the real W row (captures/s00_wrow.png + s00_wrow.json): same aspect as the card
// box, the reinforced hole where the app puts the token icon, and every line drawn inside the glyph box of the app
// line it matches, so the match cut lands each line on its own place.
import wrow from "../wrow.json";
type GB = [number, number, number, number];
const CARD = wrow.card as GB; // [x1,y1,x2,y2] capture px
const CW = CARD[2] - CARD[0], CH = CARD[3] - CARD[1];
export const TAG_W = 2172, TAG_H = Math.round((TAG_W * CH) / CW);
const S = TAG_W / CW; // canvas px per capture px
export const HOLE = { x: (134 - CARD[0]) / CW, y: (975 - CARD[1]) / CH }; // centre of the app's token icon (new UI s00_wrow.png)
/** a glyph box → canvas x, baseline y and font size (cap height ~0.72 em) */
const at = (g: GB) => ({ x: (g[0] - CARD[0]) * S, y: (g[3] - CARD[1]) * S, px: ((g[3] - g[1]) * S) / 0.8 });

export type TagText = { title: string; paid: string; found: string; cause: string };

/** true once the bundled fonts are usable in a 2D canvas (holds the render until then) */
export const useFontsReady = () => {
  const ok = () => typeof document !== "undefined" && document.fonts.check(`600 40px "Instrument Sans"`) && document.fonts.check(`500 40px "IBM Plex Mono"`);
  const [ready, setReady] = useState(ok);
  const [h] = useState(() => (ok() ? null : delayRender("tag fonts")));
  useEffect(() => {
    if (ready) return;
    Promise.all([document.fonts.load(`600 40px "Instrument Sans"`), document.fonts.load(`500 40px "IBM Plex Mono"`)])
      .then(() => { setReady(true); if (h !== null) continueRender(h); });
  }, [ready, h]);
  return ready;
};

/** reveal: [title, paid, found, cause] each 0..1 (a stamp: fades in with a small drop). Blank tags pass an empty text. */
export const drawTag = (ctx: CanvasRenderingContext2D, t: TagText | null, reveal: number[]) => {
  const W = TAG_W, H = TAG_H;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = T.manila;
  ctx.fillRect(0, 0, W, H);
  // card fibres
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(120,96,50,${0.03 + rand(i) * 0.05})`;
    ctx.fillRect(rand(i + 1) * W, rand(i + 2) * H, 2 + rand(i + 3) * 30, 1.5);
  }
  ctx.strokeStyle = T.manilaEdge;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  // reinforced hole
  const hx = HOLE.x * W, hy = HOLE.y * H;
  ctx.fillStyle = "#cdbf98"; ctx.beginPath(); ctx.arc(hx, hy, 90, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#a89668"; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = "#14171b"; ctx.beginPath(); ctx.arc(hx, hy, 36, 0, Math.PI * 2); ctx.fill();
  if (!t) return;
  const stamp = (k: number, draw: () => void) => {
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, k); ctx.translate(0, (1 - Math.min(1, k)) * -14); draw(); ctx.restore();
  };
  ctx.fillStyle = T.tagInk;
  ctx.textBaseline = "alphabetic";
  const line = (k: number, g: GB, parts: [string, string][]) => stamp(k, () => {
    const p = at(g);
    let x = p.x;
    for (const [font, text] of parts) { ctx.font = font.replace("#", String(Math.round(p.px))); ctx.fillText(text, x, p.y); x += ctx.measureText(text).width; }
  });
  const [sym, name] = t.title.split(" · ");
  // title on the symbol + name lines
  line(reveal[0], wrow.symbol.glyph_box as GB, [['600 #px "Instrument Sans"', sym.toUpperCase()]]);
  line(reveal[0], wrow.name.glyph_box as GB, [['500 #px "IBM Plex Mono"', (name ?? "").toUpperCase()]]);
  ctx.fillStyle = "rgba(23,20,14,.25)"; ctx.fillRect(at(wrow.name.glyph_box as GB).x, ((wrow.name.glyph_box as GB)[3] + 16 - CARD[1]) * S, TAG_W * 0.8, 5);
  ctx.fillStyle = T.tagInk;
  // found worth on the app's "Worth $465.97" line, cause on its "Next:" line, paid on its "Paid ~$9,656" line
  line(reveal[2], wrow.value.glyph_box as GB, [['500 #px "IBM Plex Mono"', "WORTH "], ['600 #px "IBM Plex Mono"', t.found]]);
  line(reveal[3], (wrow.all_text.find((x) => x.text.startsWith("Next"))!.glyph_box) as GB, [['500 #px "IBM Plex Mono"', `CAUSE: ${t.cause.toUpperCase()}`]]);
  line(reveal[1], wrow.paid.glyph_box as GB, [['500 #px "IBM Plex Mono"', "PAID "], ['600 #px "IBM Plex Mono"', t.paid]]);
};

/** a CanvasTexture of the tag that redraws only when the (quantised) reveal state changes */
export const useTagTexture = (t: TagText | null, reveal: number[]) => {
  const ready = useFontsReady();
  const canvas = useMemo(() => { const c = document.createElement("canvas"); c.width = TAG_W; c.height = TAG_H; return c; }, []);
  const tex = useMemo(() => { const x = new THREE.CanvasTexture(canvas); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; }, [canvas]);
  const key = reveal.map((r) => Math.round(Math.min(1, Math.max(0, r)) * 10)).join(",") + (ready ? "r" : "");
  useMemo(() => { drawTag(canvas.getContext("2d")!, t, reveal.map((r) => Math.round(r * 10) / 10)); tex.needsUpdate = true; }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return tex;
};
