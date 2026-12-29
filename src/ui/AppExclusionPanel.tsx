import { signal, Text, View } from "nsh";
import { t } from "../i18n";
import { refreshRunningApps, runningApps, toggleExcludedApp } from "../state/store";
import { animateSectionLayout, usePalette } from "../theme/tokens";
import { GlassButton } from "./GlassButton";
import { SettingIconBadge } from "./SettingRow";

export interface AppExclusionPanelProps {
  scope: "window" | "mouse" | "launcher";
  excludedApps: string[];
  disabled?: boolean;
}

export function AppExclusionPanel(props: AppExclusionPanelProps) {
  const pal = () => usePalette();
  const pickerOpen = signal(false);

  const togglePicker = () => {
    animateSectionLayout();
    const next = !pickerOpen();
    pickerOpen.set(next);
    if (next) {
      refreshRunningApps();
    }
  };

  return (
    <View style={{ gap: 12, opacity: props.disabled ? 0.45 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1 }}>
          <SettingIconBadge icon="ban" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: pal().textPrimary }}>
              {t("exclusion.title")}
            </Text>
            <Text style={{ fontSize: 12, color: pal().textSecondary }}>
              {t("exclusion.subtitle")}
            </Text>
          </View>
        </View>
        <GlassButton
          label={pickerOpen() ? t("common.collapse") : t("exclusion.addApp")}
          compact
          disabled={props.disabled}
          onPress={togglePicker}
        />
      </View>

      <If
        when={props.excludedApps.length > 0}
        else={
          <Text style={{ fontSize: 12, color: pal().textMuted }}>
            {t("exclusion.empty")}
          </Text>
        }
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Each of={props.excludedApps}>
            {(bundleId) => (
              <GlassButton compact
                label={`${bundleId()}  ×`}
                disabled={props.disabled}
                onPress={() => toggleExcludedApp(props.scope, bundleId())}
                accessibilityLabel={t("exclusion.removeTarget", { app: bundleId() })}
              />
            )}
          </Each>
        </View>
      </If>

      <If when={pickerOpen()}>
        <View
          style={{
            padding: 12,
            borderRadius: 14,
            borderCurve: "continuous",
            backgroundColor: pal().segmentWellBg,
            borderWidth: 0.5,
            borderColor: pal().cardInnerDivider,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: pal().textSecondary }}>
              {t("exclusion.runningApps")}
            </Text>
            <GlassButton label={t("common.refresh")} compact variant="subtle" onPress={refreshRunningApps} />
          </View>
          <If
            when={runningApps().length > 0}
            else={
              <Text style={{ fontSize: 12, color: pal().textMuted }}>
                {t("exclusion.noRunningApps")}
              </Text>
            }
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Each of={runningApps()}>
                {(app) => {
                  const excluded = () => props.excludedApps.includes(app().bundleId);
                  return (
                    <GlassButton compact
                      label={`${excluded() ? "✓  " : ""}${app().name}`}
                      disabled={props.disabled}
                      variant={excluded() ? "primary" : "glass"}
                      onPress={() => toggleExcludedApp(props.scope, app().bundleId)}
                      accessibilityLabel={app().name}
                    />
                  );
                }}
              </Each>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
