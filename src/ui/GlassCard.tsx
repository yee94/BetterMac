import { type JSX, Text, View, type ViewStyle } from "nsh";
import { liquidGlassSurface, usePalette } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";

export interface GlassCardProps {
  icon?: IconName;
  title?: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "accent" | "success" | "warning" | "neutral";
  headerRight?: JSX.Element;
  padding?: number;
  style?: ViewStyle;
  children?: JSX.Element;
}

export function GlassCard(props: GlassCardProps) {
  const pal = () => usePalette();

  const badgeColors = () => {
    const p = pal();
    switch (props.badgeTone) {
      case "success":
        return { bg: p.successSoft, fg: p.success };
      case "warning":
        return { bg: p.warningSoft, fg: p.warning };
      case "accent":
        return { bg: p.accentSoft, fg: p.accent };
      default:
        return { bg: p.controlBg, fg: p.textSecondary };
    }
  };

  return (
    <View
      style={[
        liquidGlassSurface(22, { variant: "regular" }),
        {
          padding: props.padding ?? 20,
          gap: 16,
        },
        props.style,
      ]}
    >
      <If when={Boolean(props.title || props.headerRight)}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <If when={Boolean(props.icon)}>
                <Icon
                  name={props.icon!}
                  size={15.5}
                  color={props.badgeTone === "warning" ? pal().warning : pal().textSecondary}
                />
              </If>
              <If when={Boolean(props.title)}>
                <Text
                  style={{
                    fontSize: 15.5,
                    fontWeight: "600",
                    letterSpacing: -0.25,
                    color: pal().textPrimary,
                  }}
                >
                  {props.title}
                </Text>
              </If>
              <If when={Boolean(props.badge)}>
                <View
                  style={{
                    paddingHorizontal: 8.5,
                    paddingVertical: 2.5,
                    borderRadius: 999,
                    backgroundColor: badgeColors().bg,
                    borderWidth: 0.5,
                    borderColor: pal().cardInnerDivider,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: badgeColors().fg }}>
                    {props.badge}
                  </Text>
                </View>
              </If>
            </View>
            <If when={Boolean(props.subtitle)}>
              <Text style={{ fontSize: 12.5, lineHeight: 17.5, color: pal().textSecondary }}>
                {props.subtitle}
              </Text>
            </If>
          </View>
          <If when={Boolean(props.headerRight)}>{props.headerRight}</If>
        </View>
      </If>
      {props.children}
    </View>
  );
}

export function GlassDivider() {
  const pal = () => usePalette();
  return <View style={{ height: 0.5, backgroundColor: pal().cardInnerDivider }} />;
}
