import { Text, View } from "nsh";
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
      return { bg: p.controlBg, dot: p.textMuted, fg: p.textSecondary, text: "已暂停" };
    }
    if (engineReady()) {
      return { bg: p.successSoft, dot: p.success, fg: p.success, text: "引擎运行中" };
    }
    return {
      bg: p.warningSoft,
      dot: p.warning,
      fg: p.warning,
      text: st().accessibilityTrusted ? "事件钩子未就绪" : "待授权",
    };
  };

  const windowGestureSummary = () => {
    const w = cfg().window;
    const moveKey = formatModifiers(w.moveModifiers).replaceAll(" + ", "");
    const base =
      w.triggerMode === "hover"
        ? `${moveKey} 悬停移窗与缩放`
        : `${moveKey} 拖移 · ${formatModifiers(w.resizeModifiers).replaceAll(" + ", "")} 缩放`;
    const parts = [base];
    if (w.snapEnabled) parts.push("吸附");
    if (w.switcherEnabled) parts.push("窗口切换");
    if (w.dockPreviewEnabled) parts.push("程序坞预览");
    const shortcutCount = w.shortcutsEnabled
      ? w.shortcuts.filter((s) => s.enabled).length
      : 0;
    if (shortcutCount > 0) parts.push(`${shortcutCount} 项快捷键`);
    return parts.join(" · ");
  };

  const mouseSummary = () => {
    const m = cfg().mouse;
    const items: string[] = [];
    if (m.reverseVertical) items.push("反向滚轮");
    if (m.smoothScroll) items.push("120Hz 平滑");
    if (m.disablePointerAcceleration) items.push("线性指针");
    if (m.dragGestures.some((g) => g.enabled)) items.push("拖动手势");
    if (m.button4Action !== "default" || m.button5Action !== "default") items.push("侧键");
    return items.length > 0 ? items.join(" · ") : "已暂停增强项";
  };

  const launcherSummary = () => {
    const l = cfg().launcher;
    const count = l.bindings.filter((b) => b.enabled).length;
    const keyLabel = l.leaderKey === "space" ? "Space" : formatLeaderKey(l.leaderKey);
    return hasLauncherGroups()
      ? `${keyLabel} + 字母 · 含 F → D 分组`
      : `${keyLabel} + 字母 · ${count} 项直达`;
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
                一站式 macOS 桌面交互增强：任意位置拖移缩放窗口、外接鼠标丝滑滚轮、按住空格一键直达应用。
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <GlassButton
              label="空格一触即达"
              variant="primary"
              compact
              onPress={() => activeSection.set("launcher")}
            />
            <GlassButton
              label="自定义鼠标手势"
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
              ? "需要系统授权"
              : !st().tapRunning
                ? "全局事件钩子未就绪"
                : "建议开启输入监控权限"
          }
          subtitle={
            !st().accessibilityTrusted
              ? "授权后窗口操控、平滑滚轮与快捷启动将立即生效。"
              : !st().tapRunning
                ? "辅助功能已授权，请刷新状态或在系统设置中重新勾选 BetterMac。"
                : "开启后可确保全局先导键与鼠标侧键稳定触发。"
          }
          headerRight={
            <GlassButton label="刷新状态" compact onPress={refreshStatus} />
          }
        >
          <View style={{ gap: 12 }}>
            <PermissionRow
              icon="accessibility"
              title="辅助功能权限"
              detail={!st().accessibilityTrusted ? "用于窗口拖移缩放、平滑滚轮与快捷启动。" : undefined}
              granted={st().accessibilityTrusted && st().tapRunning}
              statusText={
                st().accessibilityTrusted
                  ? st().tapRunning
                    ? "已授权"
                    : "钩子未就绪"
                  : "待授权"
              }
              onRequest={requestAccessibilityPermission}
              onOpenSettings={openAccessibilitySettings}
            />
            <GlassDivider />
            <PermissionRow
              icon="keyboard"
              title="输入监控权限"
              detail={!st().inputMonitoringGranted ? "用于稳定监听全局先导键与鼠标侧键。" : undefined}
              granted={st().inputMonitoringGranted}
              statusText={st().inputMonitoringGranted ? "已授权" : "待授权"}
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
          title="系统原生窗口拖移手势冲突"
          subtitle="会占用 Ctrl + Cmd 拖动，建议关闭。"
          badge="建议关闭"
          badgeTone="warning"
          headerRight={
            <GlassButton
              label="一键关闭冲突"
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
          title="窗口操控"
          description="不必瞄准标题栏和细边框，窗口任意处按修饰键即可拖移缩放，拖至屏幕边缘自动吸附分屏。"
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
          switchLabel="启用窗口操控"
          actionLabel="自定义窗口操控"
          onToggle={(v) => updateWindowConfig({ enabled: v })}
          onOpen={() => activeSection.set("window")}
        />
        <CapabilityTile
          icon="mouse"
          title="鼠标增强"
          description="外接鼠标滚轮 120Hz 平滑与独立反向，不干扰触控板，支持去指针加速、侧键映射与 1:1 跟手切屏手势。"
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
          switchLabel="启用鼠标增强"
          actionLabel="自定义鼠标手势"
          onToggle={(v) => updateMouseConfig({ enabled: v })}
          onOpen={() => activeSection.set("mouse")}
        />
        <CapabilityTile
          icon="launcher"
          title="快捷启动"
          description="按住先导键加字母秒开或切换常用应用、目录与命令，支持多级分组；内置防误触，正常打字不中断。"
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
          switchLabel="启用快捷启动"
          actionLabel="空格一触即达"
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
          label="辅助功能"
          value={st().accessibilityTrusted ? "已授权" : "未授权"}
          tone={st().accessibilityTrusted ? "success" : "warning"}
        />
        <MetricSep />
        <MetricCell
          label="输入监控"
          value={st().inputMonitoringGranted ? "已授权" : "未授权"}
          tone={st().inputMonitoringGranted ? "success" : "warning"}
        />
        <MetricSep />
        <MetricCell
          label="事件钩子"
          value={st().tapRunning ? "活跃" : "未就绪"}
          tone={st().tapRunning ? "success" : "warning"}
        />
        <MetricSep />
        <MetricCell label="窗口操作" value={`${st().windowActionsCount}`} tone="neutral" />
        <MetricSep />
        <MetricCell label="平滑帧数" value={`${st().smoothScrollFrames}`} tone="neutral" />
        <MetricSep />
        <MetricCell label="快捷直达" value={`${st().launcherTriggersCount}`} tone="neutral" />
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
          <GlassButton label="请求授权" variant="primary" compact onPress={props.onRequest} />
          <GlassButton label="系统设置" compact onPress={props.onOpenSettings} />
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
                    待授权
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
