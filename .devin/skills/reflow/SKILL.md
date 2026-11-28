---
name: reflow
description: Make a web app responsive and at home on mobile: layouts on small laptops, tablets and phones, overflow, touch targets, safe areas, input zoom, tap and hover on a phone, Safari bar color, PWA install.
source: https://www.skills.sh/howells/skills/reflow
---

# Reflow

Make a web app work on every screen: how its layouts adapt across sizes, and how a phone's browser treats the page. Leave the desktop layout alone unless it is the cause.

## Core Rules

- **Fix the cause of overflow, never hide it on an ancestor.** Usually a flex or grid child missing `min-w-0`, or a wide strip/table needing its own scroll wrapper.
- **Phones get one column.** Side panels go behind a disclosure, sheet or tab; never shrink columns until they are unreadable.
- **Strip chrome as the screen shrinks.** Decorative borders, nested panels and wrappers that earned their place at desktop go. The phone layout should feel designed for the phone, not a desktop with pieces removed.
- **Break where the content breaks**, not at device names.
- **Ask the platform, never sniff.** Use `(hover: hover)`, `(pointer: fine)`, `pointer-coarse:`, `env()`, and `dvh`. Do not sniff user agent or `ontouchstart`.
- **CSS or a meta tag before JavaScript.**
- **Apply a fix only where its reason applies.** `user-select: none` on controls is correct; on body text it is a defect.

## Key Patterns (Tailwind v4)

- Coarse-pointer touch target sizing: `min-h-11 pointer-fine:min-h-8` (44px minimum on coarse pointers, compact on mouse).
- Expanded invisible hit area for small visual icons: `<span className="absolute top-1/2 left-1/2 size-[max(100%,2.75rem)] -translate-1/2 pointer-fine:hidden" aria-hidden="true" />`.
- Inputs: `text-base` (16px) at every width on `input`, `textarea`, `select` to prevent iOS Safari focus zoom.
- Dynamic viewport: `min-h-dvh`, `max-h-[85dvh]`, never `100vh` / `h-screen`.
- Safe areas: `viewport-fit=cover` + `env(safe-area-inset-top/bottom/left/right)` on fixed/sticky edge containers.
- Safari bar color strips: `.edge-top` and `.edge-bottom` fixed 5px strips + safe-area fade synced with `--edge-top`, `--edge-bottom`, and `<meta name="theme-color">`.
- Text inflation prevention: `-webkit-text-size-adjust: 100%` on `html`.
- Overscroll: `overscroll-behavior: none` on `html`, `overscroll-behavior: contain` on scrollable sheets/regions.
- Installed app / PWA: `manifest.webmanifest` with `display: standalone`, matching theme/background colors, and iOS meta tags.
