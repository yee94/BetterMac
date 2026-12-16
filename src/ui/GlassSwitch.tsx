import { Switch } from "nsh/base";
import { springMotion, usePalette } from "../theme/tokens";

export interface GlassSwitchProps {
  checked: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  onChange: (checked: boolean) => void;
}

/** Refined macOS-proportioned toggle switch (38×22pt, crisp emerald active track). */
export function GlassSwitch(props: GlassSwitchProps) {
  const pal = () => usePalette();

  return (
    <Switch
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      hitSlop={6}
      onChange={(e) => props.onChange(e.checked)}
      trackStyle={{
        width: 38,
        height: 22,
        borderRadius: 999,
        padding: 2,
        justifyContent: "center",
        backgroundColor: props.checked ? pal().switchOnTrack : pal().switchOffTrack,
        opacity: props.disabled ? 0.4 : 1,
        ...springMotion("background-color, opacity"),
      }}
      thumbStyle={{
        width: 18,
        height: 18,
        borderRadius: 999,
        backgroundColor: pal().switchThumb,
        boxShadow: pal().shadowThumb,
        transform: [{ translateX: props.checked ? 16 : 0 }],
        ...springMotion("transform"),
      }}
    />
  );
}
