import { platform, Text, View } from "nsh";
import { Application } from "nsh/desktop";
import { BetterMacEngine } from "bettermac-native";
import {
  disableSystemDragGesture,
  isEngineReady,
  openAccessibilitySettings,
  openInputMonitoringSettings,
  refreshStatus,
  requestAccessibilityPermission,
  requestInputMonitoringPermission,
  resetAllConfig,
  status,
} from "../state/store";
import { checkForUpdatesManually, currentVersion } from "../state/updater";
import {
  getLanguageOptions,
  languagePreference,
  type LanguagePreference,
  setLanguagePreference,
  t,
} from "../i18n";
import { supportsLiquidGlass, usePalette } from "../theme/tokens";
import { FeatureIllustration } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
import { GlassSelect } from "../ui/GlassSelect";
import { GlassSwitch } from "../ui/GlassSwitch";
import { PageHeader } from "../ui/PageHeader";
import { SettingRow } from "../ui/SettingRow";

export interface GeneralPageProps {
  launchAtLogin: boolean;
  onToggleLaunchAtLogin: (next: boolean) => void;
}

function StatusChip(props: { label: string; tone: "success" | "warning" | "neutral" }) {
  const pal = () => usePalette();
  const colors = () => {
    const p = pal();
    if (props.tone === "success") return { bg: p.successSoft, fg: p.success, dot: p.success };
    if (props.tone === "warning") return { bg: p.warningSoft, fg: p.textSecondary, dot: p.warning };
    return { bg: p.controlBg, fg: p.textSecondary, dot: p.textMuted };
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5.5,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: colors().bg,
        borderWidth: 0.5,
        borderColor: pal().cardInnerDivider,
      }}
    >
      <View
        style={{
          width: 5.5,
          height: 5.5,
          borderRadius: 999,
          backgroundColor: colors().dot,
        }}
      />
      <Text style={{ fontSize: 11.5, fontWeight: "600", color: colors().fg }}>
        {props.label}
      </Text>
    </View>
  );
}

export function GeneralPage(props: GeneralPageProps) {
  const st = () => status();

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader title={t("general.pageTitle")} subtitle={t("general.pageSubtitle")} />

      <GlassCard icon="general" title={t("general.behaviorCardTitle")}>
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="general-glass"
            height={102}
            state={{ ready: isEngineReady() }}
          />

          <SettingRow
            icon="power"
            title={t("general.launchAtLogin")}
            right={
              <GlassSwitch
                checked={props.launchAtLogin}
                accessibilityLabel={t("general.launchAtLoginA11y")}
                onChange={props.onToggleLaunchAtLogin}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="globe"
            title={t("general.languageTitle")}
            right={
              <GlassSelect<LanguagePreference>
                value={languagePreference()}
                options={getLanguageOptions()}
                accessibilityLabel={t("general.languageA11y")}
                onChange={setLanguagePreference}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="dock"
            title={t("general.dynamicDockTitle")}
            description={t("general.dynamicDockDesc")}
            badge={t("general.dynamicDockBadge")}
          />
          <GlassDivider />
          <SettingRow
            icon="sparkles"
            title={t("general.liquidGlassTitle")}
            badge={supportsLiquidGlass() ? `Liquid Glass · macOS ${platform.version}` : "Blur"}
          />
          <GlassDivider />
          <SettingRow
            icon="rotateCcw"
            title={t("general.checkUpdatesTitle")}
            description={
              currentVersion()
                ? t("general.checkUpdatesDescVersion", { version: currentVersion()! })
                : t("general.checkUpdatesDescFallback")
            }
            right={
              <GlassButton
                label={t("general.checkUpdatesButton")}
                compact
                onPress={checkForUpdatesManually}
              />
            }
          />
        </View>
      </GlassCard>

      <GlassCard
        icon="shield"
        title={t("general.permissionsCardTitle")}
        subtitle={t("general.permissionsCardSubtitle")}
        headerRight={
          <GlassButton label={t("common.refreshStatus")} compact onPress={refreshStatus} />
        }
      >
        <View style={{ gap: 14 }}>
          <SettingRow
            icon="accessibility"
            iconTone={st().accessibilityTrusted ? "success" : "warning"}
            title={t("general.accessibilityTitle")}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().accessibilityTrusted ? t("common.granted") : t("common.pendingAuth")}
                  tone={st().accessibilityTrusted ? "success" : "warning"}
                />
                <If when={!st().accessibilityTrusted}>
                  <GlassButton
                    label={t("common.requestPermission")}
                    variant="primary"
                    compact
                    onPress={requestAccessibilityPermission}
                  />
                </If>
                <GlassButton
                  label={t("common.systemSettings")}
                  compact
                  onPress={openAccessibilitySettings}
                />
              </View>
            }
          />
          <GlassDivider />
          <SettingRow
            icon="keyboard"
            iconTone={st().inputMonitoringGranted ? "success" : "warning"}
            title={t("general.inputMonitoringTitle")}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={
                    st().inputMonitoringGranted ? t("common.granted") : t("common.pendingAuth")
                  }
                  tone={st().inputMonitoringGranted ? "success" : "warning"}
                />
                <If when={!st().inputMonitoringGranted}>
                  <GlassButton
                    label={t("common.requestPermission")}
                    variant="primary"
                    compact
                    onPress={requestInputMonitoringPermission}
                  />
                </If>
                <GlassButton
                  label={t("common.systemSettings")}
                  compact
                  onPress={openInputMonitoringSettings}
                />
              </View>
            }
          />
          <GlassDivider />
          <SettingRow
            icon="activity"
            iconTone={st().tapRunning ? "success" : "warning"}
            title={t("general.eventTapTitle")}
            description={!st().tapRunning && st().lastError ? st().lastError! : undefined}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().tapRunning ? t("common.running") : t("common.notReady")}
                  tone={st().tapRunning ? "success" : "warning"}
                />
                <GlassButton label={t("common.refreshStatus")} compact onPress={refreshStatus} />
              </View>
            }
          />
          <GlassDivider />
          <SettingRow
            icon="hand"
            iconTone={st().systemDragGestureEnabled ? "warning" : "success"}
            title={t("general.systemDragTitle")}
            description={
              st().systemDragGestureEnabled ? t("general.systemDragConflict") : undefined
            }
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().systemDragGestureEnabled ? t("common.conflict") : t("common.normal")}
                  tone={st().systemDragGestureEnabled ? "warning" : "success"}
                />
                <If when={st().systemDragGestureEnabled}>
                  <GlassButton
                    label={t("general.systemDragDisable")}
                    compact
                    onPress={disableSystemDragGesture}
                  />
                </If>
              </View>
            }
          />
        </View>
      </GlassCard>

      <GlassCard icon="rotateCcw" title={t("general.resetCardTitle")}>
        <SettingRow
          icon="rotateCcw"
          title={t("general.resetTitle")}
          right={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <GlassButton label={t("general.resetButton")} compact onPress={resetAllConfig} />
              <GlassButton
                label={t("general.quitButton")}
                variant="danger"
                compact
                onPress={() => {
                  BetterMacEngine.shutdown();
                  Application.quit();
                }}
              />
            </View>
          }
        />
      </GlassCard>
    </View>
  );
}
