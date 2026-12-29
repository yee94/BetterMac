import { computed, effect, Image, signal, Text, untracked, View, type ViewStyle } from "nsh";
import { currentWindow } from "nsh/desktop";
import { t } from "../i18n";
import { isDarkMode } from "../theme/tokens";

export type IllustrationName =
  | "hero-workspace"
  | "card-window"
  | "card-mouse"
  | "card-launcher"
  | "window-drag"
  | "window-snap"
  | "window-resize"
  | "window-preview"
  | "window-polish"
  | "mouse-scroll"
  | "mouse-pointer"
  | "mouse-buttons"
  | "launcher-space-hold"
  | "launcher-tap-hold-timeline"
  | "launcher-hud-pan"
  | "general-glass";

export interface IllustrationState {
  // Window control options
  triggerMode?: "drag" | "hover";
  moveEnabled?: boolean;
  snapEnabled?: boolean;
  resizeEnabled?: boolean;
  switcherEnabled?: boolean;
  dockPreviewEnabled?: boolean;
  screenCaptureGranted?: boolean;
  disabled?: boolean;
  moveModifiers?: { ctrl: boolean; cmd: boolean; opt: boolean; shift: boolean };
  resizeModifiers?: { ctrl: boolean; cmd: boolean; opt: boolean; shift: boolean };
  focusOnAction?: boolean;
  ignoreFullscreen?: boolean;
  disableEnhancedUi?: boolean;
  escToCancel?: boolean;
  // Mouse options
  reverseVertical?: boolean;
  reverseHorizontal?: boolean;
  smoothScroll?: boolean;
  smoothPreset?: "crisp" | "balanced" | "silky" | "custom";
  scrollSpeed?: number;
  scrollDurationMs?: number;
  shiftHorizontalScroll?: boolean;
  optionPreciseScroll?: boolean;
  disablePointerAcceleration?: boolean;
  pointerSpeed?: number;
  debounceEnabled?: boolean;
  debounceMs?: number;
  button4Action?: string;
  button5Action?: string;
  middleButtonAction?: string;
  // Launcher options
  leaderKey?: "space" | "capsLock" | "rightOption" | "rightCommand";
  keepTapBehavior?: boolean;
  typingCooldownMs?: number;
  rolloverGraceMs?: number;
  holdDelayMs?: number;
  showHud?: boolean;
  allowSpaceMousePan?: boolean;
  hasGroups?: boolean;
  // General / runtime
  ready?: boolean;
}

export interface FeatureIllustrationProps {
  name: IllustrationName;
  height?: number;
  width?: number | `${number}%`;
  state?: IllustrationState;
  style?: ViewStyle;
}

interface FlatPalette {
  line: string;
  lineSoft: string;
  fill: string;
  fillMuted: string;
  ink: string;
  inkSoft: string;
  accent: string;
  accentFill: string;
  accentLine: string;
  mint: string;
  mintFill: string;
  mintLine: string;
  amber: string;
  amberFill: string;
  amberLine: string;
  rose: string;
  roseFill: string;
  roseLine: string;
}

function flatPalette(dark: boolean): FlatPalette {
  if (dark) {
    return {
      line: "rgba(255, 255, 255, 0.20)",
      lineSoft: "rgba(255, 255, 255, 0.095)",
      fill: "rgba(255, 255, 255, 0.04)",
      fillMuted: "rgba(255, 255, 255, 0.018)",
      ink: "rgba(244, 244, 245, 0.88)",
      inkSoft: "rgba(161, 161, 170, 0.56)",
      accent: "#8BC6FF",
      accentFill: "rgba(52, 146, 255, 0.16)",
      accentLine: "rgba(124, 191, 255, 0.72)",
      mint: "#6BC4A6",
      mintFill: "rgba(107, 196, 166, 0.10)",
      mintLine: "rgba(107, 196, 166, 0.46)",
      amber: "#EAB354",
      amberFill: "rgba(234, 179, 84, 0.11)",
      amberLine: "rgba(234, 179, 84, 0.46)",
      rose: "#E58094",
      roseFill: "rgba(229, 128, 148, 0.11)",
      roseLine: "rgba(229, 128, 148, 0.46)",
    };
  }
  return {
    line: "rgba(24, 24, 27, 0.16)",
    lineSoft: "rgba(24, 24, 27, 0.08)",
    fill: "rgba(255, 255, 255, 0.84)",
    fillMuted: "rgba(24, 24, 27, 0.03)",
    ink: "#27272A",
    inkSoft: "#A1A1AA",
    accent: "#005DBF",
    accentFill: "rgba(0, 122, 255, 0.09)",
    accentLine: "rgba(0, 105, 225, 0.58)",
    mint: "#2F9E77",
    mintFill: "rgba(47, 158, 119, 0.085)",
    mintLine: "rgba(47, 158, 119, 0.44)",
    amber: "#C87D18",
    amberFill: "rgba(200, 125, 24, 0.09)",
    amberLine: "rgba(200, 125, 24, 0.44)",
    rose: "#D45B72",
    roseFill: "rgba(212, 91, 114, 0.085)",
    roseLine: "rgba(212, 91, 114, 0.44)",
  };
}

const FONT_STACK = "Helvetica Neue, Arial, sans-serif";

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function svgDoc(w: number, h: number, body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">${body}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Crisp flat geometric vector glyphs for macOS modifier symbols (no font fallback). */
function vectorKeyGlyph(symbol: string, cx: number, cy: number, size: number, color: string): string | null {
  const s = size / 12;
  const sw = Math.max(1.05, 1.25 * s).toFixed(2);
  if (symbol === "⌃") {
    const dx = 3.7 * s;
    const dy = 2.5 * s;
    return `<path d="M${(cx - dx).toFixed(1)} ${(cy + dy * 0.55).toFixed(1)} L${cx.toFixed(1)} ${(cy - dy * 0.95).toFixed(1)} L${(cx + dx).toFixed(1)} ${(cy + dy * 0.55).toFixed(1)}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (symbol === "⌘") {
    const a = 1.85 * s;
    const o = 4.5 * s;
    const r = 1.32 * s;
    return `<g stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
      <rect x="${(cx - a).toFixed(1)}" y="${(cy - a).toFixed(1)}" width="${(a * 2).toFixed(1)}" height="${(a * 2).toFixed(1)}"/>
      <path d="M${(cx - a).toFixed(1)} ${(cy - a).toFixed(1)} V${(cy - o + r).toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(cx - a - r).toFixed(1)} ${(cy - a).toFixed(1)} Z"/>
      <path d="M${(cx + a).toFixed(1)} ${(cy - a).toFixed(1)} H${(cx + o - r).toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(cx + a).toFixed(1)} ${(cy - a - r).toFixed(1)} Z"/>
      <path d="M${(cx + a).toFixed(1)} ${(cy + a).toFixed(1)} V${(cy + o - r).toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(cx + a + r).toFixed(1)} ${(cy + a).toFixed(1)} Z"/>
      <path d="M${(cx - a).toFixed(1)} ${(cy + a).toFixed(1)} H${(cx - o + r).toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(cx - a).toFixed(1)} ${(cy + a).toFixed(1)} Z"/>
    </g>`;
  }
  if (symbol === "⌥") {
    const x1 = cx - 4.3 * s;
    const x2 = cx - 1.35 * s;
    const x3 = cx + 1.45 * s;
    const x4 = cx + 4.3 * s;
    const yt = cy - 2.5 * s;
    const yb = cy + 2.5 * s;
    return `<path d="M${x1.toFixed(1)} ${yt.toFixed(1)} H${x2.toFixed(1)} L${x3.toFixed(1)} ${yb.toFixed(1)} H${x4.toFixed(1)} M${(cx + 0.8 * s).toFixed(1)} ${yt.toFixed(1)} H${x4.toFixed(1)}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (symbol === "⇧") {
    const topY = cy - 4.2 * s;
    const midY = cy + 0.3 * s;
    const botY = cy + 3.8 * s;
    const wingX = 4.2 * s;
    const stemX = 1.9 * s;
    return `<path d="M${cx.toFixed(1)} ${topY.toFixed(1)} L${(cx + wingX).toFixed(1)} ${midY.toFixed(1)} H${(cx + stemX).toFixed(1)} V${botY.toFixed(1)} H${(cx - stemX).toFixed(1)} V${midY.toFixed(1)} H${(cx - wingX).toFixed(1)} Z" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (symbol === "␣") {
    const dx = 4.5 * s;
    const y0 = cy - 0.5 * s;
    const y1 = cy + 2.1 * s;
    return `<path d="M${(cx - dx).toFixed(1)} ${y0.toFixed(1)} V${y1.toFixed(1)} H${(cx + dx).toFixed(1)} V${y0.toFixed(1)}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (symbol === "⇥") {
    const xL = cx - 4.4 * s;
    const xTip = cx + 1.8 * s;
    const xBar = cx + 4.3 * s;
    const arr = 2.35 * s;
    const barH = 3.0 * s;
    return `<path d="M${xL.toFixed(1)} ${cy.toFixed(1)} H${xTip.toFixed(1)} M${(xTip - arr).toFixed(1)} ${(cy - arr).toFixed(1)} L${xTip.toFixed(1)} ${cy.toFixed(1)} L${(xTip - arr).toFixed(1)} ${(cy + arr).toFixed(1)} M${xBar.toFixed(1)} ${(cy - barH).toFixed(1)} V${(cy + barH).toFixed(1)}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (symbol === "`") {
    return `<path d="M${(cx - 1.6 * s).toFixed(1)} ${(cy - 2.1 * s).toFixed(1)} L${(cx + 1.5 * s).toFixed(1)} ${(cy + 1.4 * s).toFixed(1)}" stroke="${color}" stroke-width="${Math.max(1.25, 1.5 * s).toFixed(2)}" stroke-linecap="round"/>`;
  }
  return null;
}

/** Pure flat editorial keycap — zero drop shadow, zero 3D bevel, zero glow. */
function flatKeycap(
  p: FlatPalette,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  opts?: {
    active?: boolean;
    tone?: "accent" | "mint" | "amber" | "muted";
    radius?: number;
    fontSize?: number;
    barOnly?: boolean;
    dashed?: boolean;
  },
): string {
  const r = opts?.radius ?? 7.5;
  const active = opts?.active ?? false;
  const tone = opts?.tone ?? "accent";
  const fs = opts?.fontSize ?? 11;

  let fill = p.fill;
  let stroke = p.line;
  let color = p.ink;

  if (tone === "muted") {
    fill = p.fillMuted;
    stroke = p.lineSoft;
    color = p.inkSoft;
  } else if (active) {
    if (tone === "mint") {
      fill = p.mintFill;
      stroke = p.mintLine;
      color = p.mint;
    } else if (tone === "amber") {
      fill = p.amberFill;
      stroke = p.amberLine;
      color = p.amber;
    } else {
      fill = p.accentFill;
      stroke = p.accentLine;
      color = p.accent;
    }
  }

  const glyph = label ? vectorKeyGlyph(label, x + w / 2, y + h / 2, fs, color) : null;
  const inner = opts?.barOnly
    ? `<rect x="${(x + w * 0.37).toFixed(1)}" y="${(y + (h - 2) / 2).toFixed(1)}" width="${(w * 0.26).toFixed(1)}" height="2" rx="1" fill="${active ? color : p.inkSoft}" opacity="0.72"/>`
    : glyph
      ? glyph
      : label
        ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + fs * 0.34).toFixed(1)}" text-anchor="middle" font-family="${FONT_STACK}" font-size="${fs}" font-weight="600" letter-spacing="${label.length > 2 ? 0.9 : 0}" fill="${color}">${label}</text>`
        : "";

  const dash = opts?.dashed ? ` stroke-dasharray="3 2.5"` : "";
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.15"${dash}/>${inner}`;
}

/** Render checked modifier keycaps cleanly centered inside a horizontal span. */
function renderModifierCluster(
  p: FlatPalette,
  zoneX: number,
  zoneW: number,
  cy: number,
  mods: { ctrl: boolean; opt: boolean; shift: boolean; cmd: boolean },
  opts?: { active?: boolean; compact?: boolean; tone?: "accent" | "amber" | "muted" },
): string {
  const symbols: string[] = [];
  if (mods.ctrl) symbols.push("⌃");
  if (mods.opt) symbols.push("⌥");
  if (mods.shift) symbols.push("⇧");
  if (mods.cmd) symbols.push("⌘");

  const active = opts?.active ?? true;
  const tone = opts?.tone ?? "accent";

  if (symbols.length === 0) {
    const kw = opts?.compact ? 26 : 36;
    const kh = opts?.compact ? 19 : 28;
    return flatKeycap(p, zoneX + (zoneW - kw) / 2, cy - kh / 2, kw, kh, "—", {
      tone: "muted",
      radius: 6,
      fontSize: 10,
      dashed: true,
    });
  }

  const n = symbols.length;
  const kw = opts?.compact
    ? n <= 2
      ? 22
      : n === 3
        ? 18
        : 15.5
    : n === 1
      ? 40
      : n === 2
        ? 38
        : n === 3
          ? 31
          : 26;
  const kh = opts?.compact ? 19 : n <= 2 ? 34 : n === 3 ? 31 : 28;
  const gap = opts?.compact ? (n <= 2 ? 5 : 3.5) : n <= 2 ? 12 : n === 3 ? 9 : 6.5;
  const totalW = n * kw + (n - 1) * gap;
  const startX = zoneX + (zoneW - totalW) / 2;
  const y = cy - kh / 2;
  const fs = opts?.compact ? (n >= 4 ? 8.5 : 9.5) : n <= 2 ? 13.5 : n === 3 ? 12 : 10.5;
  const radius = opts?.compact ? 5.2 : n <= 2 ? 8.5 : 7;

  let out = "";
  for (let i = 0; i < n; i++) {
    const x = startX + i * (kw + gap);
    out += flatKeycap(p, x, y, kw, kh, symbols[i], {
      active,
      tone: active ? tone : "muted",
      radius,
      fontSize: fs,
    });
    if (i < n - 1 && !opts?.compact) {
      const px = x + kw + gap / 2;
      const arm = n >= 4 ? 2.1 : 2.8;
      out += `<path d="M${(px - arm).toFixed(1)} ${cy.toFixed(1)} H${(px + arm).toFixed(1)} M${px.toFixed(1)} ${(cy - arm).toFixed(1)} V${(cy + arm).toFixed(1)}" stroke="${p.inkSoft}" stroke-width="1.15" stroke-linecap="round"/>`;
    }
  }
  return out;
}

