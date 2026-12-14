# SFX map (Bag Autopsy film)

All files in `audio/sfx/`, 48 kHz stereo, synthesised (`sfx_synth.py kit` + `audio/sfx_custom.py`), nothing licensed.
Times are storyboard approximations; take the real ones from film.json / narration/timeline.json
(`cues_from_film.py` for transitions, then add the one-offs below as scene `"sfx"` entries).
Suggested dB is the cue level for `sfx_synth.py track` (effects stay 6-12 dB under the voice).

| file | event (storyboard) | approx t | align | dB |
|---|---|---|---|---|
| `room_tone.wav` (30 s, loop/extend) | S00 cold room under the drone; can stay very low under S00-S01 | 0:00-0:24 | start | -30 |
| `lamp_click_on.wav` | S00 lamp clicks on over the steel tray (the motif) | 0:01.4 | peak | -8 |
| `tag_flip.wav` | S00 W tag rotates toward camera / match-cut into the W row | ~0:09 | peak | -16 |
| `tag_flip.wav` (or `tick.wav` for the dead ones) | S02 toe tags flip up showing PAID, one per tag in spoken order | 0:27-0:34 | peak | -18 |
| `lamp_pass.wav` | lamp pass S02 -> S03 (whoosh with click + thump at its peak) | 0:36 | peak | -10 |
| `tick.wav` | S03 CoinGecko endpoint pills lighting (one per pill) | n03c/n03d/n03e words | peak | -20 |
| `tags_bin.wav` (2.6 s patter, 17 drops) | S03 n03f: 17 toe tags drop into the steel bin; start it on the first tag frame | ~1:22 | start | -14 |
| `ding_sol.wav` | SOL counter lands 0.0341 (S03) - optional, keep the full one for S04 | ~1:25 | peak | -18 |
| `lamp_pass.wav` | lamp pass S03 -> S04 | 1:28 | peak | -10 |
| `click.wav` | S04 real taps: Connect, authorize, select bags, confirm, SEND (from capture events) | 1:30-2:00 | peak | -18 |
| `ding_sol.wav` | S04 "+0.00150 SOL back" result appears (the single hit) | ~2:00 | peak | -12 |
| `lamp_pass.wav` | lamp pass S04 -> S05 | 2:08 | peak | -10 |
| `stamp_hit.wav` | S05 three steel rules stamped, one per rule, on its words (">5% impact: refused", "missing data: never BURN", "SKR & Genesis Token: never touched") | 2:12-2:21 | peak | -12 |
| `drawer_slide.wav` | S06 each morgue drawer slides out on its word: Phone, Backend, CoinGecko, Jupiter, Solana (5 cues); stop clunk is at 0.95 s | 2:22-2:38 | start | -14 |
| `tick.wav` | S07 recap count-ups land (41, 35, 2, 1, 17), quiet | 2:38-2:48 | peak | -20 |
| `lamp_click_off.wav` | S07 the lamp clicks off over the empty tray: last sound before the end card | ~2:52 | peak | -9 |
| `lamp_whoosh.wav` | spare: the cone sweep without the click (if a pass needs a separate click) | - | peak | -12 |
| `whoosh.wav`, `whoosh_heavy.wav`, `riser.wav`, `hit.wav`, `ping.wav`, `chime.wav`, `shimmer.wav`, `flash.wav` | skill kit spares; `riser` only if a reveal needs one (not planned: the music carries the lifts) | - | - | - |

Not used on purpose: no comedy stings, no cartoon sounds, no gore. The click motif appears only at lamp events.
