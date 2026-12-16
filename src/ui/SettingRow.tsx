import { type JSX, Text, View } from "nsh";
import { usePalette } from "../theme/tokens";

export interface SettingRowProps {
  title: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
  right?: JSX.Element;
}

export function SettingRow(props: SettingRowProps) {
  const pal = () => usePalette();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        opacity: props.disabled ? 0.48 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 3 }}>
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
      <If when={Boolean(props.right)}>{props.right}</If>
    </View>
  );
}
