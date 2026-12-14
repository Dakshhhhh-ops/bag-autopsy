# Bag Autopsy: design system

## Taste (5 lines)
1. IS precise, calm, forensic. NEVER jokey, casino-neon crypto, or bland corporate bank.
2. The room: near-black cold steel, one warm examination lamp over the finding that matters, manila toe tags for verdicts.
3. Numbers are the evidence: one huge figure per screen, everything else steps down in clear, tabular, mono-set facts.
4. Colour is a verdict, never decoration: red only for loss/burn, green only for profit/rent back, lamp white for the one action.
5. Restraint over ornament: hairlines not boxes, space not dividers, one glow per screen, no gradients on text, no emoji, no skulls.

## References (captured locally in `../.design-refs/`, git-ignored)
| Reference | Files | The one move borrowed |
|---|---|---|
| Linear (linear.app) | `.design-refs/linear/mobile-01-hero.png`, `sheet.jpg` | Layered near-black surfaces with 1px hairlines, and a solid light pill as the only primary button (ours is lamp white with ink text). |
| Mercury (mercury.com) | `.design-refs/mercury/mobile-03.png`, `sheet.jpg` | Lists as one sheet with hairline-separated rows instead of a stack of floating grey cards. Calm, roomy line height. |
| Teenage Engineering OP-1 (teenage.engineering) | `.design-refs/teenage/mobile-01-hero.png`, `sheet.jpg` | The tiny boxed label set beside a name ("OP-1 [field]"): our verdict becomes a small tag next to the token symbol. |
| Nothing (nothing.tech) | `.design-refs/nothing/mobile-01-hero.png`, `sheet.jpg` | Mono uppercase micro-labels for metadata, with sentence-case content underneath. Used only for labels and section meta. |
| Family wallet (family.co) | `.design-refs/family/mobile-03.png`, `sheet.jpg` | Status rows with a coloured dot (submitted/pending/completed): our transaction and receipt lines carry a green or red dot. |
| Our own film (`video/qa/sheet_01..04.jpg`) | | Manila toe tag with a punched hole and mono type; the lamp cone falling on the one thing that matters (hero glow). |

Scouting note: the Awwwards finance gallery (`.design-refs/awwwards-fin/`) was used for survey only; its winners skew light-theme marketing pages, so the moves above come from product-grade dark UIs and our film.

## Tokens (source of truth: `constants/app-styles.ts`)

### Colour
Contrast measured with WCAG 2 formula. Text colours all pass 4.5:1 on `bg`, `card` and `raised`.

| Token | Hex | Use | on bg / card / raised |
|---|---|---|---|
| `bg` | `#07090C` | Room black. Screen background. | |
| `card` | `#0E1217` | Sheet / card surface. | |
| `raised` | `#151A21` | Pressed rows, recessed detail panels, inputs. | |
| `border` | `#1E252E` | Hairlines between rows, card edges. | |
| `borderStrong` | `#2C3541` | Secondary button outline, checkbox off. | |
| `text` | `#ECEEF0` | Primary text. | 17.1 / 16.2 / 15.0 |
| `muted` | `#939DA8` | Secondary text, captions. | 7.2 / 6.8 / 6.4 |
| `steel` | `#AEB7C0` | Mono labels, icons, BURN-neutral facts. | 9.8 / 9.3 / 8.6 |
| `lamp` | `#F4E9CF` | Primary button fill, neutral hero number, links. | 16.5 / 15.6 / 14.5 |
| `danger` (loss) | `#FF6E61` | Loss numbers, BURN, errors. | 7.3 / 6.9 / 6.4 |
| `success` (profit) | `#4FD99A` | Profit, SOL back, success status. | 11.1 / 10.5 / 9.8 |
| `warn` (sell) | `#F2B04C` | SELL verdict, banners. | 10.5 / 9.9 / 9.2 |
| `review` | `#8DB4DE` | REVIEW verdict (cold: needs examination). | 9.2 / 8.7 / 8.1 |
| `tag` | `#E6D9B8` | Manila toe-tag fill (verdict chips, receipts). | |
| `tagInk` | `#1B1813` | Text on tag (12.6:1) and on lamp (15.6:1). | |
| `dangerFill` | `#C8372B` | Destructive button fill; white text 5.2:1. | |
| `accent` | = `lamp` | Kept for old call sites: "the action colour". | |
| `brand` | = `lamp` | Kept for old call sites. No more cyan. | |

