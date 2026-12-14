// Voice-first timing, all data-driven:
//   src/timeline.json  = video/narration/timeline.json (vo_timeline.py shape), copied by tools/sync.mjs.
//                        Until it exists it holds {"source":"PLACEHOLDER ..."} and the timeline is built here from
//                        film.json durations (the storyboard's) with each line spread over its scene by word count.
//   src/captions.json  = word times (Remotion Caption[]); empty → word cues are estimated inside the line.
// Every cue in film.json is a string: "2.5" (s into scene) | "n03e" (line start) | "n03e+0.4" | "n03b@down" (word) |
// "n03b@down+0.2" | "end:n03b" (line end).
import tl from "./timeline.json";
import caps from "./captions.json";
import nar from "./narration.json";
import film from "../film.json";

export const FPS = 30;
type Line = { id: string; scene: string; start: number; end: number };
type Nar = { id: string; scene: string; caption: string; pauseBefore?: number };
type FilmScene = { id: string; type: string; duration: number; hold?: number; [k: string]: unknown };
export const FILM = film as unknown as { captions: boolean; lampPass: string[]; scenes: FilmScene[] };
const NAR = nar as Nar[];
const CAPS = caps as unknown as { text: string; startMs: number; endMs: number }[];
const RAW = tl as unknown as { source?: string; scenes?: { id: string; start: number; duration: number }[]; lines?: Line[] };
export const PLACEHOLDER_TIMING = !RAW.scenes || !!RAW.source?.startsWith("PLACEHOLDER");

/** placeholder: film.json durations, lines at ~150 wpm after a 0.4 s lead-in, squeezed to fit the scene if needed */
const placeholder = () => {
  let t = 0;
  const scenes: { id: string; start: number; duration: number }[] = [];
  const lines: Line[] = [];
  for (const s of FILM.scenes) {
    const ls = NAR.filter((n) => n.scene === s.id);
    const words = ls.map((l) => l.caption.split(/\s+/).length);
    const pauses = ls.reduce((a, l) => a + (l.pauseBefore ?? 0) + 0.6, 0.4);
    const speak = words.reduce((a, b) => a + b, 0) / 2.5;
    const k = Math.min(1, Math.max(0.1, s.duration - 0.6 - pauses) / Math.max(0.1, speak));
    let c = t + 0.4;
    ls.forEach((l, i) => {
      c += l.pauseBefore ?? 0;
      const d = (words[i] / 2.5) * k;
      lines.push({ id: l.id, scene: s.id, start: c, end: c + d });
      c += d + 0.6;
    });
    scenes.push({ id: s.id, start: t, duration: s.duration });
    t += s.duration;
  }
  return { scenes, lines };
};
const TL = PLACEHOLDER_TIMING ? placeholder() : { scenes: RAW.scenes!, lines: RAW.lines! };

const meta = (id: string) => FILM.scenes.find((s) => s.id === id);
// end card: held >= `hold` s after its last line (film.json "hold")
const lastEnd = (id: string) => Math.max(0, ...TL.lines.filter((l) => l.scene === id).map((l) => l.end));
export const SCENES = TL.scenes.map((s) => {
  const h = meta(s.id)?.hold;
  const d = h ? Math.max(s.duration, lastEnd(s.id) - s.start + h) : s.duration;
  return { id: s.id, from: Math.round(s.start * FPS), dur: Math.round(d * FPS) };
});
export const TOTAL = SCENES.reduce((a, s) => Math.max(a, s.from + s.dur), 0);
export const scene = (id: string) => {
  const s = SCENES.find((x) => x.id === id);
  if (!s) throw new Error(`scene ${id} not in timeline`);
  return s;
};
export const sceneData = <X = Record<string, unknown>>(id: string) => meta(id) as unknown as X;

const line = (id: string) => {
  const l = TL.lines.find((x) => x.id === id);
  if (!l) throw new Error(`line ${id} not in timeline`);
  return l;
};
const rel = (l: Line, sec: number) => Math.round((sec - scene(l.scene).from / FPS) * FPS);
/** frame (relative to its scene start) at which line `id` starts / ends */
export const cue = (id: string, add = 0) => rel(line(id), line(id).start + add);
export const cueEnd = (id: string, add = 0) => rel(line(id), line(id).end + add);

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9.]/g, "").replace(/\.$/, "");
/** frame (relative to scene start) when `w` (nth occurrence) is spoken inside line `id` */
export const word = (id: string, w: string, nth = 0, add = 0) => {
  const l = line(id);
  const inLine = CAPS.filter((c) => c.startMs / 1000 >= l.start - 0.05 && c.startMs / 1000 <= l.end + 0.05);
  const hits = inLine.filter((c) => norm(c.text) === norm(w));
  if (hits[nth]) return rel(l, hits[nth].startMs / 1000 + add);
  const words = NAR.find((n) => n.id === id)!.caption.split(/\s+/);
  let k = -1, seen = 0;
  words.forEach((x, i) => { if (k < 0 && norm(x) === norm(w)) { if (seen === nth) k = i; seen++; } });
  if (k < 0) throw new Error(`word "${w}" not in ${id}`);
  return rel(l, l.start + (l.end - l.start) * (k / words.length) + add);
};

/** parse a film.json cue string into a frame relative to its scene */
export const at = (s: string): number => {
  const m = /^(end:)?([a-z0-9.]+)(?:@([^+-]+))?([+-][\d.]+)?$/i.exec(s.trim());
  if (!m) throw new Error(`bad cue "${s}"`);
  const add = m[4] ? parseFloat(m[4]) : 0;
  if (/^[\d.]+$/.test(m[2])) return Math.round((parseFloat(m[2]) + add) * FPS);
  if (m[1]) return cueEnd(m[2], add);
  if (m[3]) return word(m[2], m[3], 0, add);
  return cue(m[2], add);
};
