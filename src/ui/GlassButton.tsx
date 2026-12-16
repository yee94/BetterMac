import { nativeComponent, platform, Text, type ViewStyle } from "nsh";
import { Button } from "nsh/base";
import { liquidGlassPill, springMotion, usePalette } from "../theme/tokens";

export type GlassButtonVariant = "primary" | "glass" | "subtle" | "danger" | "warning";

const AppKitButton = nativeComponent<
  { caption: string; title: string; inactive: boolean; tone: GlassButtonVariant; symbol?: string },
  { activate: null }
>("bettermac.button", { props: ["caption", "title", "inactive", "tone", "symbol"], events: ["activate"] });

export interface GlassButtonProps {
  label: string;
  accessibilityLabel?: string;
  symbol?: string;
  variant?: GlassButtonVariant;
  disabled?: boolean;
  compact?: boolean;
  style?: ViewStyle;
  onPress: () => void;
}

export function GlassButton(props: GlassButtonProps) {
  if (platform.os === "macos") {
    return (
      <AppKitButton
        caption={props.label}
        symbol={props.symbol}
        title={props.accessibilityLabel ?? props.label}
        inactive={!!props.disabled}
        tone={props.variant ?? "glass"}
        style={[{ height: props.compact ? 30 : 36, flexShrink: 0 }, props.style]}
        onActivate={() => { if (!props.disabled) props.onPress(); }}
      />
    );
  }
  const pal = () => usePalette();
  const variant = () => props.variant === "warning" ? "glass" : props.variant ?? "glass";

  const textColor = () => {
    const p = pal();
    const v = variant();
    if (v === "primary") return p.isDark ? "#FFFFFF" : p.textOnAccent;
    if (v === "danger") return p.danger;
    return p.textPrimary;
  };

  return (
    <Button
      disabled={props.disabled}
      onPress={props.onPress}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      style={[
        liquidGlassPill(variant(), 999),
        {
          paddingHorizontal: props.compact ? 13 : 17,
          paddingVertical: props.compact ? 6.5 : 8.5,
          alignItems: "center",
          justifyContent: "center",
          ...springMotion(),
        },
        props.style,
      ]}
      hoverStyle={{
        opacity: variant() === "primary" ? 0.96 : 1,
        backgroundColor:
          variant() === "primary"
            ? pal().pillPrimaryTint
            : variant() === "danger"
              ? pal().dangerSoft
              : pal().controlHoverBg,
      }}
      activeStyle={{ opacity: 0.84, transform: [{ scale: 0.96 }] }}
      disabledStyle={{ opacity: 0.42 }}
    >
      <Text style={{ fontSize: props.compact ? 12 : 13, fontWeight: "600", color: textColor() }}>
        {props.label}
      </Text>
    </Button>
  );
}
