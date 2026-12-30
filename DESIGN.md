---
name: Berthline SaaS landing family
description: One fictional marina operations product, five skins. Accent job is primary action, focus ring and live-state marks only. Display type is huge and light in the default skin, never bold by reflex.
colors:
  clean-canvas: "#faf7f0"
  clean-alt: "#12332c"
  clean-ink: "#1d2a26"
  clean-muted: "#4f6058"
  clean-primary: "#0e6b5c"
  enterprise-canvas: "#ffffff"
  enterprise-alt: "#0f2a4a"
  enterprise-primary: "#1b5fc1"
  playful-canvas: "#fff3c9"
  playful-alt: "#ff9fd6"
  playful-primary: "#0033cc"
  dark-canvas: "#0a0b0d"
  dark-alt: "#101216"
  dark-primary: "#2fbf8f"
  editorial-canvas: "#f7f3ea"
  editorial-alt: "#171512"
  editorial-primary: "#b3352b"
typography:
  display: { fontFamily: "Inter Tight", fontSize: "clamp(3rem, 8vw, 7.5rem)", fontWeight: 300, lineHeight: 0.98, letterSpacing: "-0.035em" }
  section: { fontFamily: "Inter Tight", fontSize: "clamp(2rem, 4.5vw, 3.5rem)", fontWeight: 400, lineHeight: 1.05, letterSpacing: "-0.025em" }
  body: { fontFamily: "Inter Tight", fontSize: "1.0625rem", fontWeight: 400, lineHeight: 1.55 }
  label: { fontFamily: "IBM Plex Mono", fontSize: "0.8125rem", fontWeight: 500, letterSpacing: "0.06em" }
rounded: { clean: "14px", enterprise: "8px", playful: "28px", dark: "10px", editorial: "0px" }
spacing: [4, 8, 12, 16, 24, 32, 48, 64, 96]
components:
  slab-cta: { backgroundColor: "{colors.clean-primary}", textColor: "#ffffff", rounded: "{rounded.clean}", minHeight: "132px" }
  section: { backgroundColor: "var(--t-bg)", textColor: "var(--t-text)" }
---

# Berthline design system

## Overview
Persuade mode. One product, one board metaphor: berths in rows, days across, conflicts marked where they happen. The page is quiet around three signature moves borrowed from the discovermarket analysis in the design lab playbook: bottom anchored hero with oversized slab CTAs (label top left, arrow bottom right), theme token section alternation, and a sticky how it works stage whose visual swaps as steps scroll past. Variants re-skin tokens only. Structure, copy and components do not change, which is the point of the family.

## Colors
Semantic roles only in components: `--t-bg`, `--t-surface`, `--t-heading`, `--t-text`, `--t-muted`, `--t-line`, `--t-primary`, `--t-on-primary`, `--t-accent`. A section with `.theme-alt` remaps the whole `--t-*` set, so alternation is a token swap, not per component overrides. Each variant defines a base set and an alt set. The accent has one job: primary action, focus ring, and live state marks on the berth board. It is never a section background in the default skins, never body text, never decoration. Playful is the deliberate exception: colour fields are the system there, per the tacky exemption.

Muted text pairings were chosen to clear 4.5:1 on their canvas: clean `#4f6058` on `#faf7f0`, enterprise `#42566b` on `#ffffff`, dark `#a7adb8` on `#0a0b0d`, editorial `#5d5648` on `#f7f3ea`, playful ink `#1a1a2e` on pastel fields.

## Typography
Inter Tight carries the default, enterprise and dark skins, light at display size (300) with 500 body emphasis. That weight inversion is the signature: resist 700 in display. Editorial swaps display and body to Newsreader with Archivo style mono folios replaced by IBM Plex Mono labels. Playful swaps display to Bricolage Grotesque 800 uppercase. IBM Plex Mono is used only for data: berth codes, times, prices in tables, counters. Type ratio 1.25 for section text, with a deliberate jump to poster display in the hero. Body floor 16px, labels 13px minimum and never load bearing.

## Layout
Content max 1280px, gutter `clamp(20px, 4vw, 48px)` shared by nav, hero and footer edges. Hero is bottom anchored: headline and slab CTAs sit at the foot of a full height dark section, berth board panel above them. Sections alternate theme tokens. Feature explanation pairs with a board visual, then hairline rows, not an icon card grid. Whitespace philosophy: space first, hairline second, surface lift third, shadow almost never.

## Elevation and depth
Hairlines and surface steps carry depth. One soft shadow under the berth board panel and pricing featured tier, offset and tinted. Playful uses hard offset shadows on purpose. No glow, no glass decoration, no gradient text in default skins.

## Shapes
One radius geometry per variant, tokenised as `--radius`: clean 14px, enterprise 8px, dark 10px, editorial 0, playful 28px with pill buttons. Slab CTAs keep the variant radius so the family reads as one system re-skinned.

## Components
Slab CTA: grid column width block, minimum 132px tall, label top left, arrow bottom right, press scale 0.99, hover shifts arrow 4px. Berth board: authored HTML grid of berth cells with state classes (free, booked, hold, conflict), legend in words beside it, never colour alone. Pricing toggle: two state switch, prices and billing note update in place, yearly shows per month equivalent. FAQ: native details elements, one open at a time via script enhancement, works without script. Lead form: two steps, marina size then email, inline error naming the problem, success state replaces the form. Variant switcher: plain links to each generated page, current variant marked with aria-current.

## Do's and don'ts
Do keep one filled primary action per band. Do put numbers inside the sentence they support. Do label the product as fictional in the variant bar and footer. Don't add ticker strips, stamps or shouty copy outside the playful skin. Don't use gradient text, purple blue gradients, glow neumorphism, icon tile card grids, stat strips, or eyebrow labels above headings. Don't hard code colour in components; add a token. Don't animate width, height or top; transform and opacity only.

## Responsive behavior
Below 860px the hero stacks with the board first and slab CTAs full width. Sticky how it works keeps the visual pinned under the header at reduced height while steps scroll. Nav collapses to a menu button with a full width panel, targets at least 44px. No horizontal overflow at 320px; board grid scrolls inside its own panel on very small screens rather than pushing the page.

## Known gaps
The berth board is a static authored mock, not live data. The lead form has no backend and says so on success. OG cards are generated PNGs with system fonts, close in spirit to each skin rather than pixel matched to webfonts. Fonts load from Google Fonts, so file protocol use needs network for exact type, with system fallbacks otherwise.
