import { Text, View } from "nsh";
import { Slider } from "nsh/base";
import { springMotion, usePalette } from "../theme/tokens";

export interface GlassSliderProps {
  label: string;
  value: number;
  valueText: string;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function GlassSlider(props: GlassSliderProps) {
  const pal = () => usePalette();

  return (
    <View style={{ gap: 8, opacity: props.disabled ? 0.45 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 13, fontWeight: "500", color: pal().textPrimary }}>
          {props.label}
        </Text>
        <View
          style={{
            paddingHorizontal: 9,
            paddingVertical: 2.5,
            borderRadius: 999,
            backgroundColor: pal().controlBg,
            borderWidth: 0.5,
            borderColor: pal().controlBorder,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              fontVariant: ["tabular-nums"],
              color: pal().textPrimary,
            }}
          >
            {props.valueText}
          </Text>
        </View>
      </View>
      <Slider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        disabled={props.disabled}
        accessibilityLabel={props.label}
        onChange={(e) => {
          const v = typeof e.value === "number" ? e.value : e.value[0];
          props.onChange(v);
        }}
        trackStyle={{
          height: 24,
          justifyContent: "center",
        }}
        indicatorStyle={{
          height: 5,
          borderRadius: 999,
          backgroundColor: pal().switchOffTrack,
        }}
        rangeStyle={{
          borderRadius: 999,
          backgroundColor: pal().accent,
        }}
        thumbStyle={{
          width: 18,
          height: 18,
          borderRadius: 999,
          backgroundColor: pal().switchThumb,
          borderWidth: 0.5,
          borderColor: pal().controlBorder,
          boxShadow: pal().shadowThumb,
          ...springMotion("transform"),
        }}
      />
    </View>
  );
}
