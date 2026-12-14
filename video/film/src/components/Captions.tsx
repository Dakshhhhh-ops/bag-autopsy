import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import caps from "../captions.json";

/** The one caption style (burned karaoke, OFF by default: film.json "captions": false; YouTube gets film.srt).
 *  Bold white, dark outline + soft shadow, no box; the spoken word in lamp-warm with a small pop.
 *  Sits in the bottom band, right of the phone (x > 700), so it never covers the app. */
type W = { text: string; startMs: number; endMs: number };
type Page = { words: W[]; fromMs: number; toMs: number };
const LEAD = 80, TAIL = 350, MAXW = 7;

const paginate = (ws: W[]): Page[] => {
  const pages: Page[] = [];
  let cur: W[] = [];
  ws.forEach((w, i) => {
    cur.push(w);
    const next = ws[i + 1];
    const end = /[.?!:]["”’]?$/.test(w.text.trim()) || !next || next.startMs - w.endMs > 450 || cur.length >= MAXW || (/,$/.test(w.text.trim()) && cur.length >= 4);
    if (end) {
      pages.push({ words: cur, fromMs: cur[0].startMs - LEAD, toMs: Math.min(w.endMs + TAIL, next ? next.startMs - LEAD : Infinity) });
      cur = [];
    }
  });
  return pages;
};
const PAGES = paginate(caps as W[]);

export const Captions: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (f / fps) * 1000;
  const page = PAGES.find((p) => ms >= p.fromMs && ms < p.toMs);
  if (!page) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 56, paddingLeft: 720, paddingRight: 80, pointerEvents: "none" }}>
      <div style={{ maxWidth: 1100, textAlign: "center", fontFamily: T.sans, fontWeight: 600, fontSize: 46, lineHeight: 1.2, whiteSpace: "pre-wrap",
        color: T.fg, WebkitTextStroke: "2.5px rgba(0,0,0,.6)", paintOrder: "stroke fill", textShadow: "0 3px 10px rgba(0,0,0,.6)" }}>
        {page.words.filter((t) => ms >= t.startMs - LEAD).map((t, i) => {
          const on = ms >= t.startMs && ms < t.endMs;
          return <span key={i} style={{ display: "inline-block", whiteSpace: "pre", color: on ? T.lamp : T.fg, scale: on ? "1.08" : "1" }}>{i === 0 ? t.text.trimStart() : t.text}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};
