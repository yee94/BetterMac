import { Image, Text, View } from "nsh";
import { t } from "../i18n";
import { GlassButton } from "./GlassButton";
import brandIconImg from "../../assets/artwork/brand-icon.png";
import { usePalette } from "../theme/tokens";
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
  subtitle?: string;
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
    const toggle = props.toggle;
    if (!toggle) return "off";
    if (toggle.runtimeState) return toggle.runtimeState;
    return toggle.checked && !toggle.disabled ? "active" : "off";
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
        <If when={Boolean(props.subtitle)}>
          <Text style={{ fontSize: 13, lineHeight: 19, color: pal().textSecondary }}>
            {props.subtitle}
          </Text>
        </If>
      </View>

      <If when={Boolean(props.toggle)}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <If when={runtimeState() === "needsAuth"}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: pal().warningSoft,
              }}
            >
              <View
                style={{
                  width: 5.5,
                  height: 5.5,
                  borderRadius: 999,
                  backgroundColor: pal().warning,
                }}
              />
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: pal().warning }}>
                {t("common.pendingAuth")}
              </Text>
            </View>
          </If>

          <If when={runtimeState() === "needsAuth" && Boolean(props.toggle?.onRequestAuth)}>
            <GlassButton
              compact
              label={t("common.goToAuthorize")}
              onPress={() => props.toggle?.onRequestAuth?.()}
              accessibilityLabel={t("common.requestSystemPermission")}
            />
          </If>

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
