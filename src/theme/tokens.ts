import { colorScheme, LayoutAnimation, platform, type ViewStyle } from "nsh";

export interface BetterMacPalette {
  isDark: boolean;
  canvasBg: string;
  canvasGradient: string;
  sidebarBg: string;
  sidebarTint: string;
  sidebarSheen: string;
  sidebarBorder: string;
  sidebarTopSheen: string;
  sidebarShadow: string;
  cardBg: string;
  cardGlassTint: string;
  cardSheen: string;
  cardBorder: string;
  cardTopSheen: string;
  cardInnerDivider: string;
  stageBg: string;
  controlBg: string;
  controlHoverBg: string;
  controlBorder: string;
  pillSheen: string;
  pillPrimarySheen: string;
  pillPrimaryTint: string;
  pillDangerSheen: string;
  pillDangerTint: string;
  segmentWellBg: string;
  segmentActiveBg: string;
  segmentActiveSheen: string;
  segmentActiveBorder: string;
  navActiveBg: string;
  navActiveTint: string;
  navActiveSheen: string;
  navHoverBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  switchOffTrack: string;
  switchOnTrack: string;
  switchThumb: string;
  shadowCard: string;
  shadowPill: string;
  shadowThumb: string;
  popupBg: string;
}

export function isDarkMode(): boolean {
  return colorScheme() === "dark";
}

export function supportsLiquidGlass(): boolean {
  if (platform.os !== "macos" && platform.os !== "ios") return false;
  const major = Number.parseInt(platform.version, 10);
  return Number.isFinite(major) && major >= 26;
}

