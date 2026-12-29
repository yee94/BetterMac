import { Text, View } from "nsh";
import { t } from "../i18n";
import {
  activeSection,
  config,
  disableSystemDragGesture,
  formatLeaderKey,
  formatModifiers,
  getModuleRuntimeState,
  isEngineReady,
  openAccessibilitySettings,
  openInputMonitoringSettings,
  refreshStatus,
  requestAccessibilityPermission,
  requestInputMonitoringPermission,
  status,
  updateLauncherConfig,
  updateMouseConfig,
  updateWindowConfig,
} from "../state/store";
import {
  liquidGlassSurface,
  springMotion,
  usePalette,
} from "../theme/tokens";
import {
  FeatureIllustration,
  type IllustrationName,
  type IllustrationState,
} from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
import { GlassSwitch } from "../ui/GlassSwitch";
import { Icon, type IconName } from "../ui/Icon";
import { BrandLogo, type ModuleRuntimeState } from "../ui/PageHeader";
import { SettingIconBadge } from "../ui/SettingRow";

export function OverviewPage() {
  const pal = () => usePalette();
  const cfg = () => config();
  const st = () => status();
  const engineReady = () => isEngineReady();
  const hasLauncherGroups = () =>
    cfg().launcher.bindings.some((b) => b.enabled && b.actionType === "group");

  const heroStatus = () => {
    const p = pal();
    if (!cfg().masterEnabled) {
      return { bg: p.controlBg, dot: p.textMuted, fg: p.textSecondary, text: t("common.paused") };
    }
    if (engineReady()) {
      return { bg: p.successSoft, dot: p.success, fg: p.success, text: t("overview.heroStatusRunning") };
    }
    return {
      bg: p.warningSoft,
      dot: p.warning,
      fg: p.warning,
      text: st().accessibilityTrusted ? t("overview.heroStatusTapNotReady") : t("common.pendingAuth"),
    };
  };

  const windowGestureSummary = () => {
    const w = cfg().window;
    const moveKey = formatModifiers(w.moveModifiers).replaceAll(" + ", "");
    const base =
      w.triggerMode === "hover"
        ? t("overview.summaryWindowHover", { moveKey })
        : t("overview.summaryWindowDrag", {
            moveKey,
            resizeKey: formatModifiers(w.resizeModifiers).replaceAll(" + ", ""),
          });
    const parts = [base];
    if (w.snapEnabled) parts.push(t("overview.summarySnap"));
    if (w.switcherEnabled) parts.push(t("overview.summarySwitcher"));
    if (w.dockPreviewEnabled) parts.push(t("overview.summaryDockPreview"));
    const shortcutCount = w.shortcutsEnabled
      ? w.shortcuts.filter((s) => s.enabled).length
      : 0;
    if (shortcutCount > 0) parts.push(t("overview.summaryShortcuts", { count: shortcutCount }));
    return parts.join(" · ");
  };

  const mouseSummary = () => {
    const m = cfg().mouse;
    const items: string[] = [];
    if (m.reverseVertical) items.push(t("overview.summaryReverseScroll"));
    if (m.smoothScroll) items.push(t("overview.summarySmoothScroll"));
    if (m.disablePointerAcceleration) items.push(t("overview.summaryLinearPointer"));
    if (m.dragGestures.some((g) => g.enabled)) items.push(t("overview.summaryDragGestures"));
    if (m.button4Action !== "default" || m.button5Action !== "default") {
      items.push(t("overview.summarySideButtons"));
    }
    return items.length > 0 ? items.join(" · ") : t("overview.summaryMousePaused");
  };

  const launcherSummary = () => {
    const l = cfg().launcher;
    const count = l.bindings.filter((b) => b.enabled).length;
    const keyLabel = l.leaderKey === "space" ? "Space" : formatLeaderKey(l.leaderKey);
    return hasLauncherGroups()
      ? t("overview.summaryLauncherGroups", { key: keyLabel })
      : t("overview.summaryLauncherCount", { key: keyLabel, count });
  };

  const windowRuntime = () => getModuleRuntimeState("window");
  const mouseRuntime = () => getModuleRuntimeState("mouse");
  const launcherRuntime = () => getModuleRuntimeState("launcher");

  const needsPermissionCard = () =>
    !st().accessibilityTrusted || !st().inputMonitoringGranted || !st().tapRunning;

  return (
    <View style={{ gap: 18 }}>
      {/* Executive Liquid Glass Hero Card (3D Glass Logo + Refined Editorial SVG) */}
      <View
        style={[
          liquidGlassSurface(24, { variant: "regular" }),
          {
            paddingLeft: 26,
            paddingRight: 20,
            paddingVertical: 22,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 22,
          },
        ]}
      >
        <View style={{ flex: 1, gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <BrandLogo size={48} />
            <View style={{ flex: 1, gap: 5 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text
                  style={{
                    fontSize: 26,
                    fontWeight: "700",
                    letterSpacing: -0.7,
                    color: pal().textPrimary,
                  }}
                >
                  BetterMac
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 3.5,
                    borderRadius: 999,
                    backgroundColor: heroStatus().bg,
                    borderWidth: 0.5,
                    borderColor: pal().cardInnerDivider,
                  }}
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 999,
                      backgroundColor: heroStatus().dot,
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "600",
                      color: heroStatus().fg,
                    }}
                  >
                    {heroStatus().text}
                  </Text>
                </View>
              </View>
              <Text style={{ fontSize: 13, lineHeight: 19.5, color: pal().textSecondary }}>
                {t("overview.heroDescription")}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <GlassButton
              label={t("overview.ctaLauncher")}
              variant="primary"
              compact
              onPress={() => activeSection.set("launcher")}
            />
            <GlassButton
              label={t("overview.ctaMouse")}
              variant="glass"
              compact
              onPress={() => activeSection.set("mouse")}
            />
          </View>
        </View>

        <FeatureIllustration
          name="hero-workspace"
          width={268}
          height={144}
          state={{
            triggerMode: cfg().window.triggerMode,
            smoothScroll: cfg().mouse.smoothScroll,
            leaderKey: cfg().launcher.leaderKey,
            hasGroups: hasLauncherGroups(),
            ready: engineReady(),
          }}
        />
      </View>

      {/* Permission truth banner (Accessibility + Input Monitoring + Tap status) */}
      <If when={needsPermissionCard()}>
        <GlassCard
          icon="shield"
          title={
            !st().accessibilityTrusted
              ? t("overview.permTitleNeedAuth")
              : !st().tapRunning
                ? t("overview.permTitleTapNotReady")
                : t("overview.permTitleInputMonitoring")
          }
          subtitle={
            !st().accessibilityTrusted
              ? t("overview.permSubtitleNeedAuth")
              : !st().tapRunning
                ? t("overview.permSubtitleTapNotReady")
                : t("overview.permSubtitleInputMonitoring")
          }
          headerRight={
            <GlassButton label={t("common.refreshStatus")} compact onPress={refreshStatus} />
          }
        >
          <View style={{ gap: 12 }}>
            <PermissionRow
              icon="accessibility"
              title={t("overview.permAccessibilityTitle")}
              detail={!st().accessibilityTrusted ? t("overview.permAccessibilityDetail") : undefined}
              granted={st().accessibilityTrusted && st().tapRunning}
              statusText={
                st().accessibilityTrusted
                  ? st().tapRunning
                    ? t("common.granted")
                    : t("overview.permTapNotReady")
                  : t("common.pendingAuth")
              }
              onRequest={requestAccessibilityPermission}
              onOpenSettings={openAccessibilitySettings}
            />
            <GlassDivider />
            <PermissionRow
              icon="keyboard"
              title={t("overview.permInputMonitoringTitle")}
              detail={!st().inputMonitoringGranted ? t("overview.permInputMonitoringDetail") : undefined}
              granted={st().inputMonitoringGranted}
              statusText={st().inputMonitoringGranted ? t("common.granted") : t("common.pendingAuth")}
              onRequest={requestInputMonitoringPermission}
              onOpenSettings={openInputMonitoringSettings}
            />
          </View>
        </GlassCard>
      </If>

      {/* System drag gesture conflict notice */}
      <If when={st().systemDragGestureEnabled}>
        <GlassCard
          icon="alert"
          title={t("overview.conflictTitle")}
          subtitle={t("overview.conflictSubtitle")}
          badge={t("overview.conflictBadge")}
          badgeTone="warning"
          headerRight={
            <GlassButton
              label={t("overview.conflictAction")}
              variant="glass"
              compact
              onPress={disableSystemDragGesture}
            />
          }
        />
      </If>

      {/* Three Clean Liquid Glass Capability Cards with Reactive Flat SVGs */}
      <View style={{ flexDirection: "row", gap: 16 }}>
        <CapabilityTile
          icon="window"
          title={t("nav.window")}
          description={t("overview.tileWindowDesc")}
          summary={windowGestureSummary()}
          illustration="card-window"
          illustrationState={{
            triggerMode: cfg().window.triggerMode,
            moveModifiers: cfg().window.moveModifiers,
            ready: windowRuntime() === "active",
          }}
          enabled={cfg().window.enabled}
          disabled={!cfg().masterEnabled}
          runtimeState={windowRuntime()}
          switchLabel={t("overview.tileWindowSwitchA11y")}
          actionLabel={t("overview.tileWindowAction")}
          onToggle={(v) => updateWindowConfig({ enabled: v })}
          onOpen={() => activeSection.set("window")}
        />
        <CapabilityTile
          icon="mouse"
          title={t("nav.mouse")}
          description={t("overview.tileMouseDesc")}
          summary={mouseSummary()}
          illustration="card-mouse"
          illustrationState={{
            reverseVertical: cfg().mouse.reverseVertical,
            smoothScroll: cfg().mouse.smoothScroll,
            smoothPreset: cfg().mouse.smoothPreset,
            ready: mouseRuntime() === "active",
          }}
          enabled={cfg().mouse.enabled}
          disabled={!cfg().masterEnabled}
          runtimeState={mouseRuntime()}
          switchLabel={t("overview.tileMouseSwitchA11y")}
          actionLabel={t("overview.tileMouseAction")}
          onToggle={(v) => updateMouseConfig({ enabled: v })}
          onOpen={() => activeSection.set("mouse")}
        />
        <CapabilityTile
          icon="launcher"
          title={t("nav.launcher")}
          description={t("overview.tileLauncherDesc")}
          summary={launcherSummary()}
          illustration="card-launcher"
          illustrationState={{
            leaderKey: cfg().launcher.leaderKey,
            hasGroups: hasLauncherGroups(),
            ready: launcherRuntime() === "active",
          }}
          enabled={cfg().launcher.enabled}
          disabled={!cfg().masterEnabled}
          runtimeState={launcherRuntime()}
          switchLabel={t("overview.tileLauncherSwitchA11y")}
          actionLabel={t("overview.tileLauncherAction")}
          onToggle={(v) => updateLauncherConfig({ enabled: v })}
          onOpen={() => activeSection.set("launcher")}
        />
      </View>

      {/* Floating Liquid Glass Telemetry Bar */}
      <View
        style={[
          liquidGlassSurface(20, { variant: "regular" }),
          {
            flexDirection: "row",
            paddingVertical: 15,
            paddingHorizontal: 10,
            alignItems: "center",
          },
        ]}
      >
        <MetricCell
          label={t("overview.metricAccessibility")}
          value={st().accessibilityTrusted ? t("common.granted") : t("common.notGranted")}
          tone={st().accessibilityTrusted ? "success" : "warning"}
        />
        <MetricSep />
        <MetricCell
          label={t("overview.metricInputMonitoring")}
          value={st().inputMonitoringGranted ? t("common.granted") : t("common.notGranted")}
          tone={st().inputMonitoringGranted ? "success" : "warning"}
        />
        <MetricSep />
        <MetricCell
          label={t("overview.metricEventTap")}
          value={st().tapRunning ? t("common.active") : t("common.notReady")}
          tone={st().tapRunning ? "success" : "warning"}
        />
        <MetricSep />
        <MetricCell label={t("overview.metricWindowActions")} value={`${st().windowActionsCount}`} tone="neutral" />
        <MetricSep />
        <MetricCell label={t("overview.metricSmoothFrames")} value={`${st().smoothScrollFrames}`} tone="neutral" />
        <MetricSep />
        <MetricCell label={t("overview.metricLauncherTriggers")} value={`${st().launcherTriggersCount}`} tone="neutral" />
      </View>
    </View>
  );
}