/** Pure flat minimalist window schematic — clean hairline + quiet flat tint. */
function flatWindow(
  p: FlatPalette,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { accent?: boolean; tone?: "accent" | "amber"; radius?: number; chrome?: boolean; bars?: boolean },
): string {
  const r = opts?.radius ?? 10;
  const accent = opts?.accent ?? false;
  const chrome = opts?.chrome !== false;
  const bars = chrome && opts?.bars !== false;
  const tb = Math.min(16, h * 0.24);
  const fill = accent ? (opts?.tone === "amber" ? p.amberFill : p.accentFill) : p.fill;
  const stroke = accent ? (opts?.tone === "amber" ? p.amberLine : p.accentLine) : p.line;

  const chromeParts = chrome
    ? `<line x1="${x}" y1="${y + tb}" x2="${x + w}" y2="${y + tb}" stroke="${p.lineSoft}" stroke-width="1"/>
  <circle cx="${x + 10}" cy="${y + tb / 2}" r="1.65" fill="${p.inkSoft}" opacity="0.55"/>
  <circle cx="${x + 16.5}" cy="${y + tb / 2}" r="1.65" fill="${p.inkSoft}" opacity="0.55"/>
  <circle cx="${x + 23}" cy="${y + tb / 2}" r="1.65" fill="${p.inkSoft}" opacity="0.55"/>`
    : "";

  const barParts = bars
    ? `<rect x="${x + 12}" y="${y + tb + 10}" width="${Math.round(w * 0.30)}" height="3.2" rx="1.6" fill="${p.line}"/>
  <rect x="${x + 12}" y="${y + tb + 18.5}" width="${Math.round(w * 0.48)}" height="2.6" rx="1.3" fill="${p.lineSoft}"/>
  <rect x="${x + 12}" y="${y + tb + 25.5}" width="${Math.round(w * 0.35)}" height="2.6" rx="1.3" fill="${p.lineSoft}"/>`
    : "";

  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
  ${chromeParts}
  ${barParts}`;
}

/** Pure flat minimalist mouse diagram with optional highlighted click zone / side buttons. */
function flatMouse(
  p: FlatPalette,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: {
    wheelColor?: string;
    highlightButton?: "left" | "right" | "middle" | "none";
    highlightColor?: string;
    highlightFill?: string;
    sideTopColor?: string;
    sideBottomColor?: string;
    sideButtons?: boolean;
  },
): string {
  const rx = w / 2;
  const cx = x + w / 2;
  const splitY = y + h * 0.43;
  const wheelW = Math.max(4, w * 0.14);
  const wheelH = Math.max(9.5, h * 0.21);
  const wheelX = cx - wheelW / 2;
  const wheelY = y + h * 0.16;
  const hiColor = opts?.highlightColor ?? p.accent;
  const hiFill = opts?.highlightFill ?? p.accentFill;
  const wheelColor = opts?.highlightButton === "middle" ? hiColor : (opts?.wheelColor ?? p.accent);

  let clickZone = "";
  if (opts?.highlightButton === "left") {
    clickZone = `<path d="M${cx.toFixed(1)} ${y.toFixed(1)} A${rx.toFixed(1)} ${rx.toFixed(1)} 0 0 0 ${x.toFixed(1)} ${(y + rx).toFixed(1)} V${splitY.toFixed(1)} H${cx.toFixed(1)} Z" fill="${hiFill}" stroke="${hiColor}" stroke-width="1.2"/>`;
  } else if (opts?.highlightButton === "right") {
    clickZone = `<path d="M${cx.toFixed(1)} ${y.toFixed(1)} A${rx.toFixed(1)} ${rx.toFixed(1)} 0 0 1 ${(x + w).toFixed(1)} ${(y + rx).toFixed(1)} V${splitY.toFixed(1)} H${cx.toFixed(1)} Z" fill="${hiFill}" stroke="${hiColor}" stroke-width="1.2"/>`;
  } else if (opts?.highlightButton === "middle") {
    clickZone = `<rect x="${(wheelX - 3).toFixed(1)}" y="${(wheelY - 3).toFixed(1)}" width="${(wheelW + 6).toFixed(1)}" height="${(wheelH + 6).toFixed(1)}" rx="${((wheelW + 6) / 2).toFixed(1)}" fill="${hiFill}" stroke="${hiColor}" stroke-width="1"/>`;
  }

  const sideBtns = opts?.sideButtons
    ? `<rect x="${(x - 3.2).toFixed(1)}" y="${(y + h * 0.28).toFixed(1)}" width="3.6" height="${(h * 0.20).toFixed(1)}" rx="1.8" fill="${opts.sideTopColor ?? p.accent}"/>
  <rect x="${(x - 3.2).toFixed(1)}" y="${(y + h * 0.52).toFixed(1)}" width="3.6" height="${(h * 0.20).toFixed(1)}" rx="1.8" fill="${opts.sideBottomColor ?? p.mint}"/>`
    : "";

  return `${sideBtns}
  <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${p.fill}" stroke="${p.line}" stroke-width="1.2"/>
  ${clickZone}
  <line x1="${cx.toFixed(1)}" y1="${y.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${splitY.toFixed(1)}" stroke="${p.lineSoft}" stroke-width="1"/>
  <line x1="${(x + 1).toFixed(1)}" y1="${splitY.toFixed(1)}" x2="${(x + w - 1).toFixed(1)}" y2="${splitY.toFixed(1)}" stroke="${p.lineSoft}" stroke-width="1"/>
  <rect x="${wheelX.toFixed(1)}" y="${wheelY.toFixed(1)}" width="${wheelW.toFixed(1)}" height="${wheelH.toFixed(1)}" rx="${(wheelW / 2).toFixed(1)}" fill="${wheelColor}"/>`;
}

/** Flat hover-glide icon (touchless mode indicator, clearly distinct from mouse click). */
function flatHoverBadge(p: FlatPalette, cx: number, cy: number, color: string, fill: string): string {
  return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13" fill="${fill}" stroke="${color}" stroke-width="1.1" stroke-dasharray="3 2.5"/>
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" stroke="${color}" stroke-width="1.2"/>
  <path d="M${(cx - 8).toFixed(1)} ${(cy - 17).toFixed(1)} H${(cx + 2).toFixed(1)} M${(cx - 1).toFixed(1)} ${(cy - 19.5).toFixed(1)} L${(cx + 2.5).toFixed(1)} ${(cy - 17).toFixed(1)} L${(cx - 1).toFixed(1)} ${(cy - 14.5).toFixed(1)}" stroke="${color}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`;
}

/** Flat minimal precision crosshair indicator. */
function flatReticle(cx: number, cy: number, color: string, fill: string): string {
  return `<circle cx="${cx}" cy="${cy}" r="10.5" fill="${fill}" stroke="${color}" stroke-width="1" stroke-dasharray="2.5 2.5"/>
  <circle cx="${cx}" cy="${cy}" r="2.5" fill="${color}"/>`;
}

