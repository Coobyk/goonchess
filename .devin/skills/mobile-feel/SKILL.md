---
name: mobile-feel
description: Make a web interface feel native on a phone. Touch targets, dynamic viewport height, safe areas, tap highlight and sticky hover, input zoom, touch-action and overscroll, sheets and bottom bars in the thumb zone, the on-screen keyboard, momentum and pull-to-refresh conflicts, and performance on a mid-range device.
source: https://www.skills.sh/paragonhq/stealth-skills/mobile-feel
---

# mobile-feel

A phone is not a small desktop. The pointer is a thumb, the viewport moves, the keyboard eats half the screen, and every mistake is felt in the hand.

## Targets

- 44x44px minimum for anything tappable, even if it draws at 20px. Extend the hit area with padding or a pseudo-element, not by making the icon bigger.
- 8px minimum between adjacent targets.
- Primary actions in the bottom third of the screen, where a thumb rests. Destructive actions away from it.
- Rows are the target, not the text inside them.

## Viewport

- `100dvh`, never `100vh`. `vh` includes the browser chrome; `dvh` is what is actually visible. Use `svh` for things that must not resize when the chrome hides.
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. `viewport-fit=cover` unlocks safe-area insets. Never `user-scalable=no` or `maximum-scale=1`.
- Safe areas on every fixed or sticky edge element:
  - `.bottom-bar { padding-bottom: max(12px, env(safe-area-inset-bottom)); }`
  - `.top-bar { padding-top: env(safe-area-inset-top); }`

## Touch behaviour

- `* { -webkit-tap-highlight-color: transparent; }`
- `button, a, [role="button"] { touch-action: manipulation; }`
- `.drag-handle { touch-action: none; }` (only on drag handles / interactive canvases)
- `.scroll-region { overscroll-behavior: contain; }`
- Replace removed tap highlight with your own `:active` state so taps feel responsive.
- Gate hover styles with `@media (hover: hover)` (Tailwind v4 `hover:` does this automatically).
- Long-press callout & text selection disabled on controls only (`user-select: none; -webkit-touch-callout: none;`), never on body content.

## Inputs

- Font size 16px (`text-base`) or larger on inputs/textareas/selects at every width so iOS Safari does not auto-zoom on focus.
- Set `inputMode`, `autoComplete`, `autoCapitalize="none"`, `enterKeyHint` appropriately.
- Keep focused inputs visible above the keyboard.

## Sheets & Dialogs

- Bottom sheets are the phone's dialog: drag to dismiss following the finger 1:1, release past ~35% or with downward velocity dismisses, backdrop opacity tracks drag, 36x5px grabber pill at top, body scroll locked, `overscroll-behavior: contain`.
- Full-screen / modal dialogs on a phone slide up from the bottom; on desktop they fade in centered.

## Bottom Navigation

- 3-5 items, icon and label, 49-56px tall plus safe area.
- Active item in foreground; others muted. Tapping active item scrolls to top.

## Scroll & Feedback

- One scrolling region per screen where possible; avoid nested scroll traps.
- Horizontal carousels/strips: `scroll-snap-type: x proximity/mandatory` with clear overflow affordance.
- Sticky mobile headers under 56px.
- Press states larger/clearer on touch (`active:scale-[0.97]` or active fill).
- Toasts at bottom-center above the bottom navigation bar on mobile.

## Layout at 375px

- Side gutters 12-16px (edge-to-edge only for full-bleed canvases like a chess board).
- One column. Strip redundant nested card chrome on phones.
- Truncate less; wrap where clarity matters.
