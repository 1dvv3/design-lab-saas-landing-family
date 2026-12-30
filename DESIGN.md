---
name: Berthline — the working board
description: One fictional marina product, one style. The page is a working Saturday on the marina board, not a landing page about one. Harbour green acts, signal red rejects, tide blue-grey is depth data only.
colors:
  paper: "#f4f1e8"
  bone: "#faf7f0"
  ink: "#1c2b26"
  muted: "#46584e"
  water: "#dce8e2"
  harbour: "#0e6b5c"
  harbour-dark: "#12332c"
  signal: "#a92e24"
  tide: "#47647e"
typography:
  task: { fontFamily: "Familjen Grotesk", fontSize: "clamp(25px, 2.2vw, 30px)", fontWeight: 600, lineHeight: 1.15 }
  body: { fontFamily: "Familjen Grotesk", fontSize: "16px", lineHeight: 1.45 }
  data: { fontFamily: "JetBrains Mono", fontSize: "12.5px", note: "times, depths, money only" }
rounded: { max: "3px" }
components:
  slab: { backgroundColor: "{colors.harbour}", textColor: "{colors.bone}", minHeight: "92px", note: "one decision per screen; disabled slab is the instruction bar" }
  berth: { note: "button over the drawn plan, state in words, geometry to scale" }
---

# Berthline design system (v2)

## Overview
Operate mode. There is no hero, no feature stack, no pricing cards: the
first screen is the product mid-shift — pier plan drawn to scale, task rail,
logbook, one slab carrying the current decision — and the only other surface
is a rate-card sheet below it, set like a document the app printed. The
clock advances when the visitor acts, never on scroll. If a screenshot could
be mistaken for a landing page, it has failed.

## Colour
Chart and water. Paper `#f4f1e8`, bone `#faf7f0` for the rail, water
`#dce8e2` flat with hairline depth contours and charted soundings. Each
state colour has one job and a prohibition: harbour green `#0e6b5c` is
action / resolved / fits, never decoration; signal red `#a92e24` is clash
and rejection reasons only, never brand; tide blue-grey `#47647e` is depth
data only. The maintenance hold is a chart hatch, not a colour wash. No
gradients, no glass, no glow, no theme alternation — one light chart surface
throughout. Muted `#46584e` on paper clears 4.5:1.

## Typography
Familjen Grotesk carries everything; JetBrains Mono is rationed to real data
(clock, tide, depths, money, logbook times). Product scale, no display type:
the task sentence at ~30px is the largest text on the page, hierarchy comes
from position, weight and the plan itself. Sentence case everywhere;
uppercase only for berth codes and chart lettering (PIER B, FAIRWAY, N).
Stage titles name artefacts ("Friday board, Pier B", "Tide table, B3 sill"),
not features. No eyebrow labels, tags or chips anywhere; sheet headings are
nouns (Plans, Notes) with no small note under them.

## Layout
App shell, then one sheet. Chrome bar: wordmark, one plain descriptor line,
clock, tide state, Plans / Start a trial. The plan owns the width; the
384px rail holds task, options, reason, logbook and the slab pinned to its
foot. On desktop the rail is a fixed working height (720px cap) with the
logbook scrolling inside, so the slab never leaves; Plans peeks at the foot
of a 900px viewport. The sheet is a 1020px ruled document: rate-card table
(monthly and yearly side by side, no toggle, no featured tier), a receipt
line that prices your berth count, capability rows, Notes as plain text,
one trial row, one-line footer with the fictional disclosure.

## The plan
Drawn like a plan, not a card grid. 13 units per metre shared by berth
lengths, hull lengths and the metre rule, so a too-short berth looks too
short before it is clicked. Timber spine with plank hairlines, fuel dock
and office at their real ends, occupant hulls moored bow-out, depth contours
around the shallow fingers (B3, B5), soundings in open water, north point.
Berth state is written on the berth in two parts — state word always,
departure/hold sub-line on wide screens only — over a paper halo so labels
stay legible over hull outlines. Mobile transposes the same design space:
spine vertical, berths as left/right fingers, fairway down the right,
labels upright, north to the left; the rail becomes a bottom sheet with the
slab sticky above the home indicator. Berth tap targets come from the
geometry (47px tall at 390px); the 44px CSS floor only bites at 320px,
where it extends the tap area past the drawn berth rather than breaking the
plan's scale.

## Motion
State change is the animation. Hulls FLIP from fairway to berth over 720ms
with a slight settle past centre; the tide gauge rises to the chosen slot;
invoice rows land in sequence; logbook entries fade up; the clock rolls when
a task completes; a rejected pick shakes 3px and states its reason; the
slab cross-fades when its decision changes. One ease family
(`cubic-bezier(.25,.74,.22,.99)`), transform and opacity only, no
reveal-on-scroll, no smooth-scroll, no pinning. Hand-rolled WAAPI — no
animation library. `prefers-reduced-motion` teleports hulls and swaps text
instantly, same information.

## Do's and don'ts
Do keep one slab, one decision, per screen. Do put numbers inside the
sentence they support ("09:00 gives 2.3 m over the B3 sill"). Do let wrong
picks teach — rejection reasons are the product explaining itself. Don't add
a hero, slogan headings, labels/tags/chips, tier cards, quote grids, FAQ
accordions, or a second style. Don't gate pricing behind the demo. Don't
break the plan's scale for tidiness; fix the label instead.

## Known gaps
The board is a scripted Saturday, not a live marina: four tasks, one pier,
sample figures that reconcile because the other invoices are seeded. The
trial form sends nothing and says so. Fonts need network for exact type,
with system fallbacks otherwise.