function PermissionRow(props: {
  icon: IconName;
  title: string;
  detail?: string;
  granted: boolean;
  statusText: string;
  onRequest: () => void;
  onOpenSettings: () => void;
}) {
  const pal = () => usePalette();

  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1 }}>
        <SettingIconBadge icon={props.icon} tone={props.granted ? "success" : "warning"} />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
              {props.title}
            </Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor: props.granted ? pal().successSoft : pal().warningSoft,
              }}
            >
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: props.granted ? pal().success : pal().warning,
                }}
              />
              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: "600",
                  color: props.granted ? pal().success : pal().warning,
                }}
              >
                {props.statusText}
              </Text>
            </View>
          </View>
          <If when={Boolean(props.detail)}>
            <Text style={{ fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
              {props.detail}
            </Text>
          </If>
        </View>
      </View>

      <If when={!props.granted}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <GlassButton label={t("common.requestPermission")} variant="primary" compact onPress={props.onRequest} />
          <GlassButton label={t("common.systemSettings")} compact onPress={props.onOpenSettings} />
        </View>
      </If>
    </View>
  );
}

function CapabilityTile(props: {
  icon: IconName;
  title: string;
  description: string;
  summary: string;
  illustration: IllustrationName;
  illustrationState: IllustrationState;
  enabled: boolean;
  disabled: boolean;
  runtimeState: ModuleRuntimeState;
  switchLabel: string;
  actionLabel: string;
  onToggle: (v: boolean) => void;
  onOpen: () => void;
}) {
  const pal = () => usePalette();

  const stageOpacity = () => {
    if (props.runtimeState === "active") return 1;
    if (props.runtimeState === "needsAuth") return 0.9;
    return 0.44;
  };

  return (
    <View
      style={[
        liquidGlassSurface(22, { variant: "regular" }),
        {
          flex: 1,
          overflow: "hidden",
        },
      ]}
    >
      {/* Clean borderless flat SVG guide stage */}
      <View
        style={{
          paddingHorizontal: 10,
          paddingTop: 14,
          paddingBottom: 8,
          borderBottomWidth: 0.5,
          borderBottomColor: pal().cardInnerDivider,
          opacity: stageOpacity(),
          ...springMotion("opacity"),
        }}
      >
        <FeatureIllustration
          name={props.illustration}
          height={102}
          state={props.illustrationState}
        />
      </View>

      {/* Clean Liquid Glass body */}
      <View style={{ padding: 16, gap: 12, flex: 1, justifyContent: "space-between" }}>
        <View style={{ gap: 9 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
              <Icon
                name={props.icon}
                size={15}
                color={props.runtimeState === "active" ? pal().accent : pal().textSecondary}
              />
              <Text style={{ fontSize: 15.5, fontWeight: "600", letterSpacing: -0.2, color: pal().textPrimary }}>
                {props.title}
              </Text>
              <If when={props.runtimeState === "needsAuth"}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4.5,
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: pal().warningSoft,
                  }}
                >
                  <View
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 999,
                      backgroundColor: pal().warning,
                    }}
                  />
                  <Text style={{ fontSize: 10, fontWeight: "600", color: pal().warning }}>
                    {t("common.pendingAuth")}
                  </Text>
                </View>
              </If>
            </View>
            <GlassSwitch
              checked={props.enabled}
              disabled={props.disabled}
              accessibilityLabel={props.switchLabel}
              onChange={props.onToggle}
            />
          </View>

          <Text style={{ fontSize: 12, lineHeight: 18, color: pal().textSecondary }}>
            {props.description}
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          <View
            style={{
              paddingHorizontal: 9,
              paddingVertical: 5,
              borderRadius: 9,
              borderCurve: "continuous",
              backgroundColor: pal().segmentWellBg,
              borderWidth: 0.5,
              borderColor: pal().cardInnerDivider,
            }}
          >
            <Text style={{ fontSize: 11, color: pal().textMuted, numberOfLines: 1 }}>
              {props.summary}
            </Text>
          </View>

          <GlassButton compact
            label={props.actionLabel} style={{ alignSelf: "stretch" }}
            onPress={props.onOpen}
            accessibilityLabel={props.actionLabel}
          />
        </View>
      </View>
    </View>
  );
}

function MetricSep() {
  const pal = () => usePalette();
  return <View style={{ width: 0.5, height: 24, backgroundColor: pal().cardInnerDivider }} />;
}

function MetricCell(props: { label: string; value: string; tone: "success" | "warning" | "neutral" }) {
  const pal = () => usePalette();
  const valueColor = () => {
    const p = pal();
    if (props.tone === "success") return p.success;
    if (props.tone === "warning") return p.warning;
    return p.textPrimary;
  };
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 3 }}>
      <Text
        style={{
          fontSize: 14.5,
          fontWeight: "600",
          fontVariant: ["tabular-nums"],
          color: valueColor(),
        }}
      >
        {props.value}
      </Text>
      <Text style={{ fontSize: 11, color: pal().textMuted }}>{props.label}</Text>
    </View>
  );
}
