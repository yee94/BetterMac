# BetterMac Design System

## 1. Visual Language — Native macOS Liquid Glass

BetterMac is a macOS menu-bar utility that unifies **Window Drag/Resize**, **Mouse Enhancement**, and **Tap-Hold Quick Launcher** inside a single native AppKit shell rendered by NSH.

- **Window canvas**: Transparent macOS window (`transparent: true`, `backdrop: "window"`, hidden title bar `height: 52`) so wallpaper and desktop surfaces breathe subtly behind the shell.
- **Navigation rail**: Dedicated macOS `sidebar` vibrancy (`macos={{ backdrop: { material: "sidebar", blending: "behindWindow" } }}`) separated by a 0.5pt hairline divider.
- **Liquid Glass surfaces**:
  - Primary cards & banners use native Apple Liquid Glass (`glassEffect: "regular"` on macOS 26+/27+, with graceful `backdropFilter: "blur(24px)"` + hairline border fallback on older systems).
  - Interactive pills, modifier keys, and glass action buttons use `glassEffect: "clear interactive"` on macOS 27+ so AppKit supplies native hover/press refraction swells.
  - Grouped setting rows stay legible inside softly tinted translucent cards without glass-on-glass muddiness.
- **Color polarity**: Follows macOS Light and Dark appearance live via `colorScheme()`. Neutral cool slate/graphite tones with crisp system-blue primary accents (`#0A84FF` dark / `#007AFF` light), emerald active status (`#30D158` / `#28CD41`), amber warning (`#FF9F0A`), and crimson danger (`#FF453A`).
- **Typography & density**: Medium desktop pointer density. Continuous rounded corners (`borderCurve: "continuous"`): cards `18pt`, nested rows/segments `12pt`, buttons & modifier keys `10pt`, pills/switches `999pt`.

## 2. Semantic Token Architecture

All UI colors come exclusively from `src/theme/tokens.ts` (`usePalette()`), never hardcoded hex values inside pages or controls.

- Surfaces: `canvasTint`, `sidebarTint`, `cardBg`, `cardBorder`, `rowHover`, `controlBg`, `controlBorder`, `segmentBg`, `segmentActiveBg`
- Text: `textPrimary`, `textSecondary`, `textMuted`, `textOnAccent`
- Accents & Status: `accent`, `accentSoft`, `success`, `successSoft`, `warning`, `warningSoft`, `danger`, `dangerSoft`

## 3. Motion Inventory

| Element / Transition | Trigger | Native Tool | Parameters |
|---|---|---|---|
| Sidebar nav pill | Hover / Press / Selection | `transitionProperty: "background-color, transform, opacity"` | `spring(520, 34)` / `140ms ease-out` |
| GlassSwitch thumb & track | Toggle on/off & active press | `transitionProperty: "transform, background-color"` | `spring(560, 32)` + active horizontal stretch |
| Modifier key chips (`⌃ ⌥ ⇧ ⌘`) | Press & active state toggle | `glassEffect: "clear interactive"` + `transitionProperty: "transform, background-color, border-color"` | `spring(540, 32)`, active `scale(0.95)` |
| GlassButton | Hover / Press | `glassEffect: "clear interactive"` + `transitionProperty: "transform, opacity, background-color"` | `spring(520, 30)`, active `scale(0.97)` |
| GlassSegment option | Switch active tab/mode | `transitionProperty: "background-color, transform"` | `160ms cubic-bezier(0.2, 0.8, 0.2, 1)` |
| Status indicator dot | Engine active / paused | `transitionProperty: "background-color, opacity"` | `200ms ease-out` |
| Section expand/collapse | Turning sub-features on/off | `LayoutAnimation.configureNext` (spring) | `stiffness: 380, damping: 30` |

Reduced motion is respected automatically by AppKit / NSH runtime.
