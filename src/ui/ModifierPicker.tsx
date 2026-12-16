import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { formatModifiers, type ModifierMask } from "../state/store";
import { springMotion, supportsLiquidGlass, usePalette } from "../theme/tokens";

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
  onChange: (next: ModifierMask) => void;
}

export function ModifierPicker(props: ModifierPickerProps) {
  const pal = () => usePalette();

  const toggleKey = (key: keyof ModifierMask) => {
    const cur = props.value;
    const next: ModifierMask = { ...cur, [key]: !cur[key] };
    if (!next.ctrl && !next.cmd && !next.opt && !next.shift) {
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
            {formatModifiers(props.value)}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 9 }}>
        <Each of={KEYS}>
          {(item) => {
            const active = () => props.value[item().key];
            return (
              <Button
                disabled={props.disabled}
                onPress={() => toggleKey(item().key)}
                accessibilityLabel={item().label}
                style={{
                  flex: 1,
                  paddingVertical: 10.5,
                  paddingHorizontal: 10,
                  borderRadius: 13,
                  borderCurve: "continuous",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  backgroundColor: active() ? pal().navActiveBg : pal().controlBg,
                  backgroundImage: active() ? pal().navActiveSheen : pal().pillSheen,
                  glassEffect: supportsLiquidGlass() ? "clear" : "none",
                  glassTintColor: active() ? pal().navActiveTint : pal().controlBg,
                  borderWidth: active() ? 0.75 : 0.5,
                  borderColor: active() ? pal().accentBorder : pal().controlBorder,
                  borderTopColor: pal().cardTopSheen,
                  boxShadow: pal().shadowPill,
                  ...springMotion(),
                }}
                activeStyle={{ opacity: 0.84, transform: [{ scale: 0.96 }] }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: "600",
                    color: active() ? pal().accent : pal().textSecondary,
                  }}
                >
                  {item().symbol}
                </Text>
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: active() ? "600" : "500",
                    color: active() ? pal().textPrimary : pal().textSecondary,
                  }}
                >
                  {item().label}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>
    </View>
  );
}
