import { type JSX, Text, View } from "nsh";
import { usePalette } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";

export type SettingIconTone = "neutral" | "accent" | "success" | "warning" | "danger";

export interface SettingRowProps {
  icon?: IconName;
  iconTone?: SettingIconTone;
  title: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
  right?: JSX.Element;
}

export function SettingIconBadge(props: { icon: IconName; tone?: SettingIconTone }) {
  const pal = () => usePalette();
  const colors = () => {
    const p = pal();
    switch (props.tone) {
      case "accent":
        return { bg: p.accentSoft, border: p.accentBorder, fg: p.accent };
      case "success":
        return { bg: p.successSoft, border: p.cardInnerDivider, fg: p.success };
      case "warning":
        return { bg: p.warningSoft, border: p.cardInnerDivider, fg: p.warning };
      case "danger":
        return { bg: p.dangerSoft, border: p.cardInnerDivider, fg: p.danger };
      default:
        return { bg: p.controlBg, border: p.cardInnerDivider, fg: p.textSecondary };
    }
  };

  return (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 8,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors().bg,
        borderWidth: 0.5,
        borderColor: colors().border,
        flexShrink: 0,
      }}
    >
      <Icon name={props.icon} size={15} color={colors().fg} />
    </View>
  );
}

export function SettingRow(props: SettingRowProps) {
  const pal = () => usePalette();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 14,
        opacity: props.disabled ? 0.48 : 1,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1 }}>
        <If when={Boolean(props.icon)}>
          <SettingIconBadge icon={props.icon!} tone={props.iconTone} />
        </If>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: pal().textPrimary }}>
              {props.title}
            </Text>
            <If when={Boolean(props.badge)}>
              <View
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 1.5,
                  borderRadius: 999,
                  backgroundColor: pal().controlBg,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: "600", color: pal().textSecondary }}>
                  {props.badge}
                </Text>
              </View>
            </If>
          </View>
          <If when={Boolean(props.description)}>
            <Text style={{ fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
              {props.description}
            </Text>
          </If>
        </View>
      </View>
      <If when={Boolean(props.right)}>{props.right}</If>
    </View>
  );
}
