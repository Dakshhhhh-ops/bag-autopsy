// Offline fonts: files in public/fonts, loaded once before the first frame renders.
import { continueRender, delayRender, staticFile } from "remotion";

const FACES: [string, string, string?][] = [
  ["Instrument Sans", "fonts/InstrumentSans-Regular.ttf", "400"],
  ["Instrument Sans", "fonts/InstrumentSans-Medium.ttf", "500"],
  ["Instrument Sans", "fonts/InstrumentSans-SemiBold.ttf", "600"],
  ["Instrument Sans", "fonts/InstrumentSans-Bold.ttf", "700 900"],
  ["IBM Plex Mono", "fonts/IBMPlexMono-Regular.ttf", "400"],
  ["IBM Plex Mono", "fonts/IBMPlexMono-Medium.ttf", "500"],
  ["IBM Plex Mono", "fonts/IBMPlexMono-SemiBold.ttf", "600 900"], // no Plex Bold: 700 maps here, never faux-bold
];

let started = false;
export const loadFonts = () => {
  if (started || typeof document === "undefined") return;
  started = true;
  const h = delayRender("fonts");
  Promise.all(
    FACES.map(([fam, file, weight]) => {
      const f = new FontFace(fam, `url(${staticFile(file)})`, { weight: weight ?? "400" });
      return f.load().then((x) => (document.fonts as unknown as Set<FontFace>).add(x));
    }),
  ).then(() => continueRender(h), (e) => { console.error(e); continueRender(h); });
};
loadFonts();
