import { nativeComponent, platform } from "nsh";
import { Switch } from "nsh/base";

export interface GlassSwitchProps {
  checked: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  onChange: (checked: boolean) => void;
}

const AppKitSwitch = nativeComponent<
  { isOn: boolean; inactive: boolean; title: string },
  { toggle: boolean }
>("bettermac.switch", { props: ["isOn", "inactive", "title"], events: ["toggle"] });

export function GlassSwitch(props: GlassSwitchProps) {
  if (platform.os === "macos") {
    return (
      <AppKitSwitch
        style={{ width: 54, height: 26, flexShrink: 0 }}
        title={props.accessibilityLabel}
        isOn={props.checked}
        inactive={!!props.disabled}
        onToggle={(checked) => {
          if (!props.disabled && checked !== props.checked) props.onChange(checked);
        }}
      />
    );
  }
  return (
    <Switch
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      onChange={(e) => props.onChange(e.checked)}
    />
  );
}
