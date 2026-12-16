import { Image, View, type ViewStyle } from "nsh";
import { isDarkMode } from "../theme/tokens";

export type IllustrationName =
  | "hero-workspace"
  | "card-window"
  | "card-mouse"
  | "card-launcher"
  | "window-drag"
  | "window-quadrants"
  | "window-polish"
  | "mouse-scroll"
  | "mouse-pointer"
  | "mouse-buttons"
  | "launcher-space-hold"
  | "launcher-tap-hold-timeline"
  | "launcher-hud-pan"
  | "general-glass";

interface FlatPalette {
  /** Primary crisp flat hairline stroke */
  line: string;
  /** Subtle guide / dashed / divider stroke */
  lineSoft: string;
  /** Quiet flat fill for primary shapes (windows, mouse, keycaps) */
  fill: string;
  /** Muted secondary fill for ghost / inactive shapes */
  fillMuted: string;
  /** Primary neutral ink for glyphs & labels */
  ink: string;
  /** Soft neutral ink for secondary marks */
  inkSoft: string;
  /** Understated slate-cobalt accent */
  accent: string;
  accentFill: string;
  accentLine: string;
  /** Quiet celadon-mint accent */
  mint: string;
  mintFill: string;
  mintLine: string;
  /** Muted rose for suppressed/cancelled signal */
  rose: string;
  roseFill: string;
}

function flatPalette(dark: boolean): FlatPalette {
  if (dark) {
    return {
      line: "rgba(226, 232, 240, 0.24)",
      lineSoft: "rgba(226, 232, 240, 0.11)",
      fill: "rgba(255, 255, 255, 0.048)",
      fillMuted: "rgba(255, 255, 255, 0.022)",
      ink: "rgba(241, 245, 249, 0.86)",
      inkSoft: "rgba(148, 163, 184, 0.56)",
      accent: "#7AA8F8",
      accentFill: "rgba(122, 168, 248, 0.11)",
      accentLine: "rgba(122, 168, 248, 0.48)",
      mint: "#5CC6A2",
      mintFill: "rgba(92, 198, 162, 0.11)",
      mintLine: "rgba(92, 198, 162, 0.48)",
      rose: "#E58094",
      roseFill: "rgba(229, 128, 148, 0.12)",
    };
  }
  return {
    line: "rgba(15, 23, 42, 0.17)",
    lineSoft: "rgba(15, 23, 42, 0.085)",
    fill: "rgba(255, 255, 255, 0.82)",
    fillMuted: "rgba(15, 23, 42, 0.032)",
    ink: "#334155",
    inkSoft: "#94A3B8",
    accent: "#3B6FD8",
    accentFill: "rgba(59, 111, 216, 0.08)",
    accentLine: "rgba(59, 111, 216, 0.42)",
    mint: "#2F9E77",
    mintFill: "rgba(47, 158, 119, 0.08)",
    mintLine: "rgba(47, 158, 119, 0.42)",
    rose: "#D45B72",
    roseFill: "rgba(212, 91, 114, 0.08)",
  };
}

const FONT_STACK = "Helvetica Neue, Arial, sans-serif";

