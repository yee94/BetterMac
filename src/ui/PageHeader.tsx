import { Image, Text, View } from "nsh";
import { Button } from "nsh/base";
import brandIconImg from "../../assets/artwork/brand-icon.png";
import { liquidGlassPill, springMotion, usePalette } from "../theme/tokens";
import { GlassSwitch } from "./GlassSwitch";

export const BRAND_ICON_SRC = brandIconImg;

export type ModuleRuntimeState = "active" | "needsAuth" | "off";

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
    runtimeState?: ModuleRuntimeState;
    onRequestAuth?: () => void;
    onChange: (checked: boolean) => void;
  };
}

/**
 * Clean, spacious macOS native page header with an optional Liquid Glass
 * module-enable pill switch reflecting real authorization & runtime truth.
 */
export function PageHeader(props: PageHeaderProps) {
  const pal = () => usePalette();

  const runtimeState = (): ModuleRuntimeState => {
    const t = props.toggle;
    if (!t) return "off";
    if (t.runtimeState) return t.runtimeState;
    return t.checked && !t.disabled ? "active" : "off";
  };

  const dotColor = () => {
    const p = pal();
    const state = runtimeState();
    if (state === "active") return p.success;
    if (state === "needsAuth") return p.warning;
    return p.textMuted;
  };

  const statusLabel = () => {
    const state = runtimeState();
    if (state === "active") return "已生效";
    if (state === "needsAuth") return "待授权";
    return "已暂停";
  };

  const statusColor = () => {
    const p = pal();
    const state = runtimeState();
    if (state === "needsAuth") return p.warning;
    if (state === "off") return p.textSecondary;
    return p.textPrimary;
  };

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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <If when={runtimeState() === "needsAuth" && Boolean(props.toggle?.onRequestAuth)}>
            <Button
              onPress={() => props.toggle?.onRequestAuth?.()}
              accessibilityLabel="请求系统授权"
              style={{
                paddingHorizontal: 11,
                paddingVertical: 6.5,
                borderRadius: 999,
                borderCurve: "continuous",
                backgroundColor: pal().warningSoft,
                borderWidth: 0.5,
                borderColor: pal().warning,
                ...springMotion(),
              }}
              activeStyle={{ opacity: 0.82, transform: [{ scale: 0.96 }] }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: pal().warning }}>
                前往授权
              </Text>
            </Button>
          </If>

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
                borderColor:
                  runtimeState() === "needsAuth" ? pal().warning : pal().controlBorder,
              },
            ]}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: dotColor(),
                opacity: runtimeState() === "off" ? 0.45 : 1,
                ...springMotion("background-color, opacity"),
              }}
            />
            <Text style={{ fontSize: 12, fontWeight: "600", color: statusColor() }}>
              {statusLabel()}
            </Text>
            <GlassSwitch
              checked={props.toggle!.checked}
              disabled={props.toggle!.disabled}
              accessibilityLabel={props.toggle!.label}
              onChange={props.toggle!.onChange}
            />
          </View>
        </View>
      </If>
    </View>
  );
}
