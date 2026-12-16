import { nativeComponent, platform, Text, View } from "nsh";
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

const AppKitSlider = nativeComponent<
  { range: { steps: number; position: number }; title: string; inactive: boolean },
  { slide: number }
>("bettermac.slider", { props: ["range", "title", "inactive"], events: ["slide"] });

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
      <SliderTrack {...props} />
    </View>
  );
}

function SliderTrack(props: GlassSliderProps) {
  if (platform.os === "macos") {
    return (
      <AppKitSlider
        style={{ height: 26, alignSelf: "stretch" }}
        title={props.label}
        inactive={!!props.disabled}
        range={{
          steps: Math.round((props.max - props.min) / props.step),
          position: Math.round((props.value - props.min) / props.step),
        }}
        onSlide={(position) => {
          const next = Number((props.min + position * props.step).toFixed(8));
          if (!props.disabled && next !== props.value) props.onChange(next);
        }}
      />
    );
  }
  const pal = () => usePalette();
  return (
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
  );
}
