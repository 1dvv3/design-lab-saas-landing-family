# Berthline — the working board

One fictional marina product, one committed style: the page is not about the
board, it is the board. Berthline v2 opens mid-shift at the fictional Saltwick
Marina with a berth clash to resolve, and the visitor works a Saturday —
place SV Kittiwake, approve a fuel-dock roster swap, bring MV Corella in over
the B3 sill on the tide, close the Sunday invoice run. Every sales fact
arrives as the consequence of an action. Below the board sits one plain
rate-card sheet: plans, capability index, notes, trial row.

Live: https://1dvv3.github.io/design-lab-saas-landing-family/

The company, marina, boats, people and prices are invented for this design
lab and labelled as sample data on the page. v1 (five skins of one landing
page) is preserved in the `v1` git tag; v2 deleted the skins, the hero, the
feature stack, the pricing cards, the testimonial grid and the FAQ accordion.

## How it works

- `index.html` — app chrome, board shell, rate-card sheet, trial row, and a
  no-JS fallback that states the board as a document (same facts as the
  engine: Marlin in B8 to 11:30, B6 hold to Tuesday, B10 the only berth that
  fits Kittiwake).
- `css/board.css` — the one style. Harbour green / bone chart paper, Familjen
  Grotesk, JetBrains Mono rationed to data (times, depths, money). Square
  geometry, hairlines, no labels that carry no information.
- `js/board.js` — task state machine (clash → roster → tide → invoice →
  complete), validation engine with reasons in words and numbers, and the
  pier plan drawn to scale: 13 plan units per metre shared by berths, hulls
  and the metre rule. Desktop plan is 1000×494; at ≤760px the same design
  space transposes (494×1000), spine vertical, labels upright, north to the
  left. `window.Berthline` exposes `state()`, `reset()`, `checkBerth()`,
  `checkTideSlot()` and `rateCard()` for testing. DOM hooks are documented
  in `js/CONTRACTS.md`.
- Motion is hand-rolled FLIP + WAAPI — hull moves with a slight settle,
  logbook entries land, the clock rolls on task completion, rejected picks
  shake 3px, invoice rows arrive in sequence. No animation library: GSAP
  Flip was dropped in favour of the WAAPI path, which produces the same
  transform interpolation with two fewer CDN requests and no unverified
  code path. `prefers-reduced-motion` gets instant state changes with the
  same information.
- Berth labels are two-part: the state word always shows (free / hold /
  occupant name); the sub-line (departure, hold detail) drops on narrow
  screens, where it lives in the aria-label and the reason line instead.
  At 390px every berth button measures ≥44px tall from the plan geometry
  itself (47px in practice); at 320px a `min-height: 44px` tap floor extends
  the tap area a few px past the drawn berth rather than shrinking the
  target — the drawn plan stays to scale.
- Pricing is a rate card, not tier cards: berth-count bands, monthly and
  yearly side by side, flat over 200, plus a receipt line that prices your
  marina as you type. The trial form keeps v1's honest behaviour — inline
  errors that name the problem, success that admits nothing was sent.

## Run it

No build step. Open `index.html` from disk, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/
```

The only external dependency is Google Fonts (Familjen Grotesk, JetBrains
Mono). Without network the page falls back to system fonts and stays fully
usable; without JavaScript the board reads as a document and the sheet —
plans, notes, trial — is complete.

The OG image (`assets/og-board.png`, 1200×630) is a crop of the working
board from a 1440×900 screenshot of the first screen.

## Size

Measured 31 Dec 2026: HTML 13.9 KB, CSS 17.5 KB, JS 34.7 KB, favicon 0.3 KB
— about 66 KB raw, 21 KB gzipped, no hero image, no JS libraries. Animation
is transform and opacity only.

## Accessibility notes

Berths are real buttons in B1–B12 tab order with arrow-key movement; focus
moves to the new task sentence on completion and is restored after
selection re-renders. Rejection reasons and logbook entries are announced
(`aria-live`). State is written in words on every berth, never colour alone.
Skip link to plans; pricing is never gated behind the demo. See `DESIGN.md`
for the system and its rules.
