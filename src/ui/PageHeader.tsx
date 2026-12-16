import { Image, Text, View } from "nsh";
import brandIconImg from "../../assets/artwork/brand-icon.png";
import { liquidGlassPill, usePalette } from "../theme/tokens";
import { GlassSwitch } from "./GlassSwitch";

export const BRAND_ICON_SRC = brandIconImg;

export function BrandLogo(props: { size?: number }) {
  const pal = () => usePalette();
  const size = () => props.size ?? 38;
  const radius = () => Math.round(size() * 0.24);

  return (
    <View
      style={{
        width: size(),
        height: size(),
        borderRadius: radius(),
        borderCurve: "continuous",
        overflow: "hidden",
        borderWidth: 0.5,
        borderColor: pal().isDark ? "rgba(255, 255, 255, 0.22)" : "rgba(15, 23, 42, 0.10)",
        borderTopColor: "rgba(255, 255, 255, 0.72)",
        boxShadow: pal().isDark
          ? "0 6px 16px rgba(0, 0, 0, 0.36)"
          : "0 4px 12px rgba(15, 23, 42, 0.10)",
      }}
    >
      <Image
        src={BRAND_ICON_SRC}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    </View>
  );
}

export interface PageHeaderProps {
  title: string;
  subtitle: string;
  toggle?: {
    checked: boolean;
    disabled?: boolean;
    label: string;
    onChange: (checked: boolean) => void;
  };
}

/**
 * Clean, spacious macOS native page header with an optional Liquid Glass
 * module-enable pill switch on the trailing edge.
 */
export function PageHeader(props: PageHeaderProps) {
  const pal = () => usePalette();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 18,
        paddingTop: 4,
        paddingBottom: 4,
      }}
    >
      <View style={{ flex: 1, gap: 5 }}>
        <Text
          style={{
            fontSize: 26,
            fontWeight: "700",
            letterSpacing: -0.6,
            color: pal().textPrimary,
          }}
        >
          {props.title}
        </Text>
        <Text style={{ fontSize: 13, lineHeight: 19, color: pal().textSecondary }}>
          {props.subtitle}
        </Text>
      </View>

      <If when={Boolean(props.toggle)}>
        <View
          style={[
            liquidGlassPill("glass", 999),
            {
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              paddingLeft: 13,
              paddingRight: 7,
              paddingVertical: 5.5,
            },
          ]}
        >
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              backgroundColor:
                props.toggle!.checked && !props.toggle!.disabled
                  ? pal().success
                  : pal().textMuted,
              opacity: props.toggle!.checked && !props.toggle!.disabled ? 1 : 0.45,
            }}
          />
          <Text style={{ fontSize: 12, fontWeight: "600", color: pal().textPrimary }}>
            {props.toggle!.checked ? "已开启" : "已暂停"}
          </Text>
          <GlassSwitch
            checked={props.toggle!.checked}
            disabled={props.toggle!.disabled}
            accessibilityLabel={props.toggle!.label}
            onChange={props.toggle!.onChange}
          />
        </View>
      </If>
    </View>
  );
}
