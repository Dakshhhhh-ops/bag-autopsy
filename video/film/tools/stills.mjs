// QA stills from one bundle: node tools/stills.mjs <outDir> <frame> [<frame> ...]  -> <outDir>/f<frame>.jpg
import path from "node:path";
import fs from "node:fs";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const [outDir, ...frames] = process.argv.slice(2);
if (!outDir || !frames.length) throw new Error("usage: node tools/stills.mjs <outDir> <frame>...");
fs.mkdirSync(outDir, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const composition = await selectComposition({ serveUrl, id: "Film" });
for (const fr of frames.map(Number)) {
  await renderStill({ serveUrl, composition, frame: fr, output: path.join(outDir, `f${String(fr).padStart(5, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 80 });
  console.log("still", fr);
}
