import { nativeComponent, platform, Text, View } from "nsh";
import { Button } from "nsh/base";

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

const AppKitSegment = nativeComponent<
  { selection: { labels: string[]; index: number }; inactive: boolean },
  { selectOption: number }
>("bettermac.segment", { props: ["selection", "inactive"], events: ["selectOption"] });

export function GlassSegment<T extends string>(props: GlassSegmentProps<T>) {
  if (platform.os === "macos") {
    return (
      <AppKitSegment
        style={{ alignSelf: "stretch", height: 36, flexShrink: 0 }}
        selection={{
          labels: props.options.map((option) => option.label),
          index: props.options.findIndex((option) => option.value === props.value),
        }}
        inactive={!!props.disabled}
        onSelectOption={(index) => {
          const option = props.options[index];
          if (option && !props.disabled && option.value !== props.value) props.onChange(option.value);
        }}
      />
    );
  }
  return (
    <View style={{ flexDirection: "row" }}>
      <Each of={props.options}>
        {(opt) => (
          <Button disabled={props.disabled} accessibilityLabel={opt().label}
            onPress={() => props.onChange(opt().value)} style={{ flex: 1 }}>
            <Text style={{ fontWeight: opt().value === props.value ? "600" : "400" }}>{opt().label}</Text>
          </Button>
        )}
      </Each>
    </View>
  );
}
