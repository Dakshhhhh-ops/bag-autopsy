// Bag Autopsy film palette (video/direction.md) + the app's own colours (app/constants/app-styles.ts).
// Fonts are bundled in public/fonts and loaded in fonts.ts (offline-safe).
export const T = {
  // the examination room
  room: "#07090C", // black-blue room
  steel: "#9AA4AE", // stainless steel
  steelHi: "#D5DCE2", // brushed highlight
  steelLo: "#4A535C", // steel in shadow
  cold: "#3B4A5A", // cold fill light
  lamp: "#F4E9CF", // warm exam lamp (= the app's lamp token)
  manila: "#E6D9B8", // toe tag card
  manilaEdge: "#C9B88E",
  tagInk: "#1B1813", // type on the tag
  string: "#F2F0EA",
  // the app's tokens (app/DESIGN.md, constants/app-styles.ts): colour is a verdict, never decoration
  appBg: "#07090C",
  card: "#0E1217", // sheet / card surface
  raised: "#151A21", // recessed panels, banners
  border: "#1E252E", // hairlines
  borderTop: "#29313B", // brushed-steel top edge of a card
  borderStrong: "#2C3541",
  fg: "#ECEEF0",
  muted: "#BCC4CC", // v3: grey annotations >= #B8B8B8 on dark
  labelC: "#C8CFD6", // mono labels (the app's `steel` text token)
  purple: "#F4E9CF", // old call sites: the action colour is lamp now (no purple)
  brand: "#F4E9CF", // no more cyan
  action: "#F4E9CF",
  loss: "#FF6E61", // loss, BURN
  profit: "#4FD99A", // profit, SOL back
  sell: "#F2B04C", // SELL
  review: "#8DB4DE",
  dangerFill: "#C8372B",
  banner: "#151A21",
  glow: "radial-gradient(ellipse at 50% 0%, rgba(255,236,196,0.10), transparent 70%)",
  // type (app/assets/fonts, OFL): Instrument Sans for UI + titles, IBM Plex Mono for labels and numbers
  sans: "'Instrument Sans', 'Segoe UI', system-ui, sans-serif",
  cond: "'Instrument Sans', 'Segoe UI', sans-serif", // titles (was a condensed face; the app has none)
  mono: "'IBM Plex Mono', Consolas, monospace",
  // sizes at 1080p: nothing under 26
  h1: 112, h2: 76, h3: 52, body: 40, small: 30, label: 28,
  safeX: 96, safeY: 72,
} as const;

/** Brushed-steel fill for HTML panels. */
export const brushed = (angle = 90) =>
  `repeating-linear-gradient(${angle}deg, rgba(255,255,255,.035) 0 1px, rgba(0,0,0,.035) 1px 3px), linear-gradient(180deg, #5d666f 0%, #3c444c 55%, #2b3138 100%)`;
