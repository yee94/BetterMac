import { Text, View } from "nsh";
import { Select } from "nsh/base";
import { liquidGlassPill, springMotion, supportsLiquidGlass, usePalette } from "../theme/tokens";
import { Icon } from "./Icon";

export interface GlassSelectOption<T extends string> {
  value: T;
  label: string;
}

export interface GlassSelectProps<T extends string> {
  value: T;
  options: readonly GlassSelectOption<T>[];
  disabled?: boolean;
  accessibilityLabel: string;
  width?: number;
  onChange: (value: T) => void;
}

/** Native macOS pop-up Select styled as a Liquid Glass capsule trigger & floating sheet. */
export function GlassSelect<T extends string>(props: GlassSelectProps<T>) {
  const pal = () => usePalette();
  const currentLabel = () =>
    props.options.find((o) => o.value === props.value)?.label ?? props.value;

  return (
    <Select
      value={props.value}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      items={props.options.map((o) => ({ value: o.value, title: o.label }))}
      onChange={(e) => {
        if (e.value) {
          props.onChange(e.value as T);
        }
      }}
      style={{ width: props.width ?? 180 }}
      trigger={
        <View
          style={[
            liquidGlassPill("glass", 999),
            {
              height: 32,
              paddingHorizontal: 13,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              opacity: props.disabled ? 0.45 : 1,
              ...springMotion(),
            },
          ]}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "500",
              color: pal().textPrimary,
              numberOfLines: 1,
            }}
          >
            {currentLabel()}
          </Text>
          <Icon name="chevronDown" size={13} color={pal().textMuted} />
        </View>
      }
      popupStyle={{
        padding: 5,
        borderRadius: 15,
        borderCurve: "continuous",
        backgroundColor: pal().popupBg,
        backgroundImage: pal().cardSheen,
        glassEffect: supportsLiquidGlass() ? "regular" : "none",
        glassTintColor: pal().popupBg,
        borderWidth: 0.5,
        borderColor: pal().cardBorder,
        borderTopColor: pal().cardTopSheen,
        boxShadow: pal().shadowCard,
      }}
      itemStyle={{
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 9,
        fontSize: 12.5,
        color: pal().textPrimary,
      }}
      renderItem={(entry) => (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 9,
            backgroundColor:
              entry.value === props.value ? pal().accentSoft : "transparent",
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: entry.value === props.value ? "600" : "400",
              color: entry.value === props.value ? pal().accent : pal().textPrimary,
            }}
          >
            {entry.title}
          </Text>
          <If when={entry.value === props.value}>
            <Icon name="check" size={12} color={pal().accent} />
          </If>
        </View>
      )}
    />
  );
}
