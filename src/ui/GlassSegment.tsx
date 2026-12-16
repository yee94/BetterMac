import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { springMotion, supportsLiquidGlass, usePalette } from "../theme/tokens";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export interface GlassSegmentProps<T extends string> {
  value: T;
  options: readonly SegmentOption<T>[];
  disabled?: boolean;
  onChange: (value: T) => void;
}

/**
 * Recessed frosted glass capsule track with a floating native Liquid Glass
 * active thumb lens.
 */
export function GlassSegment<T extends string>(props: GlassSegmentProps<T>) {
  const pal = () => usePalette();

  return (
    <View
      style={{
        flexDirection: "row",
        padding: 3.5,
        borderRadius: 14,
        borderCurve: "continuous",
        backgroundColor: pal().segmentWellBg,
        borderWidth: 0.5,
        borderColor: pal().cardInnerDivider,
        gap: 3,
        opacity: props.disabled ? 0.42 : 1,
      }}
    >
      <Each of={props.options}>
        {(opt) => {
          const active = () => opt().value === props.value;
          return (
            <Button
              disabled={props.disabled}
              onPress={() => props.onChange(opt().value)}
              accessibilityLabel={opt().label}
              style={{
                flex: 1,
                paddingHorizontal: 10,
                paddingVertical: 6.5,
                borderRadius: 10.5,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: active() ? pal().segmentActiveBg : "transparent",
                backgroundImage: active() ? pal().segmentActiveSheen : undefined,
                glassEffect: active() && supportsLiquidGlass() ? "clear" : "none",
                glassTintColor: active() ? pal().segmentActiveBg : undefined,
                borderWidth: active() ? 0.5 : 0,
                borderColor: active() ? pal().segmentActiveBorder : "transparent",
                borderTopColor: active() ? pal().cardTopSheen : "transparent",
                boxShadow: active() ? pal().shadowPill : "none",
                ...springMotion("background-color, transform, opacity"),
              }}
              activeStyle={{ opacity: 0.85, transform: [{ scale: 0.975 }] }}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: active() ? "600" : "500",
                  color: active() ? pal().textPrimary : pal().textSecondary,
                }}
              >
                {opt().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}
