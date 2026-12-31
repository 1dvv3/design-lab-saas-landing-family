# Berthline v3 — board contract

`js/board.js` (builder B) owns the engine + physical board: task state
machine, validation, persistent plan DOM, hull drag physics, tide scrub,
mobile camera, sheet-detent drag, logbook, slab. `index.html` +
`css/board.css` (builder C) own chrome, rail/sheet layout and typography.
Dynamic operational copy lives in board.js `TASKS`/`BERTHS` — v2 wording
and numbers frozen; keep the no-JS fallback in `index.html` consistent.

## Scripts
```html
<script src="js/board.js"></script>
```
No libraries. One hand-rolled spring integrator drives hull, camera,
detents, scrub and count-up. board.js injects `<style id="v3-board-style">`
for elements it emits (hulls, gauge, scrub, camera furniture, berth state
hooks), token-driven with fallbacks, appended after board.css.
`prefers-reduced-motion` = instant correct state, drag off (tap parity),
camera cuts. Auto-inits on DOMContentLoaded if `#pier-plan` exists.

## DOM ids the page provides
| id | element | notes |
|---|---|---|
| `board-clock` | any | JS writes e.g. `Fri 21:04`; never blank mid-roll |
| `board-tide` | any | JS writes tide state text |
| `pier-plan` | div, position:relative | JS builds persistent plan inside (replacing no-JS fallback), sets aspect-ratio 1000/494 inline; ≤900px injected CSS sets height `min(54svh,520px)` for the camera stage — override `.pier-plan.v3-ready` height if layout needs |
| `task-sentence` | h1 | `tabindex="-1"`, JS focuses it on task change (preventScroll) |
| `task-body` | div | JS renders roster options / tide scrub + slot buttons / invoice rows / reset |
| `task-reason` | p | reason line, `aria-live="polite"` in markup; updates live during hull drag |
| `logbook` | ol | `aria-live="polite"`; JS appends `li.log-entry` (time + text) |
| `slab-action` | button | JS sets label + `data-foot`, disabled state; foot always rendered |
| `task-rail` + `rail-handle` | aside + button | C owns detent layout via `[data-detent=peek\|half\|full]`; B adds drag physics on the handle (velocity snap, rubber-band; tap click swallowed after a drag so C's tap-cycle still works on tap) |
| `plans` | section | complete-state slab scrolls here |

Layout script hooks B honours: `#manifest-time` / `#plan-data` are C's to
sync from `#board-clock` / `body[data-board-state]`; capability buttons
dispatch `CustomEvent('berthline:replay',{detail:{task}})` — B lands on
that task with earlier tasks completed canonically (B10 placed, Priya,
10:15 arrival). Rate receipt: B fills `[data-rate-output]` from
`[data-rate-input]`; slider/poster/band highlight are C's.

## Classes / attributes JS emits (style these / don't fight these)
- `body[data-board-state]` = `clash|roster|tide|invoice|complete`;
  `body` also gets `--v3-tint` (time-of-day colour) per task.
- Plan internals (B-styled): `.v3-world` (camera transform), `.v3-water`,
  `.v3-tint`, `.v3-waterline`, `.v3-chart`, `.v3-spine`, `.v3-finger`,
  `.v3-plate` (fuel/office), `.v3-pier-strip`, `.tide-gauge` (+`.is-live`
  during tide task, fill/readout/draft mark).
- `.berth-btn[data-berth][data-side][data-state]` real `<button>`s,
  inline % geometry, persistent (never rebuilt). States:
  `free|occupied|hold|suggested|selected|rejected|placed`; transient
  hooks `data-clash`, `data-drag-over=valid|invalid`, `data-flash`,
  `data-grounded`. Inner: `<b>B10</b><span class="berth-state">` +
  `<span class="berth-sub">` + `<span class="v3-berth-meta">12 m` +
  plug/drop glyphs `</span>` (length + services on plan). Enabled only
  during clash; arrow-key nav; focus `preventScroll`.
- `.hull[data-hull]` photo cut-outs, transform-positioned; `.hull-placed`
  hides `.hull-name`; `.hull-draggable` on Kittiwake during clash
  (pointer drag, `touch-action:none` on hull only).
- `.option-btn[data-option][data-state=selected|rejected]` roster/tide.
- Tide scrub: `.v3-tide-scrub > .v3-scrub-track > .v3-scrub-handle`
  (`role=slider`, arrows/Home/End step slots) + `.v3-scrub-time` /
  `.v3-scrub-depth` readout. Slot buttons remain as fallback.
- `.invoice-row[data-berth]`, `.invoice-total > .v3-unmatched` +
  `.v3-total-num` (count-up figure), `.log-entry`, `.reset-btn`.

## Events + API
- Dispatches `berthline:hull:drag`, `berthline:hull:hover-berth`
  `{berth, ok}`, `berthline:hull:settle` `{berth, ok}` on `document`.
- `window.Berthline`: `state()`, `reset()`, `replay(task)`,
  `frameTask(task)`, `checkBerth(boatId, berthId)`,
  `checkTideSlot(slot)`, `rateCard(berths)`, `berths`.

## Geometry / behaviour guarantees
13 plan units per metre. Design space 1000×494 at every width; mobile
moves a spring camera (task-framed, pan momentum + rubber-band,
double-tap whole pier) instead of transposing. Kittiwake fits only B10
(B12 water, B5 draft, B3 power, B6 hold, B8 clash). Drag, tap and
keyboard are full equivalents; slab commits. Wrong picks never advance.
Invoice generates from actual placement/slot, total $4,812 / 0 unmatched.
`rateCard`: ≤40 $49/$490, 41–120 $99/$990, 121–200 $179/$1,790,
>200 flat $179/$1,790. Imagery in `assets/` (generated, WebP):
water-plate, boat-* cut-outs, pontoon-strip, fuel-dock, office-roof,
saltwick-dawn, detail-{board,roster,tide,invoice}.
