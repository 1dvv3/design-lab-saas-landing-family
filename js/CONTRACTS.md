# Berthline v2 — board contract

`js/board.js` owns the engine: task state machine, validation, pier-plan
rendering, logbook, slab. `index.html` + `css/board.css` own chrome, sheet
and styling of the hooks below. Dynamic operational copy (task sentences,
rejection reasons, logbook) lives in board.js `TASKS`/`BERTHS` — wording
edits there are fine, keep numbers consistent with data and with the no-JS
fallback in `index.html`.

## Scripts
```html
<script src="js/board.js"></script>
```
No libraries. Motion is hand-rolled FLIP + WAAPI; GSAP Flip was dropped
(same transform interpolation, fewer CDN requests, no unverified path).
`prefers-reduced-motion` = instant correct state. Auto-inits on
DOMContentLoaded if `#pier-plan` exists. `window.Berthline` exposes
`state()`, `reset()`, `checkBerth(boatId, berthId)`,
`checkTideSlot(slot)`, `rateCard(berths)`.

## DOM ids the page provides
| id | element | notes |
|---|---|---|
| `board-clock` | any | JS writes e.g. `Fri 21:04`; advances on task completion only |
| `board-tide` | any | JS writes tide state text |
| `pier-plan` | div, position:relative | JS renders SVG plan + berth buttons + hulls + tide gauge inside, replacing the no-JS fallback. Sets aspect-ratio inline: 1000/494 desktop, 494/1000 at ≤760px (plan transposes, labels upright, north left) |
| `task-title` | h2 | artefact-named stage title, JS writes |
| `task-sentence` | h1 | largest text on page; `tabindex="-1"`, JS focuses it on task change |
| `task-body` | div | JS renders roster options / tide slots / invoice rows / reset |
| `task-reason` | p | rejection/selection reason, `aria-live="polite"` in markup |
| `logbook` | ol | `aria-live="polite"`; JS appends `li.log-entry` (time + text) |
| `slab-action` | button | the one slab; JS sets label + `data-foot`, disabled state. Foot styled via `::after{content:attr(data-foot)}` |
| `plans` | section | complete-state slab scrolls here |
| `board-reset` | button | optional; ship it `hidden`, JS unhides and wires it (no dead control without JS) |

## Classes / attributes JS emits (style these)
- `body[data-board-state]` = `clash|roster|tide|invoice|complete`
- `.berth-btn[data-berth][data-state]` real `<button>`s, inline % geometry,
  `z-index` above hulls so labels stay readable. States:
  `free|occupied|hold|suggested|selected|rejected|placed`.
  Inner: `<b>B10</b><span class="berth-state">free</span>` plus optional
  `<span class="berth-sub">to 11:30</span>` — state word always shows, the
  sub-line is hidden by CSS on narrow screens (detail stays in aria-label).
  Enabled only during the clash task; disabled berths stay readable.
- `.option-btn[data-option][data-state=selected|rejected]` roster/tide
  choices in `#task-body` (`<b>` name/time + `<span>` note)
- `.invoice-row`, `.invoice-total`, `.hull` / `.hull-placed` (moving boat,
  inline geometry; placed hulls hide their name tag, the berth label
  carries it), `.tide-gauge` + `.tide-gauge-fill` + `.tide-gauge-readout`
  (CSS owns gauge size/position), `.log-entry`, `.reset-btn`
- CSS vars read by the SVG plan with fallbacks: `--ink --paper --water
  --green --red --tide --timber`, defined on `:root`.

## Geometry
13 plan units per metre (`M`), shared by berth lengths, hull lengths and
the metre rule. Desktop design space 1000×494: spine y 172–204, north
berths above, south below, fairway 378–454, rule underneath. Mobile
transposes the same space. At 390px berth buttons measure 47px tall from
geometry alone; CSS `min-height: 44px` is a tap floor that only extends
the tap area at ~320px — the drawn berth never breaks scale.

## Behaviour guarantees
- Clock advances on completion, never scroll. Wrong picks never advance;
  they shake 3px and write a one-sentence reason with numbers.
- Tap-to-place everywhere; no drag, no hover-only info. Berths tab in
  B1–B12 order, arrow keys move between them, focus is restored after the
  selection re-render and moves to `#task-sentence` on task change.
- Kittiwake needs power AND water: B10 is the only berth that fits (B12
  rejects on water, B5 on draft, B3 on power, B6 hold to Tuesday, B8 clash
  with Marlin to 11:30). Keep the no-JS fallback stating exactly this.
- Invoice rows generate from the visitor's actual placement and slot;
  total always reconciles to $4,812 / 0 unmatched after closing.
- `rateCard(berths)` → `{band, monthly, yearly, flat}`: ≤40 $49/$490,
  41–120 $99/$990, 121–200 $179/$1,790, >200 flat $179/$1,790. The sheet
  table is static; JS only fills `[data-rate-output]` from a
  `[data-rate-input]` if present.
- `#pier-plan` container must be `min-width:0; width:100%` in its grid
  cell or the plan's intrinsic size overflows the rail.
