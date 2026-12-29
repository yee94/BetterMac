import { Text, View } from "nsh";
import { t } from "../i18n";
import { GlassButton } from "./GlassButton";
import { formatModifiers, type ModifierMask } from "../state/store";
import { supportsLiquidGlass, usePalette } from "../theme/tokens";

interface KeyDef {
  key: keyof ModifierMask;
  symbol: string;
  label: string;
}

const KEYS: readonly KeyDef[] = [
  { key: "ctrl", symbol: "⌃", label: "Control" },
  { key: "opt", symbol: "⌥", label: "Option" },
  { key: "shift", symbol: "⇧", label: "Shift" },
  { key: "cmd", symbol: "⌘", label: "Command" },
];

export interface ModifierPickerProps {
  label: string;
  hint?: string;
  value: ModifierMask;
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  onChange: (next: ModifierMask) => void;
}

export function ModifierPicker(props: ModifierPickerProps) {
  const pal = () => usePalette();

  const toggleKey = (key: keyof ModifierMask) => {
    const cur = props.value;
    const next: ModifierMask = { ...cur, [key]: !cur[key] };
    if (!props.allowEmpty && !next.ctrl && !next.cmd && !next.opt && !next.shift) {
      return;
    }
    props.onChange(next);
  };

  return (
    <View style={{ gap: 10, opacity: props.disabled ? 0.42 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: pal().textPrimary }}>
            {props.label}
          </Text>
          <If when={Boolean(props.hint)}>
            <Text style={{ fontSize: 12, color: pal().warning }}>{props.hint}</Text>
          </If>
        </View>
        <View
          style={{
            paddingHorizontal: 11,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: pal().accentSoft,
            backgroundImage: pal().navActiveSheen,
            glassEffect: supportsLiquidGlass() ? "clear" : "none",
            glassTintColor: pal().accentSoft,
            borderWidth: 0.5,
            borderColor: pal().accentBorder,
            borderTopColor: pal().cardTopSheen,
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: pal().accent }}>
            {formatModifiers(props.value, props.emptyLabel ?? (props.allowEmpty ? t("common.noModifier") : t("common.notSet")))}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 9 }}>
        <Each of={KEYS}>
          {(item) => {
            const active = () => props.value[item().key];
            return (
              <GlassButton
                label={`${item().symbol}  ${item().label}`}
                variant={active() ? "primary" : "glass"}
                style={{ flex: 1, height: 40 }}
                disabled={props.disabled}
                onPress={() => toggleKey(item().key)}
                accessibilityLabel={item().label}
              />
            );
          }}
        </Each>
      </View>
    </View>
  );
}