Verdicts: BURN `danger`, SELL `warn`, REVIEW `review`, KEEP `success`. Red never means anything but loss or burn.

### Type
Two OFL families bundled in `assets/fonts`, loaded in `app/_layout.tsx` with `useFonts`; if loading fails the app still renders in the system font.
- **Instrument Sans** (400/500/600/700): UI and display.
- **IBM Plex Mono** (400/500/600): numbers, labels, tags, addresses, signatures.
Custom families carry their weight in the family name, so styles never set `fontWeight` (avoids Android faux-bold).

| Style | Family | Size / line | Tracking | Use |
|---|---|---|---|---|
| `display` | Sans SemiBold | 56 / 60 | -2 | The one hero number. Always `numberOfLines={1}` + `adjustsFontSizeToFit`. |
| `title` | Sans SemiBold | 26 / 32 | -0.6 | Screen titles, empty-state headline. |
| `h2` | Sans SemiBold | 17 / 22 | -0.2 | Token symbol, card titles. |
| `body` (`text`) | Sans Regular | 15 / 22 | 0 | Sentences. |
| `small` (`muted`) | Sans Regular | 13 / 19 | 0 | Captions, disclaimers. |
| `label` | Mono Medium | 11 / 14 | 1.2, uppercase | Section meta, field labels, chips. |
| `num` | Mono Medium | 15 / 20 | -0.2, tabular | Values and P&L in rows. |
| `numSmall` | Mono Regular | 12 / 17 | 0 | Addresses, signatures, detail lines. |

### Spacing (4-pt rhythm)
`space = { xxs 4, xs 8, s 12, m 16, l 20, xl 24, xxl 32, xxxl 48 }`. Screen gutter 16; card padding 20; gap between sections 32; gap inside a section 12.

### Radii (by hierarchy)
`tag 3` (toe tags, chips), `s 8` (inputs, checkboxes, detail panels), `m 12` (buttons), `l 20` (cards and sheets), `pill 999` (dots only).

### Elevation
Dark UI depth comes from surface steps plus a 1px top highlight, not big shadows.
- `elevation.card`: border `border`, `borderTopColor #29313B` (brushed-steel edge), no shadow.
- `elevation.hero`: card + radial lamp glow `radial-gradient(ellipse at 50% 0%, rgba(255,236,196,0.10), transparent 70%)` + soft shadow `0 12px 32px rgba(0,0,0,0.45)`.
- `elevation.bar`: sticky action dock, `0 -12px 24px rgba(0,0,0,0.55)` over `bg`.

### Motion
Native press feedback only: pressed state = `raised` background or 0.85 opacity, no travel. Heavy, precise, no bounce. Haptics stay as the app already fires them.

## Components

**Hero card** (report top). `elevation.hero`, padding 20, radius 20. Order: mono `label` kicker line (wallet + network context lives at the bottom), the `display` number (loss red / profit green / lamp neutral), the hero label in `body`, airdrop line in `muted`. A hairline, then the rent line as `h2`-weight sentence with the SOL figure, then the primary or disabled hero button. Then the attribution block: "Estimate from data provided by CoinGecko API and GeckoTerminal" with both names as lamp underlined links, always visible inside the hero. Wallet/network/worth line in `numSmall` steel. Warnings in `muted`.