export function usePalette(): BetterMacPalette {
  const dark = isDarkMode();
  if (dark) {
    return {
      isDark: true,
      // Translucent obsidian-slate canvas with subtle atmospheric optical caustics
      canvasBg: "rgba(11, 14, 21, 0.72)",
      canvasGradient:
        "radial-gradient(circle at 14% 12%, rgba(56, 130, 246, 0.16) 0%, transparent 46%), radial-gradient(circle at 88% 18%, rgba(45, 212, 191, 0.09) 0%, transparent 42%), radial-gradient(circle at 52% 96%, rgba(99, 102, 241, 0.11) 0%, transparent 50%)",
      sidebarBg: "rgba(22, 27, 38, 0.56)",
      sidebarTint: "rgba(22, 27, 39, 0.42)",
      sidebarSheen:
        "linear-gradient(168deg, rgba(255, 255, 255, 0.085) 0%, rgba(255, 255, 255, 0.015) 42%, rgba(15, 23, 42, 0.08) 100%)",
      sidebarBorder: "rgba(255, 255, 255, 0.12)",
      sidebarTopSheen: "rgba(255, 255, 255, 0.28)",
      sidebarShadow: "0 18px 42px rgba(0, 0, 0, 0.38), 0 1px 0 rgba(255, 255, 255, 0.12) inset",
      cardBg: "rgba(24, 29, 41, 0.54)",
      cardGlassTint: "rgba(24, 30, 42, 0.36)",
      cardSheen:
        "linear-gradient(160deg, rgba(255, 255, 255, 0.075) 0%, rgba(255, 255, 255, 0.01) 46%, rgba(148, 163, 184, 0.03) 100%)",
      cardBorder: "rgba(255, 255, 255, 0.105)",
      cardTopSheen: "rgba(255, 255, 255, 0.24)",
      cardInnerDivider: "rgba(255, 255, 255, 0.075)",
      stageBg: "rgba(255, 255, 255, 0.02)",
      // Clear dark crystal glass controls (crisp edge, never milky/muddy)
      controlBg: "rgba(255, 255, 255, 0.065)",
      controlHoverBg: "rgba(255, 255, 255, 0.12)",
      controlBorder: "rgba(255, 255, 255, 0.14)",
      pillSheen:
        "linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.02) 55%, rgba(255, 255, 255, 0.04) 100%)",
      pillPrimarySheen:
        "linear-gradient(180deg, rgba(130, 178, 245, 0.34) 0%, rgba(56, 114, 214, 0.46) 55%, rgba(42, 92, 188, 0.54) 100%)",
      pillPrimaryTint: "rgba(59, 122, 224, 0.34)",
      pillDangerSheen:
        "linear-gradient(180deg, rgba(251, 113, 133, 0.22) 0%, rgba(225, 29, 72, 0.14) 100%)",
      pillDangerTint: "rgba(244, 63, 94, 0.20)",
      segmentWellBg: "rgba(5, 8, 15, 0.34)",
      segmentActiveBg: "rgba(255, 255, 255, 0.115)",
      segmentActiveSheen:
        "linear-gradient(180deg, rgba(255, 255, 255, 0.13) 0%, rgba(255, 255, 255, 0.03) 100%)",
      segmentActiveBorder: "rgba(255, 255, 255, 0.20)",
      navActiveBg: "rgba(122, 168, 248, 0.14)",
      navActiveTint: "rgba(104, 156, 244, 0.16)",
      navActiveSheen:
        "linear-gradient(135deg, rgba(255, 255, 255, 0.15) 0%, rgba(122, 168, 248, 0.10) 58%, rgba(255, 255, 255, 0.04) 100%)",
      navHoverBg: "rgba(255, 255, 255, 0.055)",
      textPrimary: "rgba(248, 250, 252, 0.95)",
      textSecondary: "rgba(203, 213, 225, 0.74)",
      textMuted: "rgba(148, 163, 184, 0.60)",
      textOnAccent: "#FFFFFF",
      accent: "#60A5FA",
      accentSoft: "rgba(96, 165, 250, 0.16)",
      accentBorder: "rgba(147, 197, 253, 0.34)",
      success: "#34D399",
      successSoft: "rgba(52, 211, 153, 0.15)",
      warning: "#FBBF24",
      warningSoft: "rgba(251, 191, 36, 0.15)",
      danger: "#FB7185",
      dangerSoft: "rgba(251, 113, 133, 0.14)",
      switchOffTrack: "rgba(255, 255, 255, 0.16)",
      switchOnTrack: "#30D158",
      switchThumb: "#FFFFFF",
      shadowCard: "0 14px 36px rgba(0, 0, 0, 0.32), 0 1px 0 rgba(255, 255, 255, 0.09) inset",
      shadowPill: "0 3px 12px rgba(0, 0, 0, 0.22), 0 1px 0 rgba(255, 255, 255, 0.14) inset",
      shadowThumb: "0 1.5px 4px rgba(0, 0, 0, 0.38)",
      popupBg: "rgba(20, 25, 36, 0.90)",
    };
  }

  return {
    isDark: false,
    // Serene crystalline ice-mist canvas with delicate ambient refraction
    canvasBg: "rgba(236, 241, 249, 0.72)",
    canvasGradient:
      "radial-gradient(circle at 12% 10%, rgba(59, 130, 246, 0.13) 0%, transparent 45%), radial-gradient(circle at 88% 16%, rgba(20, 184, 166, 0.09) 0%, transparent 40%), radial-gradient(circle at 52% 96%, rgba(99, 102, 241, 0.09) 0%, transparent 50%)",
    sidebarBg: "rgba(255, 255, 255, 0.64)",
    sidebarTint: "rgba(255, 255, 255, 0.56)",
    sidebarSheen:
      "linear-gradient(168deg, rgba(255, 255, 255, 0.78) 0%, rgba(244, 248, 255, 0.38) 46%, rgba(232, 240, 252, 0.46) 100%)",
    sidebarBorder: "rgba(15, 23, 42, 0.085)",
    sidebarTopSheen: "rgba(255, 255, 255, 0.98)",
    sidebarShadow: "0 14px 36px rgba(15, 23, 42, 0.075), 0 1px 0 rgba(255, 255, 255, 0.94) inset",
    cardBg: "rgba(255, 255, 255, 0.62)",
    cardGlassTint: "rgba(255, 255, 255, 0.52)",
    cardSheen:
      "linear-gradient(160deg, rgba(255, 255, 255, 0.80) 0%, rgba(255, 255, 255, 0.34) 48%, rgba(238, 244, 254, 0.48) 100%)",
    cardBorder: "rgba(15, 23, 42, 0.08)",
    cardTopSheen: "rgba(255, 255, 255, 0.98)",
    cardInnerDivider: "rgba(15, 23, 42, 0.068)",
    stageBg: "rgba(15, 23, 42, 0.015)",
    controlBg: "rgba(255, 255, 255, 0.60)",
    controlHoverBg: "rgba(255, 255, 255, 0.88)",
    controlBorder: "rgba(15, 23, 42, 0.10)",
    pillSheen:
      "linear-gradient(180deg, rgba(255, 255, 255, 0.90) 0%, rgba(255, 255, 255, 0.46) 55%, rgba(240, 246, 255, 0.64) 100%)",
    pillPrimarySheen:
      "linear-gradient(180deg, rgba(96, 165, 250, 0.92) 0%, rgba(37, 99, 235, 0.92) 55%, rgba(29, 78, 216, 0.96) 100%)",
    pillPrimaryTint: "rgba(37, 99, 235, 0.66)",
    pillDangerSheen:
      "linear-gradient(180deg, rgba(254, 205, 211, 0.74) 0%, rgba(251, 113, 133, 0.30) 100%)",
    pillDangerTint: "rgba(225, 29, 72, 0.15)",
    segmentWellBg: "rgba(15, 23, 42, 0.055)",
    segmentActiveBg: "rgba(255, 255, 255, 0.88)",
    segmentActiveSheen:
      "linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 249, 255, 0.78) 100%)",
    segmentActiveBorder: "rgba(15, 23, 42, 0.08)",
    navActiveBg: "rgba(37, 99, 235, 0.095)",
    navActiveTint: "rgba(59, 130, 246, 0.14)",
    navActiveSheen:
      "linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(219, 234, 254, 0.48) 62%, rgba(191, 219, 254, 0.34) 100%)",
    navHoverBg: "rgba(15, 23, 42, 0.04)",
    textPrimary: "#0F172A",
    textSecondary: "#475569",
    textMuted: "#64748B",
    textOnAccent: "#FFFFFF",
    accent: "#2563EB",
    accentSoft: "rgba(37, 99, 235, 0.10)",
    accentBorder: "rgba(37, 99, 235, 0.24)",
    success: "#059669",
    successSoft: "rgba(16, 185, 129, 0.12)",
    warning: "#D97706",
    warningSoft: "rgba(217, 119, 6, 0.12)",
    danger: "#E11D48",
    dangerSoft: "rgba(225, 29, 72, 0.10)",
    switchOffTrack: "rgba(15, 23, 42, 0.15)",
    switchOnTrack: "#28CD41",
    switchThumb: "#FFFFFF",
    shadowCard: "0 10px 28px rgba(15, 23, 42, 0.055), 0 1px 0 rgba(255, 255, 255, 0.94) inset",
    shadowPill: "0 3px 10px rgba(15, 23, 42, 0.065), 0 1px 0 rgba(255, 255, 255, 0.92) inset",
    shadowThumb: "0 1.5px 4px rgba(15, 23, 42, 0.20)",
    popupBg: "rgba(255, 255, 255, 0.92)",
  };
}

