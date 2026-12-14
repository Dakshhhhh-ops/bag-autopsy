// Pull the latest voice timing, captions and screen captures into the film. Run from video/film:  node tools/sync.mjs
//   ../narration/timeline.json        -> src/timeline.json   (else a PLACEHOLDER marker: timing.ts uses film.json durations)
//   ../film/public/captions/captions.json or ../narration/captions.json -> src/captions.json (word times; [] if none)
//   ../narration.json                 -> src/narration.json
//   ../captures/<S0x>.mp4             -> public/captures/<S0x>.mp4, listed in src/captures.json (a listed scene plays
//                                        its video instead of the still slideshow)
//   ../proof/refusal.json, pass.json  -> src/
import fs from "node:fs";
import path from "node:path";

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const video = path.resolve(here, "..");
const p = (...a) => path.join(...a);
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); console.log(`copied ${path.relative(video, from)} -> ${path.relative(here, to)}`); };

const tl = p(video, "narration", "timeline.json");
if (fs.existsSync(tl)) copy(tl, p(here, "src", "timeline.json"));
else { fs.writeFileSync(p(here, "src", "timeline.json"), JSON.stringify({ source: "PLACEHOLDER storyboard" })); console.log("no narration/timeline.json: placeholder timing"); }

const capsSrc = [p(here, "public", "captions", "captions.json"), p(video, "narration", "captions.json")].find((x) => fs.existsSync(x));
if (capsSrc) copy(capsSrc, p(here, "src", "captions.json"));
else if (!fs.existsSync(p(here, "src", "captions.json"))) fs.writeFileSync(p(here, "src", "captions.json"), "[]");

copy(p(video, "narration.json"), p(here, "src", "narration.json"));
for (const f of ["refusal.json", "pass.json"]) if (fs.existsSync(p(video, "proof", f))) copy(p(video, "proof", f), p(here, "src", f));

const capDir = p(video, "captures");
// the S00 match-cut target: the real W row still and its glyph boxes
if (fs.existsSync(p(capDir, "s00_wrow.json"))) { copy(p(capDir, "s00_wrow.json"), p(here, "src", "wrow.json")); copy(p(capDir, "s00_wrow.png"), p(here, "public", "stills", "s00_wrow.png")); }
const listed = [];
if (fs.existsSync(capDir)) {
  for (const f of fs.readdirSync(capDir)) {
    if (!/^S\d\d\.mp4$/.test(f)) continue;
    copy(p(capDir, f), p(here, "public", "captures", f));
    listed.push(f);
  }
}
fs.writeFileSync(p(here, "src", "captures.json"), JSON.stringify(listed));
console.log(`captures in use: ${listed.join(", ") || "none (still slideshows)"}`);