function svgDoc(w: number, h: number, body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">${body}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Crisp flat geometric vector glyphs for macOS modifier symbols (no font fallback). */
function vectorKeyGlyph(symbol: string, cx: number, cy: number, size: number, color: string): string | null {
  const s = size / 12;
  const sw = Math.max(1.1, 1.25 * s).toFixed(2);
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
  if (symbol === "␣") {
    const dx = 4.5 * s;
    const y0 = cy - 0.5 * s;
    const y1 = cy + 2.1 * s;
    return `<path d="M${(cx - dx).toFixed(1)} ${y0.toFixed(1)} V${y1.toFixed(1)} H${(cx + dx).toFixed(1)} V${y0.toFixed(1)}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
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
  opts?: { active?: boolean; radius?: number; fontSize?: number; barOnly?: boolean },
): string {
  const r = opts?.radius ?? 7.5;
  const active = opts?.active ?? false;
  const fs = opts?.fontSize ?? 11;
  const fill = active ? p.accentFill : p.fill;
  const stroke = active ? p.accentLine : p.line;
  const color = active ? p.accent : p.ink;
  const glyph = label ? vectorKeyGlyph(label, x + w / 2, y + h / 2, fs, color) : null;

  const inner = opts?.barOnly
    ? `<rect x="${x + w * 0.37}" y="${y + (h - 2) / 2}" width="${w * 0.26}" height="2" rx="1" fill="${active ? p.accent : p.inkSoft}" opacity="0.72"/>`
    : glyph
      ? glyph
      : label
        ? `<text x="${x + w / 2}" y="${y + h / 2 + fs * 0.34}" text-anchor="middle" font-family="${FONT_STACK}" font-size="${fs}" font-weight="500" letter-spacing="${label.length > 2 ? 1.1 : 0}" fill="${color}">${label}</text>`
        : "";

  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.15"/>
  ${inner}`;
}

/** Pure flat minimalist window schematic — clean hairline + quiet flat tint. */
function flatWindow(
  p: FlatPalette,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { accent?: boolean; radius?: number; chrome?: boolean; bars?: boolean },
): string {
  const r = opts?.radius ?? 10;
  const accent = opts?.accent ?? false;
  const chrome = opts?.chrome !== false;
  const bars = chrome && opts?.bars !== false;
  const tb = Math.min(16, h * 0.24);
  const fill = accent ? p.accentFill : p.fill;
  const stroke = accent ? p.accentLine : p.line;

  const chromeParts = chrome
    ? `<line x1="${x}" y1="${y + tb}" x2="${x + w}" y2="${y + tb}" stroke="${p.lineSoft}" stroke-width="1"/>
  <circle cx="${x + 10}" cy="${y + tb / 2}" r="1.7" fill="${p.inkSoft}" opacity="0.55"/>
  <circle cx="${x + 16.5}" cy="${y + tb / 2}" r="1.7" fill="${p.inkSoft}" opacity="0.55"/>
  <circle cx="${x + 23}" cy="${y + tb / 2}" r="1.7" fill="${p.inkSoft}" opacity="0.55"/>`
    : "";

  const barParts = bars
    ? `<rect x="${x + 12}" y="${y + tb + 10}" width="${Math.round(w * 0.30)}" height="3.5" rx="1.75" fill="${p.line}"/>
  <rect x="${x + 12}" y="${y + tb + 19}" width="${Math.round(w * 0.50)}" height="2.8" rx="1.4" fill="${p.lineSoft}"/>
  <rect x="${x + 12}" y="${y + tb + 26.5}" width="${Math.round(w * 0.36)}" height="2.8" rx="1.4" fill="${p.lineSoft}"/>`
    : "";

  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
  ${chromeParts}
  ${barParts}`;
}

/** Pure flat minimalist mouse diagram — clean capsule contour + solid scroll pill. */
function flatMouse(
  p: FlatPalette,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { wheelTone?: "accent" | "mint"; sideButtons?: boolean },
): string {
  const rx = w / 2;
  const cx = x + w / 2;
  const wheelW = Math.max(4.5, w * 0.13);
  const wheelH = Math.max(11, h * 0.20);
  const wheelX = cx - wheelW / 2;
  const wheelY = y + h * 0.17;
  const wheelColor = opts?.wheelTone === "mint" ? p.mint : p.accent;

  const sideBtns = opts?.sideButtons
    ? `<rect x="${x - 3}" y="${y + h * 0.28}" width="3.5" height="${h * 0.20}" rx="1.75" fill="${p.accent}"/>
  <rect x="${x - 3}" y="${y + h * 0.52}" width="3.5" height="${h * 0.20}" rx="1.75" fill="${p.mint}"/>`
    : "";

  return `${sideBtns}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${p.fill}" stroke="${p.line}" stroke-width="1.2"/>
  <line x1="${cx}" y1="${y}" x2="${cx}" y2="${y + h * 0.42}" stroke="${p.lineSoft}" stroke-width="1"/>
  <line x1="${x + 1}" y1="${y + h * 0.42}" x2="${x + w - 1}" y2="${y + h * 0.42}" stroke="${p.lineSoft}" stroke-width="1"/>
  <rect x="${wheelX}" y="${wheelY}" width="${wheelW}" height="${wheelH}" rx="${wheelW / 2}" fill="${wheelColor}"/>`;
}

/** Flat minimal precision crosshair indicator. */
function flatReticle(p: FlatPalette, cx: number, cy: number, color: string, fill: string): string {
  return `<circle cx="${cx}" cy="${cy}" r="11" fill="${fill}" stroke="${color}" stroke-width="1" stroke-dasharray="2.5 2.5"/>
  <circle cx="${cx}" cy="${cy}" r="2.6" fill="${color}"/>`;
}

function buildArt(name: IllustrationName, dark: boolean): { uri: string; w: number; h: number } {
  const p = flatPalette(dark);

  switch (name) {
    case "hero-workspace": {
      const w = 276;
      const h = 144;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Rear ghost frame -->
          <rect x="14" y="16" width="110" height="68" rx="10" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1.1" stroke-dasharray="3.5 3"/>
          <!-- Primary flat window -->
          ${flatWindow(p, 38, 24, 126, 72, { accent: true, radius: 11 })}
          ${flatReticle(p, 130, 66, p.accent, p.accentFill)}
          <path d="M130 52v3.5M130 76.5V80M116 66h3.5M140.5 66H144" stroke="${p.accent}" stroke-width="1.15" stroke-linecap="round"/>

          <!-- Minimalist flat mouse + calm smooth wave -->
          ${flatMouse(p, 194, 20, 42, 66, { wheelTone: "mint" })}
          <path d="M248 26 C258 37, 242 50, 253 62 C259 69, 250 77, 256 84" stroke="${p.mint}" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M256 30 C264 40, 250 52, 260 63" stroke="${p.accent}" stroke-width="1.1" stroke-linecap="round" opacity="0.5"/>

          <!-- Flat Spacebar + connected S key -->
          ${flatKeycap(p, 52, 110, 148, 22, "", { active: true, radius: 6.5, barOnly: true })}
          <path d="M202 121 H214 Q224 121 224 111 V110" stroke="${p.accentLine}" stroke-width="1.15" stroke-dasharray="3 2.5" stroke-linecap="round"/>
          ${flatKeycap(p, 224, 98, 28, 24, "S", { active: true, fontSize: 11, radius: 6.5 })}`,
        ),
      };
    }

    case "card-window": {
      const w = 232;
      const h = 102;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Ghost origin window -->
          <rect x="20" y="16" width="82" height="50" rx="9" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1.1" stroke-dasharray="3 3"/>
          <!-- Destination flat window -->
          ${flatWindow(p, 84, 22, 116, 60, { accent: true, radius: 10 })}
          <!-- Clean motion arc -->
          <path d="M54 41 Q88 18 138 56" stroke="${p.accent}" stroke-width="1.25" stroke-dasharray="3 2.5" stroke-linecap="round"/>
          <circle cx="54" cy="41" r="2.4" fill="${p.accent}" opacity="0.5"/>
          ${flatReticle(p, 140, 57, p.accent, p.accentFill)}
          <!-- Bottom-right resize arrow -->
          <path d="M184 67 L192 75 M192 69.5 V75 H186.5" stroke="${p.accent}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Flat modifier keycaps -->
          ${flatKeycap(p, 20, 68, 23, 19, "⌃", { fontSize: 9.5, radius: 5.5 })}
          ${flatKeycap(p, 47, 68, 23, 19, "⌘", { active: true, fontSize: 9.5, radius: 5.5 })}`,
        ),
      };
    }

    case "card-mouse": {
      const w = 232;
      const h = 102;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Flat mouse -->
          ${flatMouse(p, 24, 18, 40, 64, { wheelTone: "mint" })}
          <!-- Discrete steps fading into clean smooth curve -->
          <path d="M80 72 H94 V60 H108" stroke="${p.lineSoft}" stroke-width="1.2" stroke-dasharray="2.5 2.5" stroke-linejoin="round"/>
          <path d="M108 60 C124 60, 128 28, 152 28 C174 28, 180 56, 200 56 C208 56, 213 49, 218 44 L218 78 L108 78 Z" fill="${p.mintFill}"/>
          <path d="M108 60 C124 60, 128 28, 152 28 C174 28, 180 56, 200 56 C208 56, 213 49, 218 44" stroke="${p.mint}" stroke-width="1.7" stroke-linecap="round"/>
          <!-- Minimal tangent crest indicator -->
          <line x1="136" y1="28" x2="168" y2="28" stroke="${p.mintLine}" stroke-width="1"/>
          <circle cx="152" cy="28" r="3" fill="${p.mint}"/>`,
        ),
      };
    }

    case "card-launcher": {
      const w = 232;
      const h = 102;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Three flat floating keycaps -->
          ${flatKeycap(p, 38, 16, 36, 26, "S", { active: true, fontSize: 11.5, radius: 7 })}
          ${flatKeycap(p, 98, 12, 36, 26, "F", { fontSize: 11.5, radius: 7 })}
          ${flatKeycap(p, 158, 16, 36, 26, "T", { fontSize: 11.5, radius: 7 })}
          <!-- Clean dashed links -->
          <path d="M56 44 Q74 56 96 63" stroke="${p.accentLine}" stroke-width="1.15" stroke-dasharray="2.5 2.5"/>
          <line x1="116" y1="40" x2="116" y2="61" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
          <path d="M176 44 Q158 56 136 63" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
          <!-- Flat Spacebar -->
          ${flatKeycap(p, 44, 63, 144, 22, "", { active: true, radius: 7, barOnly: true })}`,
        ),
      };
    }

    case "window-drag": {
      const w = 640;
      const h = 112;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Flat modifier keys -->
          ${flatKeycap(p, 48, 36, 46, 38, "⌃", { active: true, fontSize: 15, radius: 9 })}
          <path d="M105 55 H115 M110 50 V60" stroke="${p.inkSoft}" stroke-width="1.25" stroke-linecap="round"/>
          ${flatKeycap(p, 126, 36, 46, 38, "⌘", { active: true, fontSize: 15, radius: 9 })}
          <!-- Ghost origin frame -->
          <rect x="224" y="20" width="138" height="72" rx="11" fill="${p.fillMuted}" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="4 3"/>
          <line x1="224" y1="36" x2="362" y2="36" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>
          <!-- Destination flat window -->
          ${flatWindow(p, 412, 18, 172, 76, { accent: true, radius: 11 })}
          <!-- Trajectory curve -->
          <path d="M296 58 Q372 16 502 59" stroke="${p.accent}" stroke-width="1.45" stroke-dasharray="4 3" stroke-linecap="round"/>
          <circle cx="296" cy="58" r="3" fill="${p.accent}" opacity="0.5"/>
          ${flatReticle(p, 506, 60, p.accent, p.accentFill)}
          <path d="M506 46v3.5M506 70.5V74M492 60h3.5M516.5 60H520" stroke="${p.accent}" stroke-width="1.2" stroke-linecap="round"/>`,
        ),
      };
    }

    case "window-quadrants": {
      const w = 640;
      const h = 112;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Outer expansion dashed preview -->
          <rect x="196" y="10" width="264" height="92" rx="13" fill="none" stroke="${p.accentLine}" stroke-width="1.1" stroke-dasharray="4 4"/>
          <!-- Core 3x3 flat quadrant window (no titlebar dots) -->
          ${flatWindow(p, 210, 16, 212, 78, { accent: false, radius: 10, chrome: false })}
          <!-- 3x3 division grid lines -->
          <line x1="281" y1="16" x2="281" y2="94" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>
          <line x1="352" y1="16" x2="352" y2="94" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>
          <line x1="210" y1="42" x2="422" y2="42" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>
          <line x1="210" y1="68" x2="422" y2="68" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>
          <!-- Active bottom-right quadrant fill -->
          <rect x="353" y="69" width="68" height="24" rx="5" fill="${p.accentFill}"/>
          <circle cx="387" cy="81" r="3.2" fill="${p.accent}"/>
          <!-- Outward stretch arrow -->
          <path d="M414 86 L446 98 M446 91 V98 H439" stroke="${p.accent}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Minimal edge/corner direction arrows -->
          <path d="M220 26 L227 33 M220 26 H225.5 M220 26 V31.5" stroke="${p.inkSoft}" stroke-width="1.1" stroke-linecap="round"/>
          <path d="M412 26 L405 33 M412 26 H406.5 M412 26 V31.5" stroke="${p.inkSoft}" stroke-width="1.1" stroke-linecap="round"/>
          <path d="M220 84 L227 77 M220 84 H225.5 M220 84 V78.5" stroke="${p.inkSoft}" stroke-width="1.1" stroke-linecap="round"/>
          <path d="M316 22 V30 M313 25 L316 22 L319 25" stroke="${p.inkSoft}" stroke-width="1.1" stroke-linecap="round"/>
          <path d="M316 88 V80 M313 85 L316 88 L319 85" stroke="${p.inkSoft}" stroke-width="1.1" stroke-linecap="round"/>`,
        ),
      };
    }

    case "window-polish": {
      const w = 640;
      const h = 92;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Flat smooth frame pacing curve -->
          <path d="M36 64 C82 64, 92 26, 140 26 C188 26, 198 60, 244 60 C272 60, 286 40, 304 40 L304 76 L36 76 Z" fill="${p.mintFill}"/>
          <path d="M36 64 C82 64, 92 26, 140 26 C188 26, 198 60, 244 60 C272 60, 286 40, 304 40" stroke="${p.mint}" stroke-width="1.75" stroke-linecap="round"/>
          <circle cx="140" cy="26" r="3" fill="${p.mint}"/>
          <!-- Center divider -->
          <line x1="326" y1="16" x2="326" y2="76" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: ESC keycap + elastic snap-back -->
          ${flatKeycap(p, 354, 30, 50, 32, "ESC", { active: true, fontSize: 10, radius: 7.5 })}
          <rect x="436" y="26" width="68" height="40" rx="8" fill="${p.fillMuted}" stroke="${p.accentLine}" stroke-width="1.15" stroke-dasharray="3 3"/>
          ${flatWindow(p, 534, 26, 68, 40, { radius: 8, bars: false })}
          <path d="M566 24 Q520 5 474 23" stroke="${p.accent}" stroke-width="1.35" stroke-linecap="round"/>
          <path d="M474 23 L480.5 19.5 M474 23 L479 28" stroke="${p.accent}" stroke-width="1.35" stroke-linecap="round"/>`,
        ),
      };
    }

    case "mouse-scroll": {
      const w = 640;
      const h = 112;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Flat mouse with scroll direction arrows -->
          ${flatMouse(p, 38, 21, 44, 68, { wheelTone: "mint" })}
          <path d="M60 10 V15 M57.5 12.5 L60 10 L62.5 12.5" stroke="${p.mint}" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M60 101 V96 M57.5 98.5 L60 101 L62.5 98.5" stroke="${p.mint}" stroke-width="1.2" stroke-linecap="round"/>
          <!-- Raw discrete steps -->
          <path d="M116 80 H142 V62 H168 V44 H194" stroke="${p.line}" stroke-width="1.3" stroke-dasharray="3 2.5" stroke-linejoin="round"/>
          <!-- Arrow -->
          <path d="M214 56 H244 M238.5 51.5 L244 56 L238.5 60.5" stroke="${p.mint}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Flat smooth interpolation curve -->
          <path d="M264 82 C298 82, 310 24, 368 24 C412 24, 428 44, 468 44 L468 86 L264 86 Z" fill="${p.mintFill}"/>
          <path d="M264 82 C298 82, 310 24, 368 24 C412 24, 428 44, 468 44" stroke="${p.mint}" stroke-width="1.8" stroke-linecap="round"/>
          <line x1="346" y1="24" x2="390" y2="24" stroke="${p.mintLine}" stroke-width="1"/>
          <circle cx="368" cy="24" r="3.2" fill="${p.mint}"/>
          <!-- Divider + untouched flat Trackpad -->
          <line x1="496" y1="18" x2="496" y2="94" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="520" y="26" width="86" height="58" rx="11" fill="${p.fill}" stroke="${p.line}" stroke-width="1.2"/>
          <circle cx="563" cy="55" r="10.5" stroke="${p.line}" stroke-width="1" stroke-dasharray="2.5 2.5"/>
          <circle cx="563" cy="55" r="2.4" fill="${p.inkSoft}"/>`,
        ),
      };
    }

    case "mouse-pointer": {
      const w = 640;
      const h = 98;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Flat 1:1 Linear vs S-Curve chart -->
          <line x1="64" y1="78" x2="262" y2="78" stroke="${p.line}" stroke-width="1.1"/>
          <line x1="64" y1="18" x2="64" y2="78" stroke="${p.line}" stroke-width="1.1"/>
          <polygon points="64,78 252,22 252,78" fill="${p.accentFill}"/>
          <path d="M64 78 C128 76, 174 60, 252 22" stroke="${p.line}" stroke-width="1.25" stroke-dasharray="3.5 3"/>
          <line x1="64" y1="78" x2="252" y2="22" stroke="${p.accent}" stroke-width="1.8" stroke-linecap="round"/>
          <circle cx="64" cy="78" r="2.8" fill="${p.accent}"/>
          <circle cx="252" cy="22" r="3.2" fill="${p.accent}"/>
          <!-- Center divider -->
          <line x1="320" y1="16" x2="320" y2="82" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: Clean flat debounce pulse waveform -->
          <line x1="364" y1="72" x2="586" y2="72" stroke="${p.lineSoft}" stroke-width="1"/>
          <path d="M372 72 H406 V28 H444 V72 H474" stroke="${p.mint}" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"/>
          <path d="M474 72 H490 V44 H510 V72 H578" stroke="${p.rose}" stroke-width="1.35" stroke-dasharray="3 2.5" stroke-linejoin="round"/>
          <circle cx="500" cy="48" r="11" fill="${p.roseFill}" stroke="${p.rose}" stroke-width="1.1"/>
          <line x1="493.5" y1="41.5" x2="506.5" y2="54.5" stroke="${p.rose}" stroke-width="1.25" stroke-linecap="round"/>`,
        ),
      };
    }

    case "mouse-buttons": {
      const w = 640;
      const h = 100;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Flat mouse with side switches -->
          ${flatMouse(p, 134, 15, 54, 70, { wheelTone: "accent", sideButtons: true })}
          <!-- Clean orthogonal callout lines -->
          <path d="M188 31 H256 L270 23 H322" stroke="${p.line}" stroke-width="1.1"/>
          <path d="M188 49 H322" stroke="${p.accentLine}" stroke-width="1.2"/>
          <path d="M188 66 H256 L270 75 H322" stroke="${p.mintLine}" stroke-width="1.2"/>
          <!-- Three flat minimalist action capsules -->
          <rect x="328" y="12" width="166" height="22" rx="7" fill="${p.fill}" stroke="${p.line}" stroke-width="1.1"/>
          <rect x="340" y="18" width="9.5" height="9.5" rx="2" stroke="${p.inkSoft}" stroke-width="1.1"/>
          <rect x="353.5" y="18" width="9.5" height="9.5" rx="2" stroke="${p.inkSoft}" stroke-width="1.1"/>
          <rect x="367" y="18" width="9.5" height="9.5" rx="2" stroke="${p.inkSoft}" stroke-width="1.1"/>
          <rect x="390" y="21.5" width="84" height="3" rx="1.5" fill="${p.lineSoft}"/>

          <rect x="328" y="38" width="166" height="22" rx="7" fill="${p.accentFill}" stroke="${p.accentLine}" stroke-width="1.1"/>
          <path d="M342 49 H356 M351 45 L356 49 L351 53" stroke="${p.accent}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
          <rect x="370" y="47.5" width="102" height="3" rx="1.5" fill="${p.accentLine}" opacity="0.45"/>

          <rect x="328" y="64" width="166" height="22" rx="7" fill="${p.mintFill}" stroke="${p.mintLine}" stroke-width="1.1"/>
          <path d="M356 75 H342 M347 71 L342 75 L347 79" stroke="${p.mint}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
          <rect x="370" y="73.5" width="102" height="3" rx="1.5" fill="${p.mintLine}" opacity="0.45"/>`,
        ),
      };
    }

    case "launcher-space-hold": {
      const w = 640;
      const h = 128;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Four crisp flat command pills -->
          <!-- S: Browser compass -->
          <rect x="86" y="14" width="94" height="36" rx="10" fill="${p.accentFill}" stroke="${p.accentLine}" stroke-width="1.15"/>
          ${flatKeycap(p, 94, 21, 22, 22, "S", { active: true, fontSize: 10.5, radius: 5.5 })}
          <circle cx="148" cy="32" r="8.5" stroke="${p.accent}" stroke-width="1.2"/>
          <path d="M144.5 35.5 L151.5 28.5 M148 29 L151.5 28.5 L151 32" stroke="${p.accent}" stroke-width="1.2" stroke-linecap="round"/>

          <!-- F: Finder folder -->
          <rect x="204" y="12" width="94" height="36" rx="10" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          ${flatKeycap(p, 212, 19, 22, 22, "F", { fontSize: 10.5, radius: 5.5 })}
          <rect x="256" y="23" width="17" height="13.5" rx="3" stroke="${p.inkSoft}" stroke-width="1.2"/>
          <line x1="256" y1="28" x2="273" y2="28" stroke="${p.inkSoft}" stroke-width="1.1"/>

          <!-- T: Terminal -->
          <rect x="342" y="12" width="94" height="36" rx="10" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          ${flatKeycap(p, 350, 19, 22, 22, "T", { fontSize: 10.5, radius: 5.5 })}
          <path d="M394 26 L399.5 30 L394 34 M403 34 H409" stroke="${p.inkSoft}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>

          <!-- D: Downloads -->
          <rect x="460" y="14" width="94" height="36" rx="10" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          ${flatKeycap(p, 468, 21, 22, 22, "D", { fontSize: 10.5, radius: 5.5 })}
          <path d="M519 25 V35 M515.5 31.5 L519 35.5 L522.5 31.5 M513.5 39 H524.5" stroke="${p.inkSoft}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>

          <!-- Clean dashed links -->
          <path d="M133 52 Q172 70 240 82" stroke="${p.accentLine}" stroke-width="1.15" stroke-dasharray="3 2.5"/>
          <path d="M251 50 Q268 66 288 80" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="3 2.5"/>
          <path d="M389 50 Q372 66 352 80" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="3 2.5"/>
          <path d="M507 52 Q468 70 400 82" stroke="${p.line}" stroke-width="1.1" stroke-dasharray="3 2.5"/>

          <!-- Flat bottom keyboard row -->
          ${flatKeycap(p, 118, 82, 46, 32, "⌘", { fontSize: 13.5, radius: 8 })}
          ${flatKeycap(p, 174, 80, 292, 36, "SPACE", { active: true, fontSize: 10, radius: 9 })}
          ${flatKeycap(p, 476, 82, 46, 32, "⌥", { fontSize: 13.5, radius: 8 })}`,
        ),
      };
    }

    case "launcher-tap-hold-timeline": {
      const w = 640;
      const h = 118;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Lane 1: Rollover (Space releases before W -> Flushed typing) -->
          <line x1="28" y1="33" x2="436" y2="33" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="44" y="15" width="144" height="15" rx="5" fill="${p.fill}" stroke="${p.line}" stroke-width="1.1"/>
          <text x="116" y="25.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="8.5" font-weight="600" letter-spacing="0.8" fill="${p.inkSoft}">SPACE</text>
          <rect x="136" y="34" width="152" height="15" rx="5" fill="${p.mintFill}" stroke="${p.mintLine}" stroke-width="1.1"/>
          <text x="212" y="44.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="9" font-weight="600" fill="${p.mint}">W</text>
          <line x1="188" y1="11" x2="188" y2="52" stroke="${p.mintLine}" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
          <path d="M318 32 H384 M378.5 28 L384 32 L378.5 36" stroke="${p.mint}" stroke-width="1.35" stroke-linecap="round"/>
          ${flatKeycap(p, 408, 19, 44, 24, "␣", { fontSize: 11.5, radius: 6 })}
          ${flatKeycap(p, 460, 19, 28, 24, "W", { fontSize: 10.5, radius: 6 })}
          <circle cx="520" cy="31" r="9.5" fill="${p.mintFill}" stroke="${p.mintLine}" stroke-width="1.1"/>
          <path d="M515.5 31.5 L519 35 L525 28" stroke="${p.mint}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>

          <!-- Lane separator -->
          <line x1="28" y1="59" x2="612" y2="59" stroke="${p.lineSoft}" stroke-width="1" stroke-dasharray="3 3"/>

          <!-- Lane 2: Intentional Chord (S releases inside Space -> Instant Launch) -->
          <line x1="28" y1="88" x2="436" y2="88" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="44" y="70" width="244" height="15" rx="5" fill="${p.accentFill}" stroke="${p.accentLine}" stroke-width="1.1"/>
          <text x="166" y="80.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="8.5" font-weight="600" letter-spacing="0.8" fill="${p.accent}">SPACE HOLD</text>
          <rect x="118" y="89" width="94" height="15" rx="5" fill="${p.fill}" stroke="${p.accentLine}" stroke-width="1.15"/>
          <text x="165" y="99.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="9" font-weight="600" fill="${p.accent}">S</text>
          <line x1="212" y1="66" x2="212" y2="107" stroke="${p.accentLine}" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>
          <path d="M318 87 H384 M378.5 83 L384 87 L378.5 91" stroke="${p.accent}" stroke-width="1.35" stroke-linecap="round"/>
          <rect x="408" y="73" width="124" height="28" rx="8.5" fill="${p.accentFill}" stroke="${p.accentLine}" stroke-width="1.15"/>
          <circle cx="426" cy="87" r="3" fill="${p.accent}"/>
          <rect x="438" y="84.5" width="54" height="4.5" rx="2.25" fill="${p.accentLine}" opacity="0.55"/>
          <path d="M508 87 H518 M514 83 L518 87 L514 91" stroke="${p.accent}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`,
        ),
      };
    }

    case "launcher-hud-pan": {
      const w = 640;
      const h = 92;
      return {
        w,
        h,
        uri: svgDoc(
          w,
          h,
          `<!-- Left: Flat floating HUD bar over muted window -->
          <rect x="34" y="14" width="256" height="64" rx="10" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="56" y="30" width="212" height="32" rx="9" fill="${p.fill}" stroke="${p.accentLine}" stroke-width="1.15"/>
          ${flatKeycap(p, 68, 37, 22, 18, "S", { active: true, fontSize: 9.5, radius: 5 })}
          <rect x="96" y="44.5" width="26" height="3" rx="1.5" fill="${p.line}"/>
          ${flatKeycap(p, 134, 37, 22, 18, "F", { fontSize: 9.5, radius: 5 })}
          <rect x="162" y="44.5" width="26" height="3" rx="1.5" fill="${p.line}"/>
          ${flatKeycap(p, 200, 37, 22, 18, "T", { fontSize: 9.5, radius: 5 })}
          <rect x="228" y="44.5" width="26" height="3" rx="1.5" fill="${p.line}"/>
          <!-- Center divider -->
          <line x1="320" y1="16" x2="320" y2="76" stroke="${p.lineSoft}" stroke-width="1"/>
          <!-- Right: Space + flat canvas pan -->
          ${flatKeycap(p, 352, 32, 78, 28, "SPACE", { fontSize: 9, radius: 6.5 })}
          <path d="M440 46 H448 M444 42 V50" stroke="${p.inkSoft}" stroke-width="1.2" stroke-linecap="round"/>
          ${flatWindow(p, 458, 21, 132, 50, { radius: 9, chrome: false })}
          <circle cx="524" cy="46" r="12" fill="${p.accentFill}"/>
          <path d="M524 37 V55 M515 46 H533 M521 40 L524 37 L527 40 M521 52 L524 55 L527 52 M518 43 L515 46 L518 49 M530 43 L533 46 L530 49" stroke="${p.accent}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>`,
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
          `<!-- Top flat macOS menu bar strip -->
          <rect x="34" y="16" width="572" height="22" rx="7" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          <circle cx="50" cy="27" r="2.8" fill="${p.inkSoft}" opacity="0.5"/>
          <rect x="64" y="25" width="36" height="4" rx="2" fill="${p.lineSoft}"/>
          <rect x="110" y="25" width="28" height="4" rx="2" fill="${p.lineSoft}"/>
          <!-- Highlighted menu bar slot -->
          <rect x="448" y="19.5" width="40" height="15" rx="4.5" fill="${p.accentFill}" stroke="${p.accentLine}" stroke-width="1"/>
          <rect x="462" y="23.5" width="12" height="7" rx="1.8" stroke="${p.accent}" stroke-width="1.1"/>
          <rect x="500" y="25" width="46" height="4" rx="2" fill="${p.lineSoft}"/>
          <rect x="556" y="25" width="32" height="4" rx="2" fill="${p.lineSoft}"/>
          <!-- Flat hanging popover -->
          <rect x="394" y="46" width="152" height="36" rx="10" fill="${p.fill}" stroke="${p.accentLine}" stroke-width="1.15"/>
          <circle cx="412" cy="64" r="3.8" fill="${p.mint}"/>
          <rect x="424" y="58.5" width="68" height="4" rx="2" fill="${p.line}"/>
          <rect x="424" y="67" width="98" height="3" rx="1.5" fill="${p.lineSoft}"/>
          <!-- Left layered flat cards -->
          <rect x="56" y="48" width="126" height="34" rx="9" fill="${p.fillMuted}" stroke="${p.lineSoft}" stroke-width="1"/>
          <rect x="82" y="54" width="146" height="34" rx="9" fill="${p.fill}" stroke="${p.line}" stroke-width="1.15"/>
          <circle cx="101" cy="71" r="3.5" fill="${p.accent}"/>
          <rect x="114" y="69" width="88" height="3.5" rx="1.75" fill="${p.line}"/>`,
        ),
      };
    }
  }
}

const CACHE = new Map<string, { uri: string; w: number; h: number }>();

function getArtwork(name: IllustrationName, dark: boolean) {
  const key = `${name}:${dark ? "d" : "l"}`;
  let hit = CACHE.get(key);
  if (!hit) {
    hit = buildArt(name, dark);
    CACHE.set(key, hit);
  }
  return hit;
}

export interface FeatureIllustrationProps {
  name: IllustrationName;
  height?: number;
  width?: number | `${number}%`;
  style?: ViewStyle;
}

/**
 * Understated flat editorial SVG guide diagram.
 * Strictly flat — no drop shadows, no 3D bevels, no glowing orbs — so the
 * native macOS Liquid Glass UI surfaces stay the sole material hero.
 */
export function FeatureIllustration(props: FeatureIllustrationProps) {
  const art = () => getArtwork(props.name, isDarkMode());

  return (
    <View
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
      <Image
        src={art().uri}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
        }}
      />
    </View>
  );
}
