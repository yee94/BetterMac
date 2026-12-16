import { Switch } from "nsh/base";
import { springMotion, usePalette } from "../theme/tokens";

export interface GlassSwitchProps {
  checked: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  onChange: (checked: boolean) => void;
}

/** Refined macOS-proportioned monochrome Liquid Glass toggle switch (38×22pt). */
export function GlassSwitch(props: GlassSwitchProps) {
  const pal = () => usePalette();
  const thumbColor = () => {
    const p = pal();
    if (p.isDark) {
      return props.checked ? "#FFFFFF" : "rgba(255, 255, 255, 0.72)";
    }
    return p.switchThumb;
  };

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
        borderWidth: 0.5,
        borderColor: props.checked
          ? pal().isDark
            ? "rgba(255, 255, 255, 0.44)"
            : pal().accentBorder
          : pal().controlBorder,
        opacity: props.disabled ? 0.4 : 1,
        ...springMotion("background-color, opacity, border-color"),
      }}
      thumbStyle={{
        width: 17,
        height: 17,
        borderRadius: 999,
        backgroundColor: thumbColor(),
        boxShadow: pal().shadowThumb,
        transform: [{ translateX: props.checked ? 16 : 0 }],
        ...springMotion("transform, background-color"),
      }}
    />
  );
}