/** Minimal geometric glyph for mouse button actions. */
function buttonActionMeta(
  action: string | undefined,
  p: FlatPalette,
  defaultColor: string,
  defaultFill: string,
  defaultLine: string,
): { glyph: (x: number, y: number, c: string) => string; tag: string; color: string; fill: string; line: string; active: boolean } {
  switch (action) {
    case "back":
      return {
        tag: "CMD [",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<path d="M${x + 13} ${y} H${x + 1} M${x + 5.5} ${y - 4} L${x + 1} ${y} L${x + 5.5} ${y + 4}" stroke="${c}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    case "forward":
      return {
        tag: "CMD ]",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<path d="M${x + 1} ${y} H${x + 13} M${x + 8.5} ${y - 4} L${x + 13} ${y} L${x + 8.5} ${y + 4}" stroke="${c}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    case "missionControl":
      return {
        tag: "SPACES",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<rect x="${x}" y="${y - 4.5}" width="5.5" height="4.5" rx="1.2" stroke="${c}" stroke-width="1.15"/><rect x="${x + 7.5}" y="${y - 4.5}" width="6.5" height="4.5" rx="1.2" stroke="${c}" stroke-width="1.15"/><rect x="${x + 3}" y="${y + 1.5}" width="8" height="3.5" rx="1" stroke="${c}" stroke-width="1.1"/>`,
      };
    case "spaceLeft":
      return {
        tag: "DESK L",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<rect x="${x + 6}" y="${y - 4.5}" width="8.5" height="9" rx="1.8" stroke="${c}" stroke-width="1.15"/><path d="M${x + 3.5} ${y - 3} L${x + 0.5} ${y} L${x + 3.5} ${y + 3}" stroke="${c}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    case "spaceRight":
      return {
        tag: "DESK R",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<rect x="${x}" y="${y - 4.5}" width="8.5" height="9" rx="1.8" stroke="${c}" stroke-width="1.15"/><path d="M${x + 11} ${y - 3} L${x + 14} ${y} L${x + 11} ${y + 3}" stroke="${c}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    case "appExpose":
      return {
        tag: "EXPOSE",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<rect x="${x}" y="${y - 4.5}" width="8.5" height="6.5" rx="1.5" stroke="${c}" stroke-width="1.15"/><rect x="${x + 5.5}" y="${y - 1.5}" width="8.5" height="6.5" rx="1.5" fill="${defaultFill}" stroke="${c}" stroke-width="1.15"/>`,
      };
    case "showDesktop":
      return {
        tag: "DESKTOP",
        color: defaultColor,
        fill: defaultFill,
        line: defaultLine,
        active: true,
        glyph: (x, y, c) =>
          `<path d="M${x + 4} ${y - 4.5} H${x + 0.5} V${y - 1} M${x + 10.5} ${y - 4.5} H${x + 14} V${y - 1} M${x + 4} ${y + 4.5} H${x + 0.5} V${y + 1} M${x + 10.5} ${y + 4.5} H${x + 14} V${y + 1}" stroke="${c}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    case "disabled":
      return {
        tag: "OFF",
        color: p.rose,
        fill: p.roseFill,
        line: p.roseLine,
        active: true,
        glyph: (x, y, c) =>
          `<circle cx="${x + 7}" cy="${y}" r="5" stroke="${c}" stroke-width="1.2"/><line x1="${x + 3.5}" y1="${y - 3.5}" x2="${x + 10.5}" y2="${y + 3.5}" stroke="${c}" stroke-width="1.2" stroke-linecap="round"/>`,
      };
    default:
      return {
        tag: "SYS",
        color: p.inkSoft,
        fill: p.fill,
        line: p.line,
        active: false,
        glyph: (x, y, c) =>
          `<circle cx="${x + 7}" cy="${y}" r="2.6" fill="${c}" opacity="0.7"/>`,
      };
  }
}

/** Build curve geometry parameters for smooth scroll presets and custom settings. */
function scrollCurveMetrics(s: IllustrationState) {
  const preset = s.smoothPreset ?? "balanced";
  const dur =
    preset === "crisp"
      ? 160
      : preset === "silky"
        ? 360
        : preset === "balanced"
          ? 250
          : clamp(s.scrollDurationMs ?? 250, 100, 500);
  const speed =
    preset === "crisp"
      ? 1.75
      : preset === "silky"
        ? 2.3
        : preset === "balanced"
          ? 2.0
          : clamp(s.scrollSpeed ?? 2.0, 0.4, 3.5);

  const durNorm = clamp((dur - 100) / 400, 0, 1);
  const spdNorm = clamp((speed - 0.4) / 3.1, 0, 1);

  const startX = 256;
  const endX = 468;
  const baseY = 84;
  // Peak rises higher with speed; tail extends further right with duration.
  const peakY = Math.round(52 - spdNorm * 28); // 24..52
  const peakX = Math.round(startX + 42 + durNorm * 72); // 298..370
  const tailX = Math.round(startX + 112 + durNorm * 100); // 368..468
  const tailY = Math.round(baseY - 12 - durNorm * 18); // 54..72

  const path = `M${startX} ${baseY} C${startX + 18} ${baseY}, ${peakX - 24} ${peakY}, ${peakX} ${peakY} C${peakX + 32} ${peakY}, ${tailX - 26} ${tailY}, ${tailX} ${tailY} L${endX} ${tailY}`;
  const area = `${path} L${endX} ${baseY + 4} L${startX} ${baseY + 4} Z`;

  return { startX, endX, baseY, peakX, peakY, tailX, tailY, path, area, dur, speed, preset };
}

function defaultMods() {
  return { ctrl: true, cmd: true, opt: false, shift: false };
}

function modsKey(m?: { ctrl: boolean; cmd: boolean; opt: boolean; shift: boolean }): string {
  const v = m ?? defaultMods();
  return `${v.ctrl ? 1 : 0}${v.opt ? 1 : 0}${v.shift ? 1 : 0}${v.cmd ? 1 : 0}`;
}

function stateCacheKey(name: IllustrationName, dark: boolean, s: IllustrationState): string {
  const d = dark ? "d" : "l";
  const r = s.ready === false ? "0" : "1";
  switch (name) {
    case "hero-workspace":
      return `${name}:${d}:${r}:${s.triggerMode ?? "drag"}:${s.smoothScroll === false ? 0 : 1}:${s.leaderKey ?? "space"}:${s.hasGroups === false ? 0 : 1}`;
    case "card-window":
      return `${name}:${d}:${r}:${s.triggerMode ?? "drag"}:${modsKey(s.moveModifiers)}`;
    case "card-mouse":
      return `${name}:${d}:${r}:${s.reverseVertical === false ? 0 : 1}:${s.smoothScroll === false ? 0 : 1}:${s.smoothPreset ?? "balanced"}`;
    case "card-launcher":
      return `${name}:${d}:${r}:${s.leaderKey ?? "space"}:${s.hasGroups === false ? 0 : 1}`;
    case "window-drag":
      return `${name}:${d}:${r}:${s.triggerMode ?? "drag"}:${s.moveEnabled === false ? 0 : 1}:${modsKey(s.moveModifiers)}`;
    case "window-snap":
      return `${name}:${d}`;
    case "window-resize":
      return `${name}:${d}:${r}:${s.triggerMode ?? "drag"}:${s.resizeEnabled === false ? 0 : 1}:${modsKey(s.resizeModifiers)}`;
    case "window-preview":
      return `${name}:${d}:${s.switcherEnabled ? 1 : 0}:${s.dockPreviewEnabled ? 1 : 0}:${s.screenCaptureGranted ? 1 : 0}:${s.disabled ? 1 : 0}`;
    case "window-polish":
      return `${name}:${d}:${r}:${s.disableEnhancedUi === false ? 0 : 1}:${s.escToCancel === false ? 0 : 1}`;
    case "mouse-scroll": {
      const spd = Math.round((s.scrollSpeed ?? 2.0) * 20);
      const dur = Math.round((s.scrollDurationMs ?? 250) / 10) * 10;
      return `${name}:${d}:${r}:${s.reverseVertical === false ? 0 : 1}:${s.reverseHorizontal ? 1 : 0}:${s.smoothScroll === false ? 0 : 1}:${s.smoothPreset ?? "balanced"}:${spd}:${dur}:${s.shiftHorizontalScroll === false ? 0 : 1}:${s.optionPreciseScroll === false ? 0 : 1}`;
    }
    case "mouse-pointer": {
      const pspd = Math.round((s.pointerSpeed ?? 1.0) * 20);
      const db = Math.round((s.debounceMs ?? 40) / 5) * 5;
      return `${name}:${d}:${r}:${s.disablePointerAcceleration ? 1 : 0}:${pspd}:${s.debounceEnabled ? 1 : 0}:${db}`;
    }
    case "mouse-buttons":
      return `${name}:${d}:${r}:${s.button4Action ?? "back"}:${s.button5Action ?? "forward"}:${s.middleButtonAction ?? "default"}`;
    case "launcher-space-hold":
      return `${name}:${d}:${r}:${s.leaderKey ?? "space"}:${s.hasGroups === false ? 0 : 1}:${s.keepTapBehavior === false ? 0 : 1}`;
    case "launcher-tap-hold-timeline": {
      const cd = Math.round((s.typingCooldownMs ?? 115) / 10) * 10;
      const rg = Math.round((s.rolloverGraceMs ?? 130) / 10) * 10;
      const hd = Math.round((s.holdDelayMs ?? 170) / 10) * 10;
      return `${name}:${d}:${r}:${s.leaderKey ?? "space"}:${cd}:${rg}:${hd}`;
    }
    case "launcher-hud-pan":
      return `${name}:${d}:${r}:${s.showHud === false ? 0 : 1}:${s.allowSpaceMousePan === false ? 0 : 1}:${s.leaderKey ?? "space"}`;
    case "general-glass":
      return `${name}:${d}:${r}`;
  }
}

function buildArt(name: IllustrationName, dark: boolean, s: IllustrationState): { uri: string; w: number; h: number } {
  const p = flatPalette(dark);
  // Keep feature illustrations independent of permission status.
  const ready = true;
  const primaryColor = p.accent;
  const primaryFill = p.accentFill;
  const primaryLine = p.accentLine;
  const toneKey = "accent" as const;

  switch (name) {
    case "hero-workspace": {
      const w = 276;
      const h = 144;
      const leaderLabel =
        s.leaderKey === "capsLock"
          ? "CAPS"
          : s.leaderKey === "rightOption"
            ? "⌥"
            : s.leaderKey === "rightCommand"
              ? "⌘"
              : "";
      const barOnly = !leaderLabel;
      const smooth = s.smoothScroll !== false;
      const waveSvg = smooth
        ? `<path d="M248 26 C258 37, 242 50, 253 62 C259 69, 250 77, 256 84" stroke="${ready ? p.mint : p.amber}" stroke-width="1.5" stroke-linecap="round"/>
           <path d="M256 30 C264 40, 250 52, 260 63" stroke="${primaryColor}" stroke-width="1.1" stroke-linecap="round" opacity="0.5"/>`
        : `<path d="M248 28 H256 V44 H248 V60 H256 V76" stroke="${p.line}" stroke-width="1.3" stroke-dasharray="2.5 2"/>`;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<rect x="14" y="16" width="110" height="68" rx="10" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1.1" stroke-dasharray="3.5 3"/>
          ${flatWindow(p, 38, 24, 126, 72, { accent: true, tone: toneKey, radius: 11 })}
          ${flatReticle(130, 66, primaryColor, primaryFill)}
          <path d="M130 52v3.5M130 76.5V80M116 66h3.5M140.5 66H144" stroke="${primaryColor}" stroke-width="1.15" stroke-linecap="round"/>
          ${flatMouse(p, 194, 20, 42, 66, { wheelColor: ready ? p.mint : p.amber })}
          ${waveSvg}
          ${flatKeycap(p, 52, 110, 148, 22, leaderLabel, { active: true, tone: toneKey, radius: 6.5, fontSize: 9.5, barOnly })}
          <path d="M202 121 H214 Q224 121 224 111 V110" stroke="${primaryLine}" stroke-width="1.15" stroke-dasharray="3 2.5" stroke-linecap="round"/>
          ${flatKeycap(p, 224, 98, 28, 24, s.hasGroups !== false ? "F" : "S", { active: true, tone: toneKey, fontSize: 11, radius: 6.5 })}`,
        ),
      };
    }

    case "card-window": {
      const w = 232;
      const h = 102;
      const mods = s.moveModifiers ?? defaultMods();
      const hover = s.triggerMode === "hover";
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<rect x="18" y="15" width="80" height="48" rx="9" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1.1" stroke-dasharray="3 3"/>
          ${flatWindow(p, 84, 22, 116, 60, { accent: true, tone: toneKey, radius: 10, chrome: true, bars: false })}
          <path d="M54 39 Q88 18 138 55" stroke="${primaryColor}" stroke-width="1.2" stroke-dasharray="3 2.5" stroke-linecap="round"/>
          ${
            hover
              ? `<circle cx="140" cy="56" r="8" stroke="${primaryColor}" stroke-width="1.1" stroke-dasharray="2.5 2"/>`
              : flatReticle(140, 56, primaryColor, primaryFill)
          }
          <path d="M185 67 L193 75 M193 69.5 V75 H187.5" stroke="${primaryColor}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
          ${renderModifierCluster(p, 14, 62, 77, mods, { active: true, compact: true, tone: toneKey })}`,
        ),
      };
    }

    case "card-mouse": {
      const w = 232;
      const h = 102;
      const smooth = s.smoothScroll !== false;
      const rev = s.reverseVertical !== false;
      const preset = s.smoothPreset ?? "balanced";
      const waveColor = ready ? p.mint : p.amber;
      const waveFill = ready ? p.mintFill : p.amberFill;
      const waveLine = ready ? p.mintLine : p.amberLine;
      const curve = !smooth
        ? `<path d="M98 72 H122 V56 H146 V40 H170 V26 H206" stroke="${waveColor}" stroke-width="1.6" stroke-linejoin="round"/>`
        : preset === "crisp"
          ? `<path d="M104 64 C116 64, 120 26, 138 26 C152 26, 160 54, 180 54 H214 L214 78 L104 78 Z" fill="${waveFill}"/>
             <path d="M104 64 C116 64, 120 26, 138 26 C152 26, 160 54, 180 54 H214" stroke="${waveColor}" stroke-width="1.7" stroke-linecap="round"/>`
          : preset === "silky"
            ? `<path d="M104 68 C126 68, 136 26, 166 26 C192 26, 200 44, 218 46 L218 78 L104 78 Z" fill="${waveFill}"/>
               <path d="M104 68 C126 68, 136 26, 166 26 C192 26, 200 44, 218 46" stroke="${waveColor}" stroke-width="1.7" stroke-linecap="round"/>`
            : `<path d="M108 60 C124 60, 128 28, 152 28 C174 28, 180 56, 200 56 C208 56, 213 49, 218 44 L218 78 L108 78 Z" fill="${waveFill}"/>
               <path d="M108 60 C124 60, 128 28, 152 28 C174 28, 180 56, 200 56 C208 56, 213 49, 218 44" stroke="${waveColor}" stroke-width="1.7" stroke-linecap="round"/>`;
      const arrowSvg = rev
        ? `<path d="M72 34 V52 M69.5 37 L72 34 L74.5 37" stroke="${waveColor}" stroke-width="1.2" stroke-linecap="round"/>
           <path d="M79 52 V34 M76.5 49 L79 52 L81.5 49" stroke="${waveColor}" stroke-width="1.2" stroke-linecap="round"/>`
        : `<path d="M72 34 V52 M69.5 37 L72 34 L74.5 37" stroke="${primaryColor}" stroke-width="1.2" stroke-linecap="round"/>
           <path d="M79 34 V52 M76.5 37 L79 34 L81.5 37" stroke="${primaryColor}" stroke-width="1.2" stroke-linecap="round"/>`;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `${flatMouse(p, 22, 18, 40, 64, { wheelColor: waveColor })}
          ${arrowSvg}
          <path d="M84 72 H96 V60 H108" stroke="${p.lineSoft}" stroke-width="1.15" stroke-dasharray="2.5 2.5" stroke-linejoin="round"/>
          ${curve}
          ${smooth ? `<line x1="136" y1="28" x2="168" y2="28" stroke="${waveLine}" stroke-width="1" opacity="0.65"/>` : ""}`,
        ),
      };
    }

    case "card-launcher": {
      const w = 232;
      const h = 102;
      const leader = s.leaderKey ?? "space";
      const hasGroups = s.hasGroups !== false;
      const bottomRow =
        leader === "space"
          ? flatKeycap(p, 44, 64, 144, 22, "", { active: true, tone: toneKey, radius: 7, barOnly: true })
          : `${flatKeycap(p, 24, 65, 42, 20, "CAPS", { active: leader === "capsLock", tone: toneKey, fontSize: 8.5, radius: 5.5 })}
             ${flatKeycap(p, 72, 65, 86, 20, "", { active: false, radius: 5.5, barOnly: true })}
             ${flatKeycap(p, 164, 65, 22, 20, "⌘", { active: leader === "rightCommand", tone: toneKey, fontSize: 10, radius: 5.5 })}
             ${flatKeycap(p, 190, 65, 22, 20, "⌥", { active: leader === "rightOption", tone: toneKey, fontSize: 10, radius: 5.5 })}`;
      const midKey = hasGroups
        ? `${flatKeycap(p, 88, 12, 26, 24, "F", { active: true, tone: toneKey, fontSize: 10.5, radius: 6 })}
           <path d="M117 21.5 L120.5 24 L117 26.5" stroke="${primaryColor}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
           ${flatKeycap(p, 124, 12, 26, 24, "D", { fontSize: 10.5, radius: 6 })}`
        : flatKeycap(p, 98, 12, 36, 26, "F", { fontSize: 11.5, radius: 7 });
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `${flatKeycap(p, 34, 16, 34, 24, "S", { active: !hasGroups, tone: toneKey, fontSize: 11, radius: 6.5 })}
          ${midKey}
          ${flatKeycap(p, 164, 16, 34, 24, "T", { fontSize: 11, radius: 6.5 })}
          <path d="M51 42 Q74 56 96 63" stroke="${primaryLine}" stroke-width="1.15" stroke-dasharray="2.5 2.5"/>
          <line x1="116" y1="39" x2="116" y2="62" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
          <path d="M181 42 Q158 56 136 63" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
          ${bottomRow}`,
        ),
      };
    }

    case "window-drag": {
      const w = 640;
      const h = 112;
      const hover = s.triggerMode === "hover";
      const enabled = s.moveEnabled !== false;
      const mods = s.moveModifiers ?? defaultMods();
      const actColor = enabled ? primaryColor : p.inkSoft;
      const actFill = enabled ? primaryFill : p.fillMuted;
      const actLine = enabled ? primaryLine : p.lineSoft;

      const triggerBadge = hover
        ? `${flatHoverBadge(p, 180, 50, actColor, actFill)}
           <text x="180" y="84" text-anchor="middle" font-family="${FONT_STACK}" font-size="7.8" font-weight="600" letter-spacing="0.6" fill="${actColor}">HOVER</text>`
        : `${flatMouse(p, 166, 23, 30, 50, {
            highlightButton: enabled ? "left" : "none",
            highlightColor: actColor,
            highlightFill: actFill,
            wheelColor: p.inkSoft,
          })}
           <text x="181" y="87" text-anchor="middle" font-family="${FONT_STACK}" font-size="7.8" font-weight="600" letter-spacing="0.6" fill="${actColor}">L-CLICK</text>`;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Active move modifier keys + mouse/hover trigger indicator -->
          ${renderModifierCluster(p, 16, 132, 56, mods, { active: enabled, tone: enabled ? toneKey : "muted" })}
          <path d="M152 56 H160 M156 52 V60" stroke="${p.inkSoft}" stroke-width="1.15" stroke-linecap="round"/>
          ${triggerBadge}
          <line x1="214" y1="18" x2="214" y2="94" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: Origin ghost frame + trajectory arc + target slot -->
          <rect x="236" y="24" width="132" height="66" rx="10" fill="${p.fillMuted}" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="4 3"/>
          <line x1="236" y1="39" x2="368" y2="39" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>
          <rect x="444" y="20" width="132" height="66" rx="10" fill="none" stroke="${actLine}" stroke-width="1" stroke-dasharray="4 4" opacity="0.55"/>
          <path d="M302 57 Q392 16 510 53" stroke="${actColor}" stroke-width="1.35" stroke-dasharray="4 3" stroke-linecap="round" opacity="${enabled ? 0.85 : 0.35}"/>
          <circle cx="302" cy="57" r="2.8" fill="${actColor}" opacity="0.55"/>
          <path d="M506 49 L512 53.5 L505.5 56" stroke="${actColor}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" opacity="${enabled ? 0.85 : 0.35}"/>`,
        ),
      };
    }

    case "window-snap": {
      const w = 560;
      const h = 124;
      return { w, h, uri: svgDoc(w, h, `
        <rect x="236" y="5" width="284" height="114" rx="14" fill="${p.fillMuted}" stroke="${p.line}" stroke-width="1.3"/>
        <path d="M378 11 V113" stroke="${p.line}" stroke-dasharray="3 4"/>
        <path d="M209 20 V104" stroke="${p.lineSoft}"/>
        ${flatMouse(p, 30, 36, 32, 52, {highlightButton: "left", highlightColor: p.accent, highlightFill: p.accentFill})}
        <path d="M170 62 H192 M187 57 L192 62 L187 67" stroke="${p.inkSoft}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      `) };
    }

    case "window-resize": {
      const w = 640;
      const h = 112;
      const hover = s.triggerMode === "hover";
      const enabled = s.resizeEnabled !== false;
      const mods = s.resizeModifiers ?? defaultMods();
      const actColor = enabled ? primaryColor : p.inkSoft;
      const actFill = enabled ? primaryFill : p.fillMuted;
      const actLine = enabled ? primaryLine : p.lineSoft;

      const triggerBadge = hover
        ? `${flatHoverBadge(p, 182, 50, actColor, actFill)}
           <text x="182" y="84" text-anchor="middle" font-family="${FONT_STACK}" font-size="7.8" font-weight="600" letter-spacing="0.6" fill="${actColor}">HOVER</text>`
        : `${flatMouse(p, 167, 23, 30, 50, {
            highlightButton: enabled ? "left" : "none",
            highlightColor: actColor,
            highlightFill: actFill,
            wheelColor: p.inkSoft,
          })}
           <text x="182" y="87" text-anchor="middle" font-family="${FONT_STACK}" font-size="7.8" font-weight="600" letter-spacing="0.6" fill="${actColor}">L-CLICK</text>`;

      const stageInterior = `
        <rect x="299" y="8" width="260" height="96" rx="10" fill="${actFill}" stroke="${actLine}" stroke-width="1.4"/>
        <rect x="338" y="22.4" width="182" height="67.2" rx="5" fill="${p.fillMuted}" stroke="${actLine}" stroke-dasharray="3 3"/>
        <path d="M338 8 V22.4 M520 8 V22.4 M338 89.6 V104 M520 89.6 V104 M299 22.4 H338 M520 22.4 H559 M299 89.6 H338 M520 89.6 H559" stroke="${actLine}" stroke-dasharray="3 3"/>`;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Active resize modifiers + left mouse or hover indicator -->
          ${renderModifierCluster(p, 16, 132, 56, mods, { active: enabled, tone: enabled ? toneKey : "muted" })}
          <path d="M152 56 H160 M156 52 V60" stroke="${p.inkSoft}" stroke-width="1.15" stroke-linecap="round"/>
          ${triggerBadge}
          <line x1="218" y1="18" x2="218" y2="94" stroke="${p.lineSoft}" stroke-width="1"/>
          ${stageInterior}`,
        ),
      };
    }

    case "window-preview": {
      const w = 640;
      const h = 112;
      const disabled = Boolean(s.disabled);
      const switcherOn = Boolean(s.switcherEnabled) && !disabled;
      const dockOn = Boolean(s.dockPreviewEnabled) && !disabled;
      const anyOn = switcherOn || dockOn;
      // Preview full thumbnail geometry before enabling or once Screen Recording is granted;
      // truthfully reflect icon + title fallback when enabled without Screen Recording.
      const showThumbnails = Boolean(s.screenCaptureGranted) || !anyOn;

      const leftOpacity = disabled ? 0.42 : switcherOn || !anyOn ? 1 : 0.52;
      const rightOpacity = disabled ? 0.42 : dockOn || !anyOn ? 1 : 0.52;
      const dockPanelStroke = dockOn ? p.line : p.lineSoft;

      const miniAppGlyph = (cx: number, cy: number, variant: 0 | 1 | 2, color: string) => {
        if (variant === 0) {
          return `<rect x="${(cx - 2.6).toFixed(1)}" y="${(cy - 2.6).toFixed(1)}" width="5.2" height="5.2" rx="1.4" stroke="${color}" stroke-width="1"/>`;
        }
        if (variant === 1) {
          return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.7" stroke="${color}" stroke-width="1"/>`;
        }
        return `<path d="M${cx.toFixed(1)} ${(cy - 2.9).toFixed(1)} L${(cx + 2.9).toFixed(1)} ${cy.toFixed(1)} L${cx.toFixed(1)} ${(cy + 2.9).toFixed(1)} L${(cx - 2.9).toFixed(1)} ${cy.toFixed(1)} Z" stroke="${color}" stroke-width="1" stroke-linejoin="round"/>`;
      };

      const renderMiniCard = (
        x: number,
        y: number,
        cw: number,
        ch: number,
        variant: 0 | 1 | 2,
        subtleHighlight: boolean,
      ) => {
        const stroke = subtleHighlight ? p.line : p.lineSoft;
        const fill = subtleHighlight ? p.fill : p.fillMuted;
        if (!showThumbnails) {
          const cx = x + cw / 2;
          const iconY = y + ch * 0.42;
          return `<rect x="${(cx - 6.5).toFixed(1)}" y="${(iconY - 6.5).toFixed(1)}" width="13" height="13" rx="3.6" fill="${p.fill}" stroke="${p.line}" stroke-width="0.95"/>
            ${miniAppGlyph(cx, iconY, variant, p.inkSoft)}
            <rect x="${(cx - 15).toFixed(1)}" y="${(y + ch - 8.5).toFixed(1)}" width="30" height="2.4" rx="1.2" fill="${p.line}"/>`;
        }
        const barH = Math.min(10.5, ch * 0.27);
        const bodyY = y + barH;
        const bodyH = ch - barH;
        let inner = "";
        if (variant === 0) {
          const sbW = Math.round(cw * 0.28);
          inner = `<line x1="${x + sbW}" y1="${bodyY}" x2="${x + sbW}" y2="${y + ch}" stroke="${p.lineSoft}" stroke-width="0.9"/>
            <rect x="${x + 5}" y="${bodyY + 5}" width="${sbW - 10}" height="2.2" rx="1.1" fill="${p.lineSoft}"/>
            <rect x="${x + 5}" y="${bodyY + 10.5}" width="${Math.max(8, sbW - 13)}" height="2.2" rx="1.1" fill="${p.lineSoft}"/>
            <rect x="${x + sbW + 6}" y="${bodyY + 5}" width="${Math.round((cw - sbW) * 0.48)}" height="2.6" rx="1.3" fill="${p.line}"/>
            <rect x="${x + sbW + 6}" y="${bodyY + 11.5}" width="${Math.round((cw - sbW) * 0.68)}" height="2.2" rx="1.1" fill="${p.lineSoft}"/>
            <rect x="${x + sbW + 6}" y="${bodyY + 17}" width="${Math.round((cw - sbW) * 0.54)}" height="2.2" rx="1.1" fill="${p.lineSoft}"/>`;
        } else if (variant === 1) {
          const midX = x + Math.round(cw * 0.5);
          inner = `<line x1="${midX}" y1="${bodyY + 2}" x2="${midX}" y2="${y + ch - 3}" stroke="${p.lineSoft}" stroke-width="0.9"/>
            <rect x="${x + 6}" y="${bodyY + 5}" width="${Math.round(cw * 0.28)}" height="2.2" rx="1.1" fill="${p.line}"/>
            <rect x="${x + 10}" y="${bodyY + 10.5}" width="${Math.round(cw * 0.24)}" height="2.2" rx="1.1" fill="${p.lineSoft}"/>
            <rect x="${x + 6}" y="${bodyY + 16}" width="${Math.round(cw * 0.30)}" height="2.2" rx="1.1" fill="${p.lineSoft}"/>
            <rect x="${midX + 6}" y="${bodyY + 5}" width="${Math.round(cw * 0.30)}" height="${Math.max(8, bodyH - 12)}" rx="2.5" fill="${p.fill}" stroke="${p.lineSoft}" stroke-width="0.9"/>`;
        } else {
          const pad = 6;
          const colW = Math.round((cw - pad * 3) / 2);
          const blockH = Math.max(8, bodyH - 12);
          inner = `<rect x="${x + pad}" y="${bodyY + 5}" width="${colW}" height="${blockH}" rx="2.5" fill="${p.fill}" stroke="${p.lineSoft}" stroke-width="0.9"/>
            <rect x="${x + pad * 2 + colW}" y="${bodyY + 5}" width="${colW}" height="${blockH}" rx="2.5" fill="${p.fill}" stroke="${p.lineSoft}" stroke-width="0.9"/>`;
        }
        return `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="6.5" fill="${fill}" stroke="${stroke}" stroke-width="1.05"/>
          <line x1="${x}" y1="${bodyY}" x2="${x + cw}" y2="${bodyY}" stroke="${p.lineSoft}" stroke-width="0.9"/>
          <circle cx="${x + 6.5}" cy="${y + barH / 2}" r="1.45" fill="${p.inkSoft}" opacity="0.72"/>
          <rect x="${x + 11.5}" y="${(y + barH / 2 - 1.1).toFixed(1)}" width="${Math.round(cw * 0.34)}" height="2.2" rx="1.1" fill="${p.line}"/>
          ${inner}`;
      };

      const dockIconGlyphs = [
        `<rect x="431.5" y="81.5" width="9" height="9" rx="2" stroke="${p.inkSoft}" stroke-width="1.05"/>`,
        `<circle cx="466" cy="86" r="4.3" stroke="${p.inkSoft}" stroke-width="1.05"/>`,
        `<rect x="491.5" y="81.5" width="9" height="9" rx="2.2" stroke="${dockOn ? p.ink : p.inkSoft}" stroke-width="1.15"/><line x1="491.5" y1="84.8" x2="500.5" y2="84.8" stroke="${dockOn ? p.ink : p.inkSoft}" stroke-width="0.9"/>`,
        `<path d="M522 83 L525.5 86 L522 89 M527.5 89 H530.5" stroke="${p.inkSoft}" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"/>`,
        `<path d="M551.5 84 H560.5 M551.5 88 H558" stroke="${p.inkSoft}" stroke-width="1.05" stroke-linecap="round"/>`,
      ];
      const dockIconXs = [427, 457, 487, 517, 547];
      const dockIconsSvg = dockIconXs
        .map((ix, idx) => {
          const isHovered = idx === 2;
          const stroke = isHovered ? (dockOn ? p.ink : p.line) : p.lineSoft;
          const fill = isHovered ? p.fill : p.fillMuted;
          const dot =
            idx === 1 || idx === 2 || idx === 3
              ? `<circle cx="${ix + 9}" cy="97.8" r="${isHovered ? 1.45 : 1.1}" fill="${isHovered && dockOn ? p.ink : p.inkSoft}" opacity="${isHovered ? 0.9 : 0.55}"/>`
              : "";
          return `<rect x="${ix}" y="77" width="18" height="18" rx="4.6" fill="${fill}" stroke="${stroke}" stroke-width="${isHovered ? 1.15 : 1}"/>${dockIconGlyphs[idx]}${dot}`;
        })
        .join("");

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Keyboard Window Switcher (Cmd+Tab all windows / Cmd+Grave same app) -->
          <g opacity="${leftOpacity}">
            ${flatKeycap(p, 62, 11, 21, 19, "⌘", { active: false, radius: 5.2, fontSize: 10 })}
            ${flatKeycap(p, 86, 11, 24, 19, "⇥", { active: false, radius: 5.2, fontSize: 10 })}
            <line x1="174" y1="15" x2="174" y2="26" stroke="${p.lineSoft}" stroke-width="1"/>
            ${flatKeycap(p, 188, 11, 21, 19, "⌘", { active: false, radius: 5.2, fontSize: 10 })}
            ${flatKeycap(p, 212, 11, 21, 19, "`", { active: false, radius: 5.2, fontSize: 10 })}
            ${renderMiniCard(34, 47, 88, 44, 0, false)}
            ${renderMiniCard(130, 47, 88, 44, 1, !switcherOn)}
            ${renderMiniCard(226, 47, 88, 44, 2, false)}
          </g>
          <line x1="356" y1="14" x2="356" y2="98" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: Dock Hover Window Thumbnail Preview -->
          <g opacity="${rightOpacity}">
            ${renderMiniCard(398, 17, 94, 36, 1, !dockOn)}
            ${renderMiniCard(500, 17, 94, 36, 0, false)}
            <rect x="402" y="72" width="188" height="28" rx="9.5" fill="${p.fillMuted}" stroke="${dockPanelStroke}" stroke-width="1.1"/>
            ${dockIconsSvg}
          </g>`,
        ),
      };
    }

    case "window-polish": {
      const w = 640;
      const h = 94;
      const smooth = s.disableEnhancedUi !== false;
      const esc = s.escToCancel !== false;
      const leftChart = smooth
        ? `<path d="M36 66 C82 66, 92 26, 140 26 C188 26, 198 62, 244 62 C272 62, 286 40, 304 40 L304 78 L36 78 Z" fill="${ready ? p.mintFill : p.amberFill}"/>
           <path d="M36 66 C82 66, 92 26, 140 26 C188 26, 198 62, 244 62 C272 62, 286 40, 304 40" stroke="${ready ? p.mint : p.amber}" stroke-width="1.75" stroke-linecap="round"/>`
        : `<path d="M36 66 H82 V46 H122 V30 H164 V58 H208 V38 H254 V62 H304" stroke="${p.amber}" stroke-width="1.5" stroke-dasharray="3.5 2.5" stroke-linejoin="round"/>
           <line x1="36" y1="78" x2="304" y2="78" stroke="${p.lineSoft}" stroke-width="1"/>`;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Smooth Electron/Chrome frame pacing vs stepped stutter -->
          ${leftChart}
          <line x1="324" y1="16" x2="324" y2="78" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: ESC keycap + elastic snap-back track -->
          ${flatKeycap(p, 348, 31, 48, 32, "ESC", { active: esc, tone: esc ? toneKey : "muted", fontSize: 10, radius: 7.5 })}
          <rect x="428" y="26" width="68" height="42" rx="8" fill="${p.fillMuted}" stroke="${esc ? primaryLine : p.lineSoft}" stroke-width="1.15" stroke-dasharray="3 3"/>
          <path d="M558 24 Q512 6 466 23" stroke="${esc ? primaryColor : p.line}" stroke-width="1.3" stroke-linecap="round" opacity="${esc ? 0.9 : 0.35}"/>
          <path d="M466 23 L472.5 19.5 M466 23 L471 28" stroke="${esc ? primaryColor : p.line}" stroke-width="1.3" stroke-linecap="round" opacity="${esc ? 0.9 : 0.35}"/>`,
        ),
      };
    }

    case "mouse-scroll": {
      const w = 640;
      const h = 114;
      const revV = s.reverseVertical !== false;
      const revH = Boolean(s.reverseHorizontal);
      const smooth = s.smoothScroll !== false;
      const cm = scrollCurveMetrics(s);
      const waveColor = ready ? p.mint : p.amber;
      const waveFill = ready ? p.mintFill : p.amberFill;
      const waveLine = ready ? p.mintLine : p.amberLine;

      const vArrows = revV
        ? `<!-- Opposing arrows: traditional reverse scroll -->
           <path d="M88 38 V66 M84.5 42 L88 38 L91.5 42" stroke="${waveColor}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
           <path d="M97 66 V38 M93.5 62 L97 66 L100.5 62" stroke="${primaryColor}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<!-- Aligned arrows: natural macOS scroll -->
           <path d="M88 38 V66 M84.5 42 L88 38 L91.5 42" stroke="${primaryColor}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
           <path d="M97 38 V66 M93.5 42 L97 38 L100.5 42" stroke="${primaryColor}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;

      const hArrow = revH
        ? `<path d="M42 98 H68 M46 95.5 L42 98 L46 100.5 M64 95.5 L68 98 L64 100.5" stroke="${waveColor}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>`
        : "";

      const modPips = `${s.shiftHorizontalScroll ? flatKeycap(p, 16, 86, 17, 16, "⇧", { active: true, tone: toneKey, radius: 4, fontSize: 8.5 }) : ""}${s.optionPreciseScroll ? flatKeycap(p, 79, 86, 17, 16, "⌥", { active: true, tone: toneKey, radius: 4, fontSize: 8.5 }) : ""}`;

      const outputCurve = smooth
        ? `<path d="${cm.area}" fill="${waveFill}"/>
           <path d="${cm.path}" stroke="${waveColor}" stroke-width="1.8" stroke-linecap="round"/>
           <line x1="${cm.peakX - 18}" y1="${cm.peakY}" x2="${cm.peakX + 18}" y2="${cm.peakY}" stroke="${waveLine}" stroke-width="1"/>
           <circle cx="${cm.peakX}" cy="${cm.peakY}" r="3" fill="${waveColor}"/>`
        : `<!-- Raw unsmoothed discrete steps -->
           <path d="M256 84 H296 V66 H336 V48 H376 V32 H416 V48 H468" stroke="${p.line}" stroke-width="1.55" stroke-linejoin="round"/>
           <circle cx="296" cy="66" r="2.2" fill="${p.inkSoft}"/>
           <circle cx="336" cy="48" r="2.2" fill="${p.inkSoft}"/>
           <circle cx="376" cy="32" r="2.2" fill="${p.inkSoft}"/>`;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Flat mouse + scroll direction arrows -->
          ${flatMouse(p, 34, 21, 42, 66, { wheelColor: smooth ? waveColor : p.inkSoft })}
          ${vArrows}
          ${hArrow}
          ${modPips}
          <!-- Raw discrete wheel steps -->
          <path d="M118 82 H142 V64 H166 V46 H190" stroke="${p.line}" stroke-width="1.3" stroke-dasharray="3 2.5" stroke-linejoin="round"/>
          <!-- Transform arrow -->
          <path d="M206 57 H236 M230.5 52.5 L236 57 L230.5 61.5" stroke="${smooth ? waveColor : p.inkSoft}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Output interpolation curve or discrete steps -->
          ${outputCurve}
          <!-- Divider + untouched flat Trackpad -->
          <line x1="494" y1="18" x2="494" y2="96" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="518" y="27" width="88" height="60" rx="11" fill="${p.fill}" stroke="${p.line}" stroke-width="1.2"/>
          <circle cx="562" cy="57" r="10.5" stroke="${p.line}" stroke-width="1" stroke-dasharray="2.5 2.5"/>
          <circle cx="562" cy="57" r="2.3" fill="${p.inkSoft}"/>`,
        ),
      };
    }

    case "mouse-pointer": {
      const w = 640;
      const h = 104;
      const linear = Boolean(s.disablePointerAcceleration);
      const speedNorm = clamp(((s.pointerSpeed ?? 1.0) - 0.4) / 2.0, 0, 1);
      const sEndY = Math.round(48 - speedNorm * 30); // 18..48
      const sCtrl2Y = Math.round(70 - speedNorm * 22);
      const sPath = `M64 82 C126 80, 174 ${sCtrl2Y}, 252 ${sEndY}`;
      const sArea = `${sPath} L252 82 Z`;

      const leftChart = linear
        ? `<polygon points="64,82 252,22 252,82" fill="${primaryFill}"/>
           <path d="${sPath}" stroke="${p.line}" stroke-width="1.15" stroke-dasharray="3.5 3" opacity="0.65"/>
           <line x1="64" y1="82" x2="252" y2="22" stroke="${primaryColor}" stroke-width="1.9" stroke-linecap="round"/>
           <circle cx="64" cy="82" r="2.8" fill="${primaryColor}"/>
           <circle cx="252" cy="22" r="3" fill="${primaryColor}"/>
           <text x="252" y="15" text-anchor="end" font-family="${FONT_STACK}" font-size="8.2" font-weight="600" letter-spacing="0.5" fill="${primaryColor}">1:1 LINEAR</text>`
        : `<path d="${sArea}" fill="${primaryFill}"/>
           <line x1="64" y1="82" x2="252" y2="22" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="3.5 3" opacity="0.55"/>
           <path d="${sPath}" stroke="${primaryColor}" stroke-width="1.9" stroke-linecap="round"/>
           <circle cx="64" cy="82" r="2.8" fill="${primaryColor}"/>
           <circle cx="252" cy="${sEndY}" r="3" fill="${primaryColor}"/>
           <text x="252" y="15" text-anchor="end" font-family="${FONT_STACK}" font-size="8.2" font-weight="600" letter-spacing="0.5" fill="${primaryColor}">${(s.pointerSpeed ?? 1.0).toFixed(2)}x CURVE</text>`;

      const dbOn = Boolean(s.debounceEnabled);
      const dbMs = clamp(s.debounceMs ?? 40, 15, 120);
      const winW = Math.round(24 + ((dbMs - 15) / 105) * 66); // 24..90
      const winX = 444;
      const rightChart = dbOn
        ? `<!-- Active debounce suppression band scaled to debounceMs -->
           <rect x="${winX}" y="22" width="${winW}" height="54" rx="5" fill="${p.roseFill}" stroke="${p.roseLine}" stroke-width="1" stroke-dasharray="3 2.5"/>
           <path d="M368 76 H402 V28 H444 V76 H462" stroke="${ready ? p.mint : p.amber}" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"/>
           <path d="M462 76 H474 V46 H494 V76 H586" stroke="${p.rose}" stroke-width="1.3" stroke-dasharray="3 2.5" stroke-linejoin="round"/>
           <circle cx="484" cy="50" r="9.5" fill="${p.roseFill}" stroke="${p.rose}" stroke-width="1.1"/>
           <line x1="478.5" y1="44.5" x2="489.5" y2="55.5" stroke="${p.rose}" stroke-width="1.2" stroke-linecap="round"/>
           <text x="${(winX + winW / 2).toFixed(1)}" y="17" text-anchor="middle" font-family="${FONT_STACK}" font-size="8.5" font-weight="600" fill="${p.rose}">${Math.round(dbMs)}ms</text>`
        : `<!-- Debounce off: bounce pulse passes through unfiltered -->
           <path d="M368 76 H402 V28 H444 V76 H474 V46 H494 V76 H586" stroke="${p.line}" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"/>
           <circle cx="484" cy="46" r="2.6" fill="${p.amber}"/>`;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: 1:1 Linear vs S-Curve pointer response -->
          <line x1="64" y1="82" x2="264" y2="82" stroke="${p.line}" stroke-width="1.1"/>
          <line x1="64" y1="18" x2="64" y2="82" stroke="${p.line}" stroke-width="1.1"/>
          ${leftChart}
          <line x1="320" y1="16" x2="320" y2="88" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: Debounce waveform & suppression window -->
          <line x1="360" y1="76" x2="592" y2="76" stroke="${p.lineSoft}" stroke-width="1"/>
          ${rightChart}`,
        ),
      };
    }

    case "mouse-buttons": {
      const w = 640;
      const h = 102;
      const mid = buttonActionMeta(s.middleButtonAction ?? "default", p, primaryColor, primaryFill, primaryLine);
      const b5 = buttonActionMeta(s.button5Action ?? "forward", p, primaryColor, primaryFill, primaryLine);
      const b4 = buttonActionMeta(
        s.button4Action ?? "back",
        p,
        ready ? p.mint : p.amber,
        ready ? p.mintFill : p.amberFill,
        ready ? p.mintLine : p.amberLine,
      );

      const renderRow = (y: number, meta: typeof mid) => `
        <rect x="316" y="${y}" width="192" height="22" rx="7" fill="${meta.fill}" stroke="${meta.line}" stroke-width="1.1"/>
        ${meta.glyph(328, y + 11, meta.color)}
        <rect x="352" y="${y + 9.5}" width="84" height="3" rx="1.5" fill="${meta.active ? meta.line : p.lineSoft}" opacity="${meta.active ? 0.55 : 0.8}"/>
        <text x="498" y="${y + 14}" text-anchor="end" font-family="${FONT_STACK}" font-size="8.5" font-weight="600" letter-spacing="0.5" fill="${meta.color}">${meta.tag}</text>`;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `${flatMouse(p, 126, 16, 54, 70, {
            wheelColor: mid.active ? mid.color : p.inkSoft,
            highlightButton: mid.active ? "middle" : "none",
            highlightColor: mid.color,
            highlightFill: mid.fill,
            sideButtons: true,
            sideTopColor: b5.active ? b5.color : p.line,
            sideBottomColor: b4.active ? b4.color : p.line,
          })}
          <!-- Orthogonal callout lines -->
          <path d="M180 31 H248 L262 23 H312" stroke="${mid.active ? mid.line : p.lineSoft}" stroke-width="1.15"${mid.active ? "" : ` stroke-dasharray="3 2.5"`}/>
          <path d="M180 50 H312" stroke="${b5.active ? b5.line : p.lineSoft}" stroke-width="1.2"${b5.active ? "" : ` stroke-dasharray="3 2.5"`}/>
          <path d="M180 68 H248 L262 77 H312" stroke="${b4.active ? b4.line : p.lineSoft}" stroke-width="1.2"${b4.active ? "" : ` stroke-dasharray="3 2.5"`}/>
          ${renderRow(12, mid)}
          ${renderRow(39, b5)}
          ${renderRow(66, b4)}`,
        ),
      };
    }

    case "launcher-space-hold": {
      const w = 640;
      const h = 128;
      const leader = s.leaderKey ?? "space";
      const hasGroups = s.hasGroups !== false;

      const fPill = hasGroups
        ? `<rect x="196" y="12" width="124" height="36" rx="10" fill="${primaryFill}" stroke="${primaryLine}" stroke-width="1.15"/>
           ${flatKeycap(p, 204, 19, 22, 22, "F", { active: true, tone: toneKey, fontSize: 10.5, radius: 5.5 })}
           <path d="M232 27.5 L236 30 L232 32.5" stroke="${primaryColor}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
           ${flatKeycap(p, 241, 19, 22, 22, "D", { active: true, tone: toneKey, fontSize: 10.5, radius: 5.5 })}
           <rect x="276" y="23" width="17" height="13.5" rx="3" stroke="${primaryColor}" stroke-width="1.2"/>
           <line x1="276" y1="28" x2="293" y2="28" stroke="${primaryColor}" stroke-width="1.1"/>`
        : `<rect x="204" y="12" width="94" height="36" rx="10" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
           ${flatKeycap(p, 212, 19, 22, 22, "F", { fontSize: 10.5, radius: 5.5 })}
           <rect x="256" y="23" width="17" height="13.5" rx="3" stroke="${p.inkSoft}" stroke-width="1.2"/>
           <line x1="256" y1="28" x2="273" y2="28" stroke="${p.inkSoft}" stroke-width="1.1"/>`;

      const originX =
        leader === "capsLock"
          ? 112
          : leader === "rightCommand"
            ? 466
            : leader === "rightOption"
              ? 520
              : 320;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Top command pills -->
          <rect x="78" y="14" width="94" height="36" rx="10" fill="${hasGroups ? p.fill : primaryFill}" stroke="${hasGroups ? p.line : primaryLine}" stroke-width="1.15"/>
          ${flatKeycap(p, 86, 21, 22, 22, "S", { active: !hasGroups, tone: toneKey, fontSize: 10.5, radius: 5.5 })}
          <circle cx="140" cy="32" r="8" stroke="${hasGroups ? p.inkSoft : primaryColor}" stroke-width="1.2"/>
          <path d="M137 35 L143 29 M140 29.5 L143 29 L142.5 32" stroke="${hasGroups ? p.inkSoft : primaryColor}" stroke-width="1.2" stroke-linecap="round"/>

          ${fPill}

          <rect x="346" y="12" width="94" height="36" rx="10" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          ${flatKeycap(p, 354, 19, 22, 22, "T", { fontSize: 10.5, radius: 5.5 })}
          <path d="M398 26 L403.5 30 L398 34 M407 34 H413" stroke="${p.inkSoft}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>

          <rect x="464" y="14" width="94" height="36" rx="10" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          ${flatKeycap(p, 472, 21, 22, 22, "N", { fontSize: 10.5, radius: 5.5 })}
          <rect x="518" y="24" width="14" height="16" rx="2.5" stroke="${p.inkSoft}" stroke-width="1.15"/>
          <line x1="521" y1="29" x2="529" y2="29" stroke="${p.inkSoft}" stroke-width="1"/>
          <line x1="521" y1="33.5" x2="527" y2="33.5" stroke="${p.inkSoft}" stroke-width="1"/>

          <!-- Clean dashed links converging onto the selected leader key -->
          <path d="M125 52 Q${((125 + originX) / 2).toFixed(0)} 70 ${originX} 82" stroke="${!hasGroups ? primaryLine : p.line}" stroke-width="1.1" stroke-dasharray="3 2.5"/>
          <path d="M258 50 Q${((258 + originX) / 2).toFixed(0)} 68 ${originX} 82" stroke="${hasGroups ? primaryLine : p.line}" stroke-width="1.15" stroke-dasharray="3 2.5"/>
          <path d="M393 50 Q${((393 + originX) / 2).toFixed(0)} 68 ${originX} 82" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="3 2.5"/>
          <path d="M511 52 Q${((511 + originX) / 2).toFixed(0)} 70 ${originX} 82" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="3 2.5"/>

          <!-- Bottom keyboard row highlighting selected leaderKey -->
          ${flatKeycap(p, 78, 82, 68, 34, "CAPS", { active: leader === "capsLock", tone: toneKey, fontSize: 9.5, radius: 8 })}
          ${flatKeycap(p, 156, 82, 42, 34, "⌘", { fontSize: 13, radius: 8 })}
          ${flatKeycap(p, 208, 80, 224, 36, "SPACE", { active: leader === "space", tone: toneKey, fontSize: 10, radius: 9 })}
          ${flatKeycap(p, 442, 82, 46, 34, "⌘", { active: leader === "rightCommand", tone: toneKey, fontSize: 13, radius: 8 })}
          ${flatKeycap(p, 498, 82, 46, 34, "⌥", { active: leader === "rightOption", tone: toneKey, fontSize: 13, radius: 8 })}`,
        ),
      };
    }

    case "launcher-tap-hold-timeline": {
      const w = 640;
      const h = 118;
      const leaderShort =
        s.leaderKey === "capsLock"
          ? "CAPS"
          : s.leaderKey === "rightOption"
            ? "R-OPT"
            : s.leaderKey === "rightCommand"
              ? "R-CMD"
              : "SPACE";
      const cdMs = clamp(s.typingCooldownMs ?? 115, 0, 300);
      const rgMs = clamp(s.rolloverGraceMs ?? 130, 40, 250);
      const hdMs = clamp(s.holdDelayMs ?? 170, 90, 350);

      // Map timings cleanly onto x: 44..294 (250px timeline track)
      const cdW = Math.round((cdMs / 300) * 58);
      const lane1LeaderW = Math.round(92 + ((rgMs - 40) / 210) * 76); // 92..168
      const lane1CutoffX = 44 + lane1LeaderW;
      const lane1KeyX = Math.max(82, lane1CutoffX - 46);
      const lane2HoldW = Math.round(78 + ((hdMs - 90) / 260) * 98); // 78..176
      const lane2CutoffX = 44 + lane2HoldW;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Lane 1: Fast Typing Rollover & Cooldown -->
          <line x1="28" y1="33" x2="364" y2="33" stroke="${p.lineSoft}" stroke-width="1"/>
          ${cdW > 2 ? `<rect x="44" y="12" width="${cdW}" height="40" rx="4" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="0.9" stroke-dasharray="2 2"/>` : ""}
          <rect x="44" y="15" width="${lane1LeaderW}" height="15" rx="5" fill="${p.fill}" stroke="${p.line}" stroke-width="1.1"/>
          <text x="${(44 + lane1LeaderW / 2).toFixed(1)}" y="25.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="8.2" font-weight="600" letter-spacing="0.7" fill="${p.inkSoft}">${leaderShort}</text>
          <rect x="${lane1KeyX}" y="34" width="128" height="15" rx="5" fill="${p.mintFill}" stroke="${p.mintLine}" stroke-width="1.1"/>
          <text x="${lane1KeyX + 64}" y="44.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="9" font-weight="600" fill="${p.mint}">W</text>
          <line x1="${lane1CutoffX}" y1="10" x2="${lane1CutoffX}" y2="53" stroke="${p.mintLine}" stroke-width="1.15" stroke-dasharray="2.5 2.5"/>
          <path d="M342 32 H392 M386.5 28 L392 32 L386.5 36" stroke="${p.mint}" stroke-width="1.35" stroke-linecap="round"/>
          ${flatKeycap(p, 412, 19, 44, 24, "␣", { fontSize: 11.5, radius: 6 })}
          ${flatKeycap(p, 464, 19, 28, 24, "W", { fontSize: 10.5, radius: 6 })}
          <circle cx="524" cy="31" r="9.5" fill="${p.mintFill}" stroke="${p.mintLine}" stroke-width="1.1"/>
          <path d="M519.5 31.5 L523 35 L529 28" stroke="${p.mint}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>

          <!-- Lane separator -->
          <line x1="28" y1="59" x2="612" y2="59" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>

          <!-- Lane 2: Intentional Hold Chord -->
          <line x1="28" y1="88" x2="364" y2="88" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="44" y="70" width="258" height="15" rx="5" fill="${primaryFill}" stroke="${primaryLine}" stroke-width="1.1"/>
          <text x="173" y="80.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="8.2" font-weight="600" letter-spacing="0.7" fill="${primaryColor}">${leaderShort} HOLD (${Math.round(hdMs)}ms)</text>
          <rect x="${Math.min(180, lane2CutoffX - 18)}" y="89" width="84" height="15" rx="5" fill="${p.fill}" stroke="${primaryLine}" stroke-width="1.15"/>
          <text x="${Math.min(180, lane2CutoffX - 18) + 42}" y="99.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="9" font-weight="600" fill="${primaryColor}">S</text>
          <line x1="${lane2CutoffX}" y1="65" x2="${lane2CutoffX}" y2="108" stroke="${primaryLine}" stroke-width="1.15" stroke-dasharray="2.5 2.5"/>
          <path d="M342 87 H392 M386.5 83 L392 87 L386.5 91" stroke="${primaryColor}" stroke-width="1.35" stroke-linecap="round"/>
          <rect x="412" y="73" width="124" height="28" rx="8.5" fill="${primaryFill}" stroke="${primaryLine}" stroke-width="1.15"/>
          <circle cx="430" cy="87" r="3" fill="${primaryColor}"/>
          <rect x="442" y="84.5" width="54" height="4.5" rx="2.25" fill="${primaryLine}" opacity="0.55"/>
          <path d="M512 87 H522 M518 83 L522 87 L518 91" stroke="${primaryColor}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`,
        ),
      };
    }

    case "launcher-hud-pan": {
      const w = 640;
      const h = 94;
      const showHud = s.showHud !== false;
      const allowPan = s.allowSpaceMousePan !== false;

      const leftHud = showHud
        ? `<rect x="34" y="14" width="256" height="66" rx="10" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1"/>
           <rect x="92" y="18" width="140" height="58" rx="9" fill="${p.fill}" stroke="${primaryLine}" stroke-width="1.15"/>
           ${flatKeycap(p, 102, 24, 16, 13, "S", { active: true, tone: toneKey, fontSize: 8, radius: 3.5 })}
           <rect x="124" y="29" width="54" height="3" rx="1.5" fill="${primaryLine}" opacity="0.6"/>
           ${flatKeycap(p, 102, 41, 16, 13, "F", { fontSize: 8, radius: 3.5 })}
           <rect x="124" y="46" width="46" height="3" rx="1.5" fill="${p.line}"/>
           <path d="M214 45 L218 47.5 L214 50" stroke="${p.inkSoft}" stroke-width="1.1" stroke-linecap="round"/>
           ${flatKeycap(p, 102, 58, 16, 13, "T", { fontSize: 8, radius: 3.5 })}
           <rect x="124" y="63" width="38" height="3" rx="1.5" fill="${p.lineSoft}"/>`
        : `<rect x="34" y="14" width="256" height="66" rx="10" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1"/>
           <rect x="92" y="22" width="140" height="50" rx="9" fill="none" stroke="${p.line}" stroke-width="1" stroke-dasharray="4 3.5" opacity="0.55"/>
           <line x1="152" y1="39" x2="172" y2="55" stroke="${p.inkSoft}" stroke-width="1.2" stroke-linecap="round"/>
           <circle cx="162" cy="47" r="7" stroke="${p.inkSoft}" stroke-width="1.1" opacity="0.7"/>`;

      const rightPan = allowPan
        ? `${flatKeycap(p, 350, 33, 76, 28, "SPACE", { active: true, tone: toneKey, fontSize: 9, radius: 6.5 })}
           <path d="M435 47 H443 M439 43 V51" stroke="${p.inkSoft}" stroke-width="1.2" stroke-linecap="round"/>
           ${flatWindow(p, 454, 21, 136, 52, { radius: 9, chrome: false })}
           <rect x="466" y="31" width="112" height="32" rx="6" fill="none" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>`
        : `${flatKeycap(p, 350, 33, 76, 28, "SPACE", { tone: "muted", fontSize: 9, radius: 6.5 })}
           <path d="M435 47 H443" stroke="${p.lineSoft}" stroke-width="1.2" stroke-linecap="round"/>
           ${flatWindow(p, 454, 21, 136, 52, { radius: 9, chrome: false })}
           <circle cx="522" cy="47" r="9" fill="${p.fillMuted}" stroke="${p.line}" stroke-width="1.1"/>
           <line x1="517" y1="42" x2="527" y2="52" stroke="${p.inkSoft}" stroke-width="1.15" stroke-linecap="round"/>`;

      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `${leftHud}
          <line x1="320" y1="16" x2="320" y2="78" stroke="${p.lineSoft}" stroke-width="1"/>
          ${rightPan}`,
        ),
      };
    }

    case "general-glass": {
      const w = 640;
      const h = 98;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<rect x="34" y="16" width="572" height="22" rx="7" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          <circle cx="50" cy="27" r="2.8" fill="${p.inkSoft}" opacity="0.5"/>
          <rect x="64" y="25" width="36" height="4" rx="2" fill="${p.lineSoft}"/>
          <rect x="110" y="25" width="28" height="4" rx="2" fill="${p.lineSoft}"/>
          <rect x="448" y="19.5" width="40" height="15" rx="4.5" fill="${primaryFill}" stroke="${primaryLine}" stroke-width="1"/>
          <rect x="462" y="23.5" width="12" height="7" rx="1.8" stroke="${primaryColor}" stroke-width="1.1"/>
          <rect x="500" y="25" width="46" height="4" rx="2" fill="${p.lineSoft}"/>
          <rect x="556" y="25" width="32" height="4" rx="2" fill="${p.lineSoft}"/>
          <rect x="394" y="46" width="152" height="36" rx="10" fill="${p.fill}" stroke="${primaryLine}" stroke-width="1.15"/>
          <rect x="424" y="58.5" width="68" height="4" rx="2" fill="${p.line}"/>
          <rect x="424" y="67" width="98" height="3" rx="1.5" fill="${p.lineSoft}"/>
          <rect x="56" y="48" width="126" height="34" rx="9" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="82" y="54" width="146" height="34" rx="9" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          <circle cx="101" cy="71" r="3.5" fill="${primaryColor}"/>
          <rect x="114" y="69" width="88" height="3.5" rx="1.75" fill="${p.line}"/>`,
        ),
      };
    }
  }
}

const CACHE = new Map<string, { uri: string; w: number; h: number }>();
const MAX_CACHE_ENTRIES = 128;

function getArtwork(name: IllustrationName, dark: boolean, state: IllustrationState) {
  const key = stateCacheKey(name, dark, state);
  let hit = CACHE.get(key);
  if (!hit) {
    if (CACHE.size >= MAX_CACHE_ENTRIES) {
      const oldest = CACHE.keys().next().value;
      if (oldest !== undefined) CACHE.delete(oldest);
    }
    hit = buildArt(name, dark, state);
    CACHE.set(key, hit);
  }
  return hit;
}

const snapOverlay = svgDoc(136, 108, `
  <defs>
    <linearGradient id="glass" x1="0" y1="0" x2="0.15" y2="1">
      <stop stop-color="#98e5ff" stop-opacity=".46"/><stop offset=".48" stop-color="#499fff" stop-opacity=".08"/><stop offset="1" stop-color="#578dff" stop-opacity=".32"/>
    </linearGradient>
    <linearGradient id="lens" x1="0" y1="0" x2="0.2" y2="1">
      <stop stop-color="#88e0ff"/><stop offset=".5" stop-color="#178aff"/><stop offset="1" stop-color="#344ac6"/>
    </linearGradient>
    <radialGradient id="halo"><stop stop-color="#69c5ff" stop-opacity=".8"/><stop offset="1" stop-color="#448bff" stop-opacity="0"/></radialGradient>
  </defs>
  <rect x="3" y="3" width="130" height="102" rx="13" stroke="#5abaff" stroke-opacity=".22" stroke-width="5"/>
  <rect x="3" y="3" width="130" height="102" rx="13" fill="url(#glass)" stroke="#a8deff" stroke-width="1.4"/>
  <circle cx="68" cy="54" r="33" fill="url(#halo)"/>
  <circle cx="68" cy="54" r="21" fill="url(#glass)" stroke="white" stroke-opacity=".68"/>
  <circle cx="68" cy="54" r="17" fill="url(#lens)" stroke="white" stroke-opacity=".92"/>
  <rect x="59" y="48" width="18" height="12" rx="2.5" stroke="white" stroke-width="1.2"/>
  <rect x="69" y="50" width="6" height="8" rx="1.2" fill="white"/>
`);

/**
 * Understated flat editorial guide diagram with live option reactivity
 * and native GPU-composited micro-motion overlays.
 * The snap preview mirrors the translucent system overlay.
 */
export function FeatureIllustration(props: FeatureIllustrationProps) {
  const st = () => props.state ?? {};
  const art = () => getArtwork(props.name, isDarkMode(), st());
  const pal = () => flatPalette(isDarkMode());
  const tick = signal(0);
  const resizeZone = signal(8);
  const layoutSize = signal<{ w: number; h: number } | null>(null);
  const win = currentWindow();
  const settingsWindowAnimating = computed(() => {
    const state = win.state();
    return !state || (state.visible && state.focused);
  });

  const stepIntervalMs = computed(() => {
    const name = props.name;
    if (name === "mouse-scroll") {
      const s = st();
      if (s.smoothScroll === false) return 460;
      const preset = s.smoothPreset ?? "balanced";
      if (preset === "crisp") return 460;
      if (preset === "silky") return 780;
      if (preset === "custom") {
        const dur = clamp(s.scrollDurationMs ?? 250, 100, 500);
        return Math.round(dur * 1.15 + 300);
      }
      return 600;
    }
    if (name === "window-drag") return 1150;
    if (name === "window-snap") return 900;
    if (name === "window-preview") return 1150;
    if (name === "window-polish") return 1050;
    if (name === "mouse-pointer") return 720;
    if (name === "launcher-tap-hold-timeline") return 1150;
    if (name === "mouse-buttons") return 1350;
    if (name === "launcher-space-hold" || name === "launcher-hud-pan") return 1250;
    return 1500;
  });

  effect(() => {
    if (!settingsWindowAnimating() || props.name === "window-resize") return;
    if (
      props.name === "window-preview" &&
      (st().disabled || (!st().switcherEnabled && !st().dockPreviewEnabled))
    ) {
      return;
    }
    const ms = stepIntervalMs();
    const id = setInterval(() => {
      tick.set((untracked(tick) + 1) % 60);
    }, ms);
    return () => clearInterval(id);
  });

  const stage = () => {
    const { w: artW, h: artH } = art();
    const box = layoutSize();
    const availH = box && box.h > 0 ? box.h : (props.height ?? artH);
    const availW =
      box && box.w > 0
        ? box.w
        : typeof props.width === "number"
          ? props.width
          : artW * (availH / artH);
    const scale = Math.max(0.2, Math.min(availW / artW, availH / artH));
    return { scale, w: artW * scale, h: artH * scale };
  };

  const ready = () => true;
  const accent = () => pal().accent;
  const accentFill = () => pal().accentFill;
  const accentLine = () => pal().accentLine;
  const mint = () => pal().mint;

  return (
    <View
      onLayout={(e) => {
        const w = e.bounds.size.width;
        const h = e.bounds.size.height;
        const prev = layoutSize();
        if (!prev || Math.abs(prev.w - w) > 0.5 || Math.abs(prev.h - h) > 0.5) {
          layoutSize.set({ w, h });
        }
      }}
      style={[
        {
          width: props.width ?? "100%",
          height: props.height ?? art().h,
          borderRadius: 12,
          borderCurve: "continuous",
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        },
        props.style,
      ]}
    >
      <View
        style={{
          width: stage().w,
          height: stage().h,
          position: "relative",
        }}
      >
        <Image
          src={art().uri}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: "100%",
            objectFit: "fill",
          }}
        />

        <If when={props.name === "window-snap"}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 5;
            const preview = () => phase() === 2;
            const placed = () => phase() >= 3;
            const atEdge = () => phase() === 1 || preview();
            const caption = () =>
              placed()
                ? t("illustration.snapRelease")
                : preview()
                  ? t("illustration.snapPreviewZone")
                  : t("illustration.snapDragToEdge");
            const windowArt = () => svgDoc(108, 74, flatWindow(pal(), 1, 1, 106, 72, { accent: true, radius: 9 }));
            const pointer = svgDoc(18, 22, `<path d="M2 2 L15 13 L9 13 L12 19 L9 20 L6 14 L2 18 Z" fill="#162338" stroke="white" stroke-width="1.4" stroke-linejoin="round"/>`);
            return (
              <View style={{ position: "absolute", width: "100%", height: "100%", pointerEvents: "none", opacity: st().snapEnabled === false ? 0.5 : 1 }}>
                <Text style={{ position: "absolute", left: 85 * s(), top: 52 * s(), color: pal().ink, fontWeight: "600", fontSize: 14 * s() }}>{caption()}</Text>
                <Image src={windowArt()} style={{
                  position: "absolute", left: 0, top: 0, width: 108 * s(), height: 74 * s(), objectFit: "fill",
                  transformOrigin: "0% 0%", transform: [
                    { translateX: (placed() ? 381 : atEdge() ? 408 : 274) * s() },
                    { translateY: (placed() ? 8 : atEdge() ? 30 : 24) * s() },
                    { scaleX: placed() ? 136 / 108 : 1 }, { scaleY: placed() ? 108 / 74 : 1 },
                  ], transitionProperty: "transform", transitionDuration: placed() ? 340 : 690,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }} />
                <Image src={snapOverlay} style={{
                  position: "absolute", left: 381 * s(), top: 8 * s(), width: 136 * s(), height: 108 * s(),
                  opacity: preview() ? 1 : 0, transform: [{ scale: preview() ? 1 : 0.91 }],
                  transitionProperty: "opacity, transform", transitionDuration: 200,
                }} />
                <Image src={pointer} style={{
                  position: "absolute", left: 0, top: 0, width: 18 * s(), height: 22 * s(),
                  transform: [{ translateX: (phase() === 0 ? 372 : 506) * s() }, { translateY: (phase() === 0 ? 30 : 36) * s() }],
                  opacity: placed() ? 0 : 1, transitionProperty: "opacity, transform", transitionDuration: placed() ? 150 : 690,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }} />
              </View>
            );
          }}
        </If>

        {/* 1. window-drag: smooth native flat window drag vs touchless hover glide */}
        <If when={props.name === "window-drag" && st().moveEnabled !== false}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 4;
            const hover = () => st().triggerMode === "hover";
            const dx = () => (phase() === 1 || phase() === 2 ? 208 * s() : 0);
            const dy = () => (phase() === 1 || phase() === 2 ? -4 * s() : 0);
            const engaged = () => phase() === 0 || phase() === 1;
            return (
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: 236 * s(),
                  top: 24 * s(),
                  width: 132 * s(),
                  height: 66 * s(),
                  borderRadius: 10 * s(),
                  backgroundColor: accentFill(),
                  borderWidth: Math.max(1, 1.2 * s()),
                  borderColor: accentLine(),
                  transform: [{ translateX: dx() }, { translateY: dy() }],
                  transitionProperty: "transform, opacity",
                  transitionDuration: 760,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                {/* Minimal flat titlebar hairline & dots */}
                <View
                  style={{
                    height: 15 * s(),
                    borderBottomWidth: Math.max(0.75, 0.9 * s()),
                    borderBottomColor: pal().lineSoft,
                    flexDirection: "row",
                    alignItems: "center",
                    paddingLeft: 8 * s(),
                    gap: 4 * s(),
                  }}
                >
                  <View style={{ width: 3 * s(), height: 3 * s(), borderRadius: 99, backgroundColor: pal().inkSoft, opacity: 0.55 }} />
                  <View style={{ width: 3 * s(), height: 3 * s(), borderRadius: 99, backgroundColor: pal().inkSoft, opacity: 0.55 }} />
                  <View style={{ width: 3 * s(), height: 3 * s(), borderRadius: 99, backgroundColor: pal().inkSoft, opacity: 0.55 }} />
                </View>

                {/* Cursor indicator: solid press dot for drag, hollow halo ring for touchless hover */}
                <View
                  style={{
                    position: "absolute",
                    left: 56 * s(),
                    top: 23 * s(),
                    width: 20 * s(),
                    height: 20 * s(),
                    borderRadius: 999,
                    borderWidth: Math.max(1, 1.15 * s()),
                    borderStyle: hover() ? "dashed" : "solid",
                    borderColor: accent(),
                    backgroundColor: hover() ? "transparent" : accentFill(),
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: engaged() ? 0.95 : 0.38,
                    transform: [{ scale: hover() ? (engaged() ? 1.12 : 0.94) : (engaged() ? 0.88 : 1.04) }],
                    transitionProperty: "transform, opacity",
                    transitionDuration: 420,
                    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                >
                  <If when={!hover()}>
                    <View
                      style={{
                        width: 5.5 * s(),
                        height: 5.5 * s(),
                        borderRadius: 999,
                        backgroundColor: accent(),
                      }}
                    />
                  </If>
                </View>
              </View>
            );
          }}
        </If>

        <If when={props.name === "window-resize" && st().resizeEnabled !== false}>
          {() => {
            const s = () => stage().scale;
            const preview = (e: { position: { x: number; y: number } }) => {
              const left = e.position.x / (260 * s()) < 0.15;
              const top = e.position.y / (96 * s()) < 0.15;
              resizeZone.set((top ? 0 : 6) + (left ? 0 : 2));
            };
            const handle = () => resizeZone();
            const zoneLabel = () => {
              switch (resizeZone()) {
                case 0:
                  return t("illustration.resizeTopLeft");
                case 2:
                  return t("illustration.resizeTopRight");
                case 6:
                  return t("illustration.resizeBottomLeft");
                case 8:
                  return t("illustration.resizeBottomRight");
                default:
                  return "";
              }
            };
            return (
              <View
                accessibilityLabel={t("illustration.resizePreviewA11y")}
                onMouseEnter={preview}
                onMouseMove={preview}
                onMouseLeave={() => resizeZone.set(8)}
                style={{ position: "absolute", left: 299 * s(), top: 8 * s(), width: 260 * s(), height: 96 * s(), alignItems: "center", justifyContent: "center" }}
              >
                <View style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, width: "100%", height: "100%", borderRadius: 10 * s(), borderWidth: 1.4 * s(), borderColor: accent() }} />
                <Text style={{ pointerEvents: "none", color: accent(), fontWeight: "600", fontSize: 14 * s() }}>{zoneLabel()}</Text>
                <View style={{
                  pointerEvents: "none", position: "absolute", width: 10 * s(), height: 10 * s(),
                  left: ((handle() % 3) * 130 - 5) * s(), top: (Math.floor(handle() / 3) * 48 - 5) * s(),
                  backgroundColor: accent(), borderRadius: 999,
                }} />
              </View>
            );
          }}
        </If>

        {/* 2b. window-preview: keyboard selection frame and Dock hover mark */}
        <If when={props.name === "window-preview"}>
          {() => {
            const s = () => stage().scale;
            const disabled = () => Boolean(st().disabled);
            const switcherOn = () => Boolean(st().switcherEnabled) && !disabled();
            const dockOn = () => Boolean(st().dockPreviewEnabled) && !disabled();
            const anyOn = () => switcherOn() || dockOn();
            const step = () => tick() % 3;
            const sameAppPhase = () => tick() % 6 >= 3;
            const switcherX = () => (switcherOn() ? [34, 130, 226][step()] : 130) * s();
            const dockCardX = () => (dockOn() ? (tick() % 2 === 0 ? 398 : 500) : 398) * s();
            const leftOpacity = () => (disabled() ? 0.42 : switcherOn() || !anyOn() ? 1 : 0.52);
            const rightOpacity = () => (disabled() ? 0.42 : dockOn() || !anyOn() ? 1 : 0.52);
            const allChordActive = () => switcherOn() && !sameAppPhase();
            const sameChordActive = () => switcherOn() && sameAppPhase();

            return (
              <View style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}>
                {/* Left chord captions rendered with native font clarity */}
                <Text
                  style={{
                    position: "absolute",
                    left: 116 * s(),
                    top: 14 * s(),
                    fontSize: 10.5 * s(),
                    fontWeight: allChordActive() ? "600" : "500",
                    color: allChordActive() ? pal().ink : pal().inkSoft,
                    opacity: leftOpacity(),
                    transitionProperty: "opacity",
                    transitionDuration: 260,
                  }}
                >
                  {t("illustration.previewAllWindows")}
                </Text>
                <Text
                  style={{
                    position: "absolute",
                    left: 239 * s(),
                    top: 14 * s(),
                    fontSize: 10.5 * s(),
                    fontWeight: sameChordActive() ? "600" : "500",
                    color: sameChordActive() ? pal().ink : pal().inkSoft,
                    opacity: leftOpacity(),
                    transitionProperty: "opacity",
                    transitionDuration: 260,
                  }}
                >
                  {t("illustration.previewSameApp")}
                </Text>

                <If when={switcherOn()}>
                  <View
                    style={{
                      position: "absolute",
                      left: -3 * s(),
                      top: 44 * s(),
                      width: 94 * s(),
                      height: 50 * s(),
                      borderRadius: 9 * s(),
                      borderCurve: "continuous",
                      borderWidth: Math.max(1, 1.5 * s()),
                      borderColor: pal().ink,
                      backgroundColor: pal().fillMuted,
                      transform: [{ translateX: switcherX() }],
                      transitionProperty: "transform",
                      transitionDuration: 420,
                      transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                </If>

                <If when={dockOn()}>
                  <View
                    style={{
                      position: "absolute",
                      left: 38 * s(),
                      top: 57 * s(),
                      width: 18 * s(),
                      height: 2 * s(),
                      borderRadius: s(),
                      backgroundColor: pal().ink,
                      transform: [{ translateX: dockCardX() }],
                      transitionProperty: "transform",
                      transitionDuration: 420,
                      transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                </If>
              </View>
            );
          }}
        </If>

        {/* 3. window-polish: smooth vs stepped pacing dot + ESC snap-back window */}
        <If when={props.name === "window-polish"}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 4;
            const smooth = () => st().disableEnhancedUi !== false;
            const esc = () => st().escToCancel !== false;

            const pacingX = () => {
              const p = phase();
              if (!smooth()) {
                return (p === 0 ? 58 : p === 1 ? 138 : p === 2 ? 218 : 276) * s();
              }
              return (p === 0 || p === 3 ? 44 : 292) * s();
            };
            const pacingY = () => {
              const p = phase();
              if (!smooth()) {
                return (p === 0 ? 66 : p === 1 ? 30 : p === 2 ? 58 : 62) * s();
              }
              return (p === 0 || p === 3 ? 65 : 40) * s();
            };

            const winX = () => {
              if (!esc()) return 524 * s();
              return phase() === 2 ? 428 * s() : 524 * s();
            };
            const escPulse = () => esc() && phase() === 1;

            return (
              <View style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}>
                {/* Left pacing dot */}
                <View
                  style={{
                    position: "absolute",
                    left: -4 * s(),
                    top: -4 * s(),
                    width: 8 * s(),
                    height: 8 * s(),
                    borderRadius: 999,
                    backgroundColor: smooth() ? mint() : pal().amber,
                    opacity: smooth() && phase() === 3 ? 0 : 0.95,
                    transform: [{ translateX: pacingX() }, { translateY: pacingY() }],
                    transitionProperty: "transform, opacity",
                    transitionDuration: smooth() ? (phase() === 3 ? 120 : 820) : 90,
                    transitionTimingFunction: smooth() ? "cubic-bezier(0.22, 1, 0.36, 1)" : "linear",
                  }}
                />

                {/* ESC press ring */}
                <View
                  style={{
                    position: "absolute",
                    left: 345 * s(),
                    top: 28 * s(),
                    width: 54 * s(),
                    height: 38 * s(),
                    borderRadius: 9 * s(),
                    borderWidth: Math.max(1, 1.3 * s()),
                    borderColor: accent(),
                    opacity: escPulse() ? 0.8 : 0,
                    transform: [{ scale: escPulse() ? 1.04 : 0.96 }],
                    transitionProperty: "transform, opacity",
                    transitionDuration: 240,
                    transitionTimingFunction: "ease-out",
                  }}
                />

                {/* Animated window snapping back on ESC */}
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 26 * s(),
                    width: 68 * s(),
                    height: 42 * s(),
                    borderRadius: 8 * s(),
                    backgroundColor: esc() ? accentFill() : pal().fill,
                    borderWidth: Math.max(1, 1.2 * s()),
                    borderColor: esc() ? accentLine() : pal().line,
                    transform: [{ translateX: winX() }],
                    transitionProperty: "transform",
                    transitionDuration: phase() === 2 ? 420 : 680,
                    transitionTimingFunction: phase() === 2 ? "spring(460, 28)" : "cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              </View>
            );
          }}
        </If>

        {/* 4. mouse-scroll: preset/duration-matched curve-riding bead + wheel notch motion */}
        <If when={props.name === "mouse-scroll"}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 5;
            const smooth = () => st().smoothScroll !== false;
            const cm = () => scrollCurveMetrics(st());

            const beadPos = () => {
              const p = phase();
              if (!smooth()) {
                // Discrete notch hops along stepped stairs
                const pts = [
                  [276, 84],
                  [316, 66],
                  [356, 48],
                  [396, 32],
                  [436, 48],
                ];
                return { x: pts[p][0] * s(), y: pts[p][1] * s(), op: 0.95 };
              }
              const c = cm();
              if (p === 0) return { x: c.startX * s(), y: c.baseY * s(), op: 0.95 };
              if (p === 1) return { x: c.peakX * s(), y: c.peakY * s(), op: 1 };
              if (p === 2) return { x: c.tailX * s(), y: c.tailY * s(), op: 0.95 };
              if (p === 3) return { x: c.endX * s(), y: c.tailY * s(), op: 0 };
              return { x: c.startX * s(), y: c.baseY * s(), op: 0 };
            };

            const beadDur = () => {
              if (!smooth()) return 70;
              const p = phase();
              if (p === 4) return 0;
              if (p === 3) return 220;
              const preset = st().smoothPreset ?? "balanced";
              if (preset === "crisp") return p === 1 ? 180 : 240;
              if (preset === "silky") return p === 1 ? 460 : 620;
              if (preset === "custom") {
                const dur = clamp(st().scrollDurationMs ?? 250, 100, 500);
                return Math.round(dur * (p === 1 ? 0.95 : 1.25));
              }
              return p === 1 ? 300 : 420;
            };

            const beadEase = () => {
              if (!smooth()) return "linear" as const;
              const preset = st().smoothPreset ?? "balanced";
              if (preset === "crisp") return "cubic-bezier(0.16, 1, 0.3, 1)" as const;
              if (preset === "silky") return "cubic-bezier(0.14, 0.86, 0.28, 1)" as const;
              return "cubic-bezier(0.22, 1, 0.36, 1)" as const;
            };

            // Tiny mouse wheel tick reflecting vertical direction
            const wheelShiftY = () => {
              const dir = st().reverseVertical !== false ? -1 : 1;
              return (phase() % 2 === 1 ? 3.2 * dir : -1.5 * dir) * s();
            };

            return (
              <View style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}>
                {/* Subtle scroll wheel motion mark */}
                <View
                  style={{
                    position: "absolute",
                    left: 53.5 * s(),
                    top: 36 * s(),
                    width: 3 * s(),
                    height: 3 * s(),
                    borderRadius: 99,
                    backgroundColor: pal().fill,
                    opacity: 0.9,
                    transform: [{ translateY: wheelShiftY() }],
                    transitionProperty: "transform",
                    transitionDuration: 300,
                    transitionTimingFunction: "ease-out",
                  }}
                />
                {/* Main response curve bead */}
                <View
                  style={{
                    position: "absolute",
                    left: -4.5 * s(),
                    top: -4.5 * s(),
                    width: 9 * s(),
                    height: 9 * s(),
                    borderRadius: 999,
                    backgroundColor: smooth() ? mint() : pal().ink,
                    opacity: beadPos().op,
                    transform: [{ translateX: beadPos().x }, { translateY: beadPos().y }],
                    transitionProperty: "transform, opacity",
                    transitionDuration: beadDur(),
                    transitionTimingFunction: beadEase(),
                  }}
                />
              </View>
            );
          }}
        </If>

        {/* 5. mouse-pointer: uniform linear vs accelerating S-curve bead + debounce sweep */}
        <If when={props.name === "mouse-pointer"}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 5;
            const linear = () => Boolean(st().disablePointerAcceleration);
            const speedNorm = () => clamp(((st().pointerSpeed ?? 1.0) - 0.4) / 2.0, 0, 1);
            const endY = () => (linear() ? 22 : Math.round(48 - speedNorm() * 30));
            const sCtrl2Y = () => Math.round(70 - speedNorm() * 22);
            // Midpoint evaluated on cubic Bezier M64,82 C126,80 174,sCtrl2Y 252,endY at t=0.55
            const midX = () => (linear() ? 158 : 163);
            const midY = () => {
              if (linear()) return 52;
              const t = 0.55;
              const u = 1 - t;
              return u * u * u * 82 + 3 * u * u * t * 80 + 3 * u * t * t * sCtrl2Y() + t * t * t * endY();
            };

            const pt = () => {
              const p = phase();
              if (p === 0) return { x: 64 * s(), y: 82 * s(), op: 0.95 };
              if (p === 1) return { x: midX() * s(), y: midY() * s(), op: 1 };
              if (p === 2) return { x: 252 * s(), y: endY() * s(), op: 1 };
              if (p === 3) return { x: 252 * s(), y: endY() * s(), op: 0 };
              return { x: 64 * s(), y: 82 * s(), op: 0 };
            };

            const scanX = () => {
              const p = phase();
              if (p === 0) return 388 * s();
              if (p === 1) return 468 * s();
              if (p === 2) return 548 * s();
              if (p === 3) return 548 * s();
              return 388 * s();
            };

            return (
              <View style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}>
                {/* Pointer curve bead */}
                <View
                  style={{
                    position: "absolute",
                    left: -4 * s(),
                    top: -4 * s(),
                    width: 8 * s(),
                    height: 8 * s(),
                    borderRadius: 999,
                    backgroundColor: accent(),
                    opacity: pt().op,
                    transform: [{ translateX: pt().x }, { translateY: pt().y }],
                    transitionProperty: "transform, opacity",
                    transitionDuration: phase() === 4 ? 0 : phase() === 3 ? 180 : linear() ? 520 : phase() === 1 ? 600 : 380,
                    transitionTimingFunction: linear() ? "linear" : phase() === 1 ? "ease-in" : "cubic-bezier(0.32, 0.04, 0.72, 1)",
                  }}
                />

                {/* Debounce waveform scan hairline */}
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 22 * s(),
                    width: Math.max(1.2, 1.5 * s()),
                    height: 54 * s(),
                    borderRadius: 2,
                    backgroundColor: st().debounceEnabled ? pal().rose : pal().inkSoft,
                    opacity: phase() === 1 || phase() === 2 ? 0.55 : 0,
                    transform: [{ translateX: scanX() }],
                    transitionProperty: "transform, opacity",
                    transitionDuration: phase() === 4 ? 0 : 560,
                    transitionTimingFunction: "linear",
                  }}
                />
              </View>
            );
          }}
        </If>

        {/* 6. mouse-buttons: calm pulse cycling across mapped non-default buttons */}
        <If when={props.name === "mouse-buttons"}>
          {() => {
            const s = () => stage().scale;
            const mappedRows = () => {
              const rows: { y: number; color: string }[] = [];
              const mid = st().middleButtonAction ?? "default";
              const b5 = st().button5Action ?? "forward";
              const b4 = st().button4Action ?? "back";
              if (mid !== "default") rows.push({ y: 23, color: mid === "disabled" ? pal().rose : accent() });
              if (b5 !== "default") rows.push({ y: 50, color: b5 === "disabled" ? pal().rose : accent() });
              if (b4 !== "default") rows.push({ y: 77, color: b4 === "disabled" ? pal().rose : mint() });
              return rows;
            };
            const activeRow = () => {
              const rows = mappedRows();
              if (rows.length === 0) return null;
              return rows[tick() % rows.length];
            };
            return (
              <If when={Boolean(activeRow())}>
                <View
                  style={{
                    pointerEvents: "none",
                    position: "absolute",
                    left: 306 * s(),
                    top: -3.5 * s(),
                    width: 7 * s(),
                    height: 7 * s(),
                    borderRadius: 999,
                    backgroundColor: activeRow()?.color ?? accent(),
                    opacity: 0.9,
                    transform: [{ translateY: (activeRow()?.y ?? 50) * s() }],
                    transitionProperty: "transform, background-color",
                    transitionDuration: 460,
                    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              </If>
            );
          }}
        </If>

        {/* 7. launcher-space-hold: subtle pulse from leader key up to F -> D chain or S */}
        <If when={props.name === "launcher-space-hold"}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 3;
            const leader = () => st().leaderKey ?? "space";
            const hasGroups = () => st().hasGroups !== false;
            const originX = () =>
              leader() === "capsLock"
                ? 112
                : leader() === "rightCommand"
                  ? 465
                  : leader() === "rightOption"
                    ? 521
                    : 320;
            const pos = () => {
              const p = phase();
              if (p === 0) return { x: originX() * s(), y: 98 * s(), scale: 1.0 };
              if (hasGroups()) {
                if (p === 1) return { x: 215 * s(), y: 30 * s(), scale: 0.95 };
                return { x: 252 * s(), y: 30 * s(), scale: 1.05 };
              }
              return { x: 97 * s(), y: 32 * s(), scale: 1.0 };
            };
            return (
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: -4 * s(),
                  top: -4 * s(),
                  width: 8 * s(),
                  height: 8 * s(),
                  borderRadius: 999,
                  backgroundColor: accent(),
                  opacity: 0.85,
                  transform: [
                    { translateX: pos().x },
                    { translateY: pos().y },
                    { scale: pos().scale },
                  ],
                  transitionProperty: "transform",
                  transitionDuration: 580,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            );
          }}
        </If>

        {/* 8. launcher-tap-hold-timeline: clean left-to-right timing scan hairline */}
        <If when={props.name === "launcher-tap-hold-timeline"}>
          {() => {
            const s = () => stage().scale;
            const phase = () => tick() % 4;
            const x = () => (phase() === 0 || phase() === 3 ? 44 : 302) * s();
            return (
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: 0,
                  top: 10 * s(),
                  width: Math.max(1.2, 1.5 * s()),
                  height: 98 * s(),
                  borderRadius: 2,
                  backgroundColor: accent(),
                  opacity: phase() === 1 ? 0.55 : phase() === 0 ? 0.35 : 0,
                  transform: [{ translateX: x() }],
                  transitionProperty: "transform, opacity",
                  transitionDuration: phase() === 3 ? 0 : phase() === 2 ? 180 : 880,
                  transitionTimingFunction: "linear",
                }}
              />
            );
          }}
        </If>

        {/* 9. launcher-hud-pan: HUD row focus stepping + Space canvas pan reticle */}
        <If when={props.name === "launcher-hud-pan"}>
          {() => {
            const s = () => stage().scale;
            const step = () => tick() % 3;
            const panX = () => (step() === 0 ? 506 : step() === 1 ? 538 : 522) * s();
            const panY = () => (step() === 0 ? 42 : step() === 1 ? 52 : 47) * s();
            return (
              <View style={{ pointerEvents: "none", position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}>
                <If when={st().showHud !== false}>
                  <View
                    style={{
                      position: "absolute",
                      left: 98 * s(),
                      top: 22 * s(),
                      width: 128 * s(),
                      height: 16.5 * s(),
                      borderRadius: 5 * s(),
                      borderWidth: Math.max(0.9, 1 * s()),
                      borderColor: accentLine(),
                      backgroundColor: accentFill(),
                      transform: [{ translateY: step() * 17 * s() }],
                      transitionProperty: "transform",
                      transitionDuration: 420,
                      transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                </If>
                <If when={st().allowSpaceMousePan !== false}>
                  <View
                    style={{
                      position: "absolute",
                      left: -9 * s(),
                      top: -9 * s(),
                      width: 18 * s(),
                      height: 18 * s(),
                      borderRadius: 999,
                      backgroundColor: accentFill(),
                      borderWidth: Math.max(1, 1.15 * s()),
                      borderColor: accent(),
                      alignItems: "center",
                      justifyContent: "center",
                      transform: [{ translateX: panX() }, { translateY: panY() }],
                      transitionProperty: "transform",
                      transitionDuration: 680,
                      transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  >
                    <View style={{ width: 4 * s(), height: 4 * s(), borderRadius: 99, backgroundColor: accent() }} />
                  </View>
                </If>
              </View>
            );
          }}
        </If>

        {/* 10. general-glass: calm popover status dot breathing */}
        <If when={props.name === "general-glass"}>
          {() => {
            const s = () => stage().scale;
            const pulse = () => tick() % 2 === 1;
            return (
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: 408 * s(),
                  top: 60 * s(),
                  width: 8 * s(),
                  height: 8 * s(),
                  borderRadius: 999,
                  backgroundColor: ready() ? pal().mint : pal().amber,
                  opacity: pulse() ? 1 : 0.45,
                  transform: [{ scale: pulse() ? 1.08 : 0.9 }],
                  transitionProperty: "transform, opacity",
                  transitionDuration: 720,
                  transitionTimingFunction: "ease-in-out",
                }}
              />
            );
          }}
        </If>

        {/* 11-14. Overview cards & hero: quiet ambient live indicator */}
        <If
          when={
            props.name === "hero-workspace" ||
            props.name === "card-window" ||
            props.name === "card-mouse" ||
            props.name === "card-launcher"
          }
        >
          {() => {
            const s = () => stage().scale;
            const alt = () => tick() % 2 === 1;
            const pos = () => {
              if (props.name === "hero-workspace") {
                return { x: (alt() ? 136 : 124) * s(), y: (alt() ? 64 : 68) * s(), color: accent() };
              }
              if (props.name === "card-window") {
                return { x: (alt() ? 148 : 134) * s(), y: (alt() ? 59 : 53) * s(), color: accent() };
              }
              if (props.name === "card-mouse") {
                return { x: (alt() ? 186 : 134) * s(), y: (alt() ? 52 : 34) * s(), color: mint() };
              }
              return { x: (alt() ? 116 : 51) * s(), y: (alt() ? 24 : 28) * s(), color: accent() };
            };
            return (
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: -3.5 * s(),
                  top: -3.5 * s(),
                  width: 7 * s(),
                  height: 7 * s(),
                  borderRadius: 999,
                  backgroundColor: pos().color,
                  opacity: ready() ? 0.9 : 0.45,
                  transform: [{ translateX: pos().x }, { translateY: pos().y }],
                  transitionProperty: "transform, opacity",
                  transitionDuration: 900,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            );
          }}
        </If>
      </View>
    </View>
  );
}