/**
 * Native macOS Liquid Glass card surface (`NSGlassEffectView` + subtle directional sheen
 * + crisp top specular rim).
 */
export function liquidGlassSurface(
  radius = 22,
  options?: { variant?: "regular" | "clear"; tint?: string; sheen?: string },
): ViewStyle {
  const pal = usePalette();
  const variant = options?.variant ?? "regular";

  return {
    borderRadius: radius,
    borderCurve: "continuous",
    backgroundColor: pal.cardBg,
    backgroundImage: options?.sheen ?? pal.cardSheen,
    glassEffect: supportsLiquidGlass() ? variant : "none",
    glassTintColor: options?.tint ?? pal.cardGlassTint,
    borderWidth: 0.5,
    borderColor: pal.cardBorder,
    borderTopColor: pal.cardTopSheen,
    backdropFilter: "blur(28px)",
    boxShadow: pal.shadowCard,
  };
}

/**
 * Tactile macOS Liquid Glass capsule/pill surface for buttons, switches,
 * active nav pills, and sculpted modifier keycaps.
 */
export function liquidGlassPill(
  tone: "glass" | "primary" | "subtle" | "danger" = "glass",
  radius = 999,
): ViewStyle {
  const pal = usePalette();
  const glass = supportsLiquidGlass();

  if (tone === "primary") {
    return {
      borderRadius: radius,
      borderCurve: "continuous",
      backgroundColor: pal.accent,
      backgroundImage: pal.pillPrimarySheen,
      glassEffect: glass ? "regular" : "none",
      glassTintColor: pal.pillPrimaryTint,
      borderWidth: 0.5,
      borderColor: pal.accentBorder,
      borderTopColor: "rgba(255, 255, 255, 0.52)",
      boxShadow: pal.isDark
        ? "0 6px 18px rgba(37, 99, 235, 0.32), 0 1px 0 rgba(255, 255, 255, 0.26) inset"
        : "0 5px 14px rgba(37, 99, 235, 0.24), 0 1px 0 rgba(255, 255, 255, 0.46) inset",
    };
  }

  if (tone === "danger") {
    return {
      borderRadius: radius,
      borderCurve: "continuous",
      backgroundColor: pal.dangerSoft,
      backgroundImage: pal.pillDangerSheen,
      glassEffect: glass ? "clear" : "none",
      glassTintColor: pal.pillDangerTint,
      borderWidth: 0.5,
      borderColor: pal.danger,
      borderTopColor: "rgba(255, 255, 255, 0.30)",
      boxShadow: pal.shadowPill,
    };
  }

  if (tone === "subtle") {
    return {
      borderRadius: radius,
      borderCurve: "continuous",
      backgroundColor: pal.segmentWellBg,
      borderWidth: 0.5,
      borderColor: pal.cardInnerDivider,
    };
  }

  return {
    borderRadius: radius,
    borderCurve: "continuous",
    backgroundColor: pal.controlBg,
    backgroundImage: pal.pillSheen,
    glassEffect: glass ? "clear" : "none",
    glassTintColor: pal.controlBg,
    borderWidth: 0.5,
    borderColor: pal.controlBorder,
    borderTopColor: pal.cardTopSheen,
    boxShadow: pal.shadowPill,
  };
}

export function springMotion(property = "transform, opacity, background-color, border-color"): ViewStyle {
  return {
    transitionProperty: property,
    transitionTimingFunction: "spring(540, 34)",
  };
}

export function animateSectionLayout(): void {
  try {
    LayoutAnimation.configureNext({
      duration: 240,
      create: { type: "spring", property: "opacity", springDamping: 0.9 },
      update: { type: "spring", stiffness: 400, damping: 32, mass: 1 },
      delete: { type: "easeInEaseOut", property: "opacity", duration: 140 },
    });
  } catch {
    // Headless environments ignore layout animation.
  }
}
