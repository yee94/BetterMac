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
      // Deep pure obsidian glass canvas — zero blue wash, understated neutral graphite depth
      canvasBg: "rgba(9, 9, 11, 0.84)",
      canvasGradient:
        "radial-gradient(circle at 18% 6%, rgba(255, 255, 255, 0.042) 0%, transparent 46%), radial-gradient(circle at 86% 92%, rgba(255, 255, 255, 0.024) 0%, transparent 48%)",
      sidebarBg: "rgba(18, 18, 20, 0.68)",
      sidebarTint: "rgba(15, 15, 17, 0.56)",
      sidebarSheen:
        "linear-gradient(168deg, rgba(255, 255, 255, 0.068) 0%, rgba(255, 255, 255, 0.012) 42%, rgba(0, 0, 0, 0.14) 100%)",
      sidebarBorder: "rgba(255, 255, 255, 0.105)",
      sidebarTopSheen: "rgba(255, 255, 255, 0.24)",
      sidebarShadow: "0 20px 48px rgba(0, 0, 0, 0.52), 0 1px 0 rgba(255, 255, 255, 0.09) inset",
      cardBg: "rgba(20, 20, 22, 0.66)",
      cardGlassTint: "rgba(18, 18, 20, 0.52)",
      cardSheen:
        "linear-gradient(160deg, rgba(255, 255, 255, 0.058) 0%, rgba(255, 255, 255, 0.008) 46%, rgba(255, 255, 255, 0.02) 100%)",
      cardBorder: "rgba(255, 255, 255, 0.095)",
      cardTopSheen: "rgba(255, 255, 255, 0.20)",
      cardInnerDivider: "rgba(255, 255, 255, 0.07)",
      stageBg: "rgba(255, 255, 255, 0.018)",
      // Crisp neutral titanium-dark glass controls
      controlBg: "rgba(255, 255, 255, 0.06)",
      controlHoverBg: "rgba(255, 255, 255, 0.115)",
      controlBorder: "rgba(255, 255, 255, 0.125)",
      pillSheen:
        "linear-gradient(180deg, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0.02) 55%, rgba(255, 255, 255, 0.04) 100%)",
      // Elevated frosted titanium primary glass button on dark obsidian (never blinding solid white)
      pillPrimarySheen:
        "linear-gradient(180deg, rgba(255, 255, 255, 0.26) 0%, rgba(255, 255, 255, 0.11) 56%, rgba(255, 255, 255, 0.16) 100%)",
      pillPrimaryTint: "rgba(255, 255, 255, 0.16)",
      pillDangerSheen:
        "linear-gradient(180deg, rgba(248, 113, 113, 0.22) 0%, rgba(220, 38, 38, 0.14) 100%)",
      pillDangerTint: "rgba(239, 68, 68, 0.20)",
      segmentWellBg: "rgba(0, 0, 0, 0.42)",
      segmentActiveBg: "rgba(255, 255, 255, 0.13)",
      segmentActiveSheen:
        "linear-gradient(180deg, rgba(255, 255, 255, 0.15) 0%, rgba(255, 255, 255, 0.035) 100%)",
      segmentActiveBorder: "rgba(255, 255, 255, 0.20)",
      // Restrained smoked-glass active nav highlight (no milky grey stacking)
      navActiveBg: "rgba(255, 255, 255, 0.085)",
      navActiveTint: "rgba(255, 255, 255, 0.06)",
      navActiveSheen:
        "linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.03) 100%)",
      navHoverBg: "rgba(255, 255, 255, 0.045)",
      textPrimary: "rgba(250, 250, 250, 0.95)",
      textSecondary: "rgba(212, 212, 216, 0.72)",
      textMuted: "rgba(161, 161, 170, 0.60)",
      textOnAccent: "#09090B",
      accent: "#ECECF0",
      accentSoft: "rgba(255, 255, 255, 0.095)",
      accentBorder: "rgba(255, 255, 255, 0.22)",
      success: "#6EE0B2",
      successSoft: "rgba(110, 224, 178, 0.095)",
      warning: "#D4AC72",
      warningSoft: "rgba(255, 255, 255, 0.055)",
      danger: "#F87171",
      dangerSoft: "rgba(248, 113, 113, 0.13)",
      switchOffTrack: "rgba(255, 255, 255, 0.11)",
      switchOnTrack: "rgba(255, 255, 255, 0.34)",
      switchThumb: "#FFFFFF",
      shadowCard: "0 16px 40px rgba(0, 0, 0, 0.44), 0 1px 0 rgba(255, 255, 255, 0.08) inset",
      shadowPill: "0 3px 12px rgba(0, 0, 0, 0.28), 0 1px 0 rgba(255, 255, 255, 0.13) inset",
      shadowThumb: "0 1.5px 4px rgba(0, 0, 0, 0.42)",
      popupBg: "rgba(20, 20, 22, 0.94)",
    };
  }

  return {
    isDark: false,
    // Quiet neutral alabaster-platinum glass canvas (zero blue cast)
    canvasBg: "rgba(242, 242, 244, 0.78)",
    canvasGradient:
      "radial-gradient(circle at 14% 8%, rgba(255, 255, 255, 0.55) 0%, transparent 48%), radial-gradient(circle at 86% 94%, rgba(24, 24, 27, 0.04) 0%, transparent 50%)",
    sidebarBg: "rgba(255, 255, 255, 0.68)",
    sidebarTint: "rgba(255, 255, 255, 0.58)",
    sidebarSheen:
      "linear-gradient(168deg, rgba(255, 255, 255, 0.84) 0%, rgba(250, 250, 250, 0.42) 48%, rgba(244, 244, 245, 0.48) 100%)",
    sidebarBorder: "rgba(24, 24, 27, 0.085)",
    sidebarTopSheen: "rgba(255, 255, 255, 0.98)",
    sidebarShadow: "0 14px 36px rgba(24, 24, 27, 0.07), 0 1px 0 rgba(255, 255, 255, 0.94) inset",
    cardBg: "rgba(255, 255, 255, 0.66)",
    cardGlassTint: "rgba(255, 255, 255, 0.56)",
    cardSheen:
      "linear-gradient(160deg, rgba(255, 255, 255, 0.84) 0%, rgba(255, 255, 255, 0.38) 48%, rgba(244, 244, 245, 0.48) 100%)",
    cardBorder: "rgba(24, 24, 27, 0.08)",
    cardTopSheen: "rgba(255, 255, 255, 0.98)",
    cardInnerDivider: "rgba(24, 24, 27, 0.07)",
    stageBg: "rgba(24, 24, 27, 0.015)",
    controlBg: "rgba(255, 255, 255, 0.64)",
    controlHoverBg: "rgba(255, 255, 255, 0.92)",
    controlBorder: "rgba(24, 24, 27, 0.105)",
    pillSheen:
      "linear-gradient(180deg, rgba(255, 255, 255, 0.92) 0%, rgba(250, 250, 250, 0.52) 55%, rgba(244, 244, 245, 0.68) 100%)",
    pillPrimarySheen:
      "linear-gradient(180deg, rgba(52, 52, 58, 0.96) 0%, rgba(24, 24, 27, 0.96) 55%, rgba(9, 9, 11, 0.98) 100%)",
    pillPrimaryTint: "rgba(24, 24, 27, 0.82)",
    pillDangerSheen:
      "linear-gradient(180deg, rgba(254, 205, 211, 0.72) 0%, rgba(251, 113, 133, 0.28) 100%)",
    pillDangerTint: "rgba(225, 29, 72, 0.14)",
    segmentWellBg: "rgba(24, 24, 27, 0.055)",
    segmentActiveBg: "rgba(255, 255, 255, 0.90)",
    segmentActiveSheen:
      "linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(248, 248, 250, 0.82) 100%)",
    segmentActiveBorder: "rgba(24, 24, 27, 0.085)",
    navActiveBg: "rgba(24, 24, 27, 0.075)",
    navActiveTint: "rgba(24, 24, 27, 0.08)",
    navActiveSheen:
      "linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(244, 244, 245, 0.56) 62%, rgba(228, 228, 231, 0.42) 100%)",
    navHoverBg: "rgba(24, 24, 27, 0.04)",
    textPrimary: "#18181B",
    textSecondary: "#52525B",
    textMuted: "#71717A",
    textOnAccent: "#FAFAFA",
    accent: "#18181B",
    accentSoft: "rgba(24, 24, 27, 0.075)",
    accentBorder: "rgba(24, 24, 27, 0.18)",
    success: "#059669",
    successSoft: "rgba(16, 185, 129, 0.11)",
    warning: "#B07428",
    warningSoft: "rgba(24, 24, 27, 0.055)",
    danger: "#E11D48",
    dangerSoft: "rgba(225, 29, 72, 0.10)",
    switchOffTrack: "rgba(24, 24, 27, 0.15)",
    switchOnTrack: "#1C1C1F",
    switchThumb: "#FFFFFF",
    shadowCard: "0 10px 28px rgba(24, 24, 27, 0.055), 0 1px 0 rgba(255, 255, 255, 0.94) inset",
    shadowPill: "0 3px 10px rgba(24, 24, 27, 0.065), 0 1px 0 rgba(255, 255, 255, 0.92) inset",
    shadowThumb: "0 1.5px 4px rgba(24, 24, 27, 0.20)",
    popupBg: "rgba(255, 255, 255, 0.94)",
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
      backgroundColor: pal.isDark ? "rgba(255, 255, 255, 0.14)" : pal.accent,
      backgroundImage: pal.pillPrimarySheen,
      glassEffect: glass ? "clear" : "none",
      glassTintColor: pal.pillPrimaryTint,
      borderWidth: 0.5,
      borderColor: pal.isDark ? "rgba(255, 255, 255, 0.26)" : "rgba(24, 24, 27, 0.24)",
      borderTopColor: pal.isDark ? "rgba(255, 255, 255, 0.44)" : "rgba(255, 255, 255, 0.32)",
      boxShadow: pal.isDark
        ? "0 6px 18px rgba(0, 0, 0, 0.38), 0 1px 0 rgba(255, 255, 255, 0.22) inset"
        : "0 5px 14px rgba(24, 24, 27, 0.18), 0 1px 0 rgba(255, 255, 255, 0.28) inset",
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
      borderTopColor: "rgba(255, 255, 255, 0.26)",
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