**Section header.** A row: a 6px verdict-coloured square (the tag hole echo), title in `label` (mono uppercase, `steel`), meta after a `·` in the same label style but verdict colour. Collapsible sections add a right-aligned `+`/`−` glyph and the hint in `muted` below. Min height 48, whole header is the touch target.

**Position row.** Rows live in one sheet per section (`card` surface, radius 20, hairline dividers between rows, no per-row card). Row padding 16, min height 72. Line 1: 36px logo (raised circle with mono initials as fallback), symbol `h2`, verdict chip right, checkbox when selectable. Line 2: name in `muted`. Line 3: "Worth …" in `num` text colour, P&L in `num` loss/profit colour, right aligned. Detail line `numSmall` muted. More/Less: mono `label` in `steel` with ▾/▴, 44dp target. Expanded lines sit in a recessed panel (`raised`, radius 8, padding 12). Selected: `rgba(255,110,97,0.08)` wash + 3px `danger` left rail; checkbox filled `danger` with ink check.

**Verdict chip (toe tag).** Manila `tag` fill, `tagInk` mono 11 uppercase text, radius 3, a 6px punched hole (bg-coloured circle with a verdict-colour ring) on the left. Height ≥ 24, it is never the only carrier of meaning (row label says the verdict).

**Buttons** (min height 52, radius 12, padding 14/20, Sans SemiBold 15):
- Primary: `lamp` fill, `tagInk` text. One per view.
- Secondary (`ghost`): transparent, 1px `borderStrong`, `text` label.
- Destructive (`danger`): `dangerFill`, white label.
- Disabled: same shape, `raised` fill, `muted` label (not a faded purple).
- Busy: spinner in the label colour.

**Sticky action bar.** Docked to the bottom edge, `bg` with a hairline top and `elevation.bar`, padding 16 + 24 bottom; holds one destructive button.

**Banners.** `raised` surface, 3px left rail (`warn` for demo/fallback, `danger` for errors), radius 8, padding 12/14, text in `text` colour; no saturated full-width yellow.

**Status line.** Leading 8px dot (green ok / red error) + `body` text.

**Links.** `lamp` text, underline, `accessibilityRole="link"`.

**Dialogs.** Native `Alert` (system dialog; RN does not allow styling). The app is dark-only (`userInterfaceStyle` should be `dark`) so Android renders dark dialogs; copy keeps Cancel first.

**Empty state.** Centered in a card: `title` in `success`, one `muted` sentence, no illustration.

**Loading.** Skeleton blocks in `card` with `border` hairline (hero 200 tall, three 72-tall rows inside one sheet), the rotating loading line in `muted` under them, `accessibilityLiveRegion="polite"`.

**Receipts / result card.** Result number in `display` green, transaction lines in `numSmall` with a status dot; receipts read as a manila tag strip (`tag` left edge 4px) per entry.

## Accessibility floor
Touch targets ≥ 44dp (buttons 52). Font scale 2.0: big figures shrink to fit on one line; everything else wraps (no fixed heights on text containers). Every Pressable keeps its role, label and state.

## Film overlay (match the app)
- Background `#07090C`, panels `#0E1217` with `#1E252E` hairlines and 20px radius at phone scale.
- Text `#ECEEF0`, secondary `#939DA8`, labels `#AEB7C0`.
- Fonts: Instrument Sans SemiBold for titles (tracking -2% at large sizes), IBM Plex Mono Medium uppercase +10% tracking for labels and every number on a tag or pill.
- Callouts/pills: manila `#E6D9B8` toe tag, ink `#1B1813`, radius 3, punched hole on the left ringed in the verdict colour; mono label on the first line ("PAID", "WORTH", "CAUSE"), the value in mono 600 under it.
- Verdict colours: BURN `#FF6E61`, SELL `#F2B04C`, REVIEW `#8DB4DE`, KEEP `#4FD99A`. Action/CTA highlight `#F4E9CF` (lamp). No purple, no cyan.
- Lamp glow: warm `rgba(255,236,196,0.10)` ellipse from the top of the focused element.
