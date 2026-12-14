// Caption pages, one source for the burned captions AND the YouTube SRT. Run from video/film after sync.mjs:
//   node tools/pages.mjs            -> src/captionPages.json + ../bag-autopsy-demo-v3.srt
// Sentence pages from the word-timed captions (public/captions/captions.json): a page ends at . ? ! or before it would
// pass 80 characters; each page is split into at most 2 lines of <= 42 characters, bottom-heavy.
import fs from "node:fs";
import path from "node:path";

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const words = JSON.parse(fs.readFileSync(path.join(here, "public", "captions", "captions.json"), "utf8"))
  .map((w) => ({ text: w.text.trim(), startMs: w.startMs, endMs: w.endMs }));
const MAXC = 42, MAXP = 84, LEAD = 80, TAIL = 350; // v3: MAXP = 2 x 42, so a last word never sits alone

const join = (ws) => ws.map((w) => w.text).join(" ");
const pages = [];
let cur = [];
words.forEach((w, i) => {
  cur.push(w);
  const next = words[i + 1];
  const sentence = /[.?!]["”’]?$/.test(w.text);
  const tooLong = next && join([...cur, next]).length > MAXP;
  const gap = next && next.startMs - w.endMs > 700;
  if (sentence || !next || tooLong || gap) { pages.push(cur); cur = []; }
});

/** split into <= 2 lines of <= MAXC chars; prefer a break after a comma, else the most balanced bottom-heavy split */
const lines = (ws) => {
  const t = join(ws);
  if (t.length <= MAXC) return [t];
  let best = null;
  for (let k = 1; k < ws.length; k++) {
    const a = join(ws.slice(0, k)), b = join(ws.slice(k));
    if (a.length > MAXC || b.length > MAXC) continue;
    const score = Math.abs(a.length - b.length) + (a.length > b.length ? 6 : 0) - (/,$/.test(ws[k - 1].text) ? 12 : 0);
    if (!best || score < best.score) best = { score, l: [a, b] };
  }
  if (!best) throw new Error(`caption page will not fit 2 x ${MAXC}: "${t}"`);
  return best.l;
};

const out = pages.map((ws, i) => {
  const next = pages[i + 1];
  const from = i === 0 && ws[0].startMs < 400 ? 0 : ws[0].startMs - LEAD;
  const to = Math.min(ws[ws.length - 1].endMs + TAIL, next ? next[0].startMs - LEAD : Infinity);
  return { fromMs: Math.max(0, from), toMs: to, lines: lines(ws) };
});
for (const p of out) for (const l of p.lines) if (l.length > MAXC) throw new Error(`line over ${MAXC}: ${l}`);
fs.writeFileSync(path.join(here, "src", "captionPages.json"), JSON.stringify(out, null, 1));

const ts = (ms) => {
  const t = Math.round(ms), h = Math.floor(t / 3600000), m = Math.floor(t / 60000) % 60, s = Math.floor(t / 1000) % 60, r = t % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(r).padStart(3, "0")}`;
};
const srt = out.map((p, i) => `${i + 1}\n${ts(p.fromMs)} --> ${ts(p.toMs)}\n${p.lines.join("\n")}\n`).join("\n");
fs.writeFileSync(path.resolve(here, "..", "bag-autopsy-demo-v3.srt"), srt);
console.log(`${out.length} pages, longest line ${Math.max(...out.flatMap((p) => p.lines.map((l) => l.length)))} chars -> src/captionPages.json, ../bag-autopsy-demo-v3.srt`);
