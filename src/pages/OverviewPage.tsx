import { Text, View } from "nsh";
import { Button } from "nsh/base";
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
  liquidGlassPill,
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
import { Icon } from "../ui/Icon";
import { BrandLogo, type ModuleRuntimeState } from "../ui/PageHeader";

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
    if (w.triggerMode === "hover") {
      return `${moveKey} 悬停移窗与缩放`;
    }
    const btn = w.resizeMouseButton === "right" ? "右键" : "中键";
    return `${moveKey} 左键拖移 · ${btn}缩放`;
  };

  const mouseSummary = () => {
    const m = cfg().mouse;
    const items: string[] = [];
    if (m.reverseVertical) items.push("反向滚轮");
    if (m.smoothScroll) items.push("120Hz 平滑");
    if (m.disablePointerAcceleration) items.push("线性指针");
    if (m.button4Action !== "default" || m.button5Action !== "default") items.push("侧键");
    return items.length > 0 ? items.join(" · ") : "已暂停增强项";
  };

  const launcherSummary = () => {
    const l = cfg().launcher;
    const count = l.bindings.filter((b) => b.enabled).length;
    const keyLabel = l.leaderKey === "space" ? "Space" : formatLeaderKey(l.leaderKey);
    return `${keyLabel} + 字母 · ${count} 项直达`;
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
                将窗口任意拖移缩放、外接鼠标 120Hz 平滑滚轮与空格快捷直达融为一体。
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <GlassButton
              label="配置空格直达"
              variant="primary"
              compact
              onPress={() => activeSection.set("launcher")}
            />
            <GlassButton
              label="调校平滑滚轮"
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
          title={
            !st().accessibilityTrusted
              ? "完成系统授权后功能才会实际生效"
              : !st().tapRunning
                ? "全局事件钩子未就绪，功能暂未激活"
                : "建议同时开启输入监控权限"
          }
          subtitle={
            !st().accessibilityTrusted
              ? "窗口操控、平滑滚轮与快捷启动均需 macOS 辅助功能与输入监控权限；未完成授权前，各模块将保持待授权状态。"
              : !st().tapRunning
                ? "已获得辅助功能信任，但底层 CGEventTap 尚未活跃。可刷新状态或在系统设置中重新勾选 BetterMac。"
                : "辅助功能已授权，开启输入监控可确保全局按键与鼠标事件监听在所有场景下稳定触发。"
          }
          badge={!st().accessibilityTrusted || !st().tapRunning ? "待授权" : "建议授权"}
          badgeTone="warning"
          headerRight={
            <GlassButton label="刷新状态" compact onPress={refreshStatus} />
          }
        >
          <View style={{ gap: 12 }}>
            <PermissionRow
              title="辅助功能权限（必需）"
              detail={
                st().accessibilityTrusted
                  ? st().tapRunning
                    ? "已授权，全局事件钩子运行正常。"
                    : "已勾选信任，但事件钩子暂未启动，请尝试重新打开系统设置开关。"
                  : "用于任意位置拖移缩放窗口、平滑外接鼠标滚轮与空格快捷启动。"
              }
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
              title="输入监控权限"
              detail={
                st().inputMonitoringGranted
                  ? "已授权，全局键盘与外接鼠标输入监听已就绪。"
                  : "用于稳定监听全局先导键与鼠标侧键输入，防止部分应用下事件丢失。"
              }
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
          title="检测到系统原生窗口拖移手势已开启"
          subtitle="macOS 隐藏项 NSWindowShouldDragOnGesture 会占用 Ctrl + Cmd + 左键拖动，建议关闭以免冲突。"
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
          title="窗口操控"
          summary={windowGestureSummary()}
          illustration="card-window"
          illustrationState={{
            triggerMode: cfg().window.triggerMode,
            moveModifiers: cfg().window.moveModifiers,
            resizeMode: cfg().window.resizeMode,
            ready: windowRuntime() === "active",
          }}
          enabled={cfg().window.enabled}
          disabled={!cfg().masterEnabled}
          runtimeState={windowRuntime()}
          switchLabel="启用窗口操控"
          actionLabel="配置修饰键与象限"
          onToggle={(v) => updateWindowConfig({ enabled: v })}
          onOpen={() => activeSection.set("window")}
        />
        <CapabilityTile
          title="鼠标增强"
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
          actionLabel="配置滚轮与侧键"
          onToggle={(v) => updateMouseConfig({ enabled: v })}
          onOpen={() => activeSection.set("mouse")}
        />
        <CapabilityTile
          title="快捷启动"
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
          actionLabel="配置空格直达与防误触"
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
  title: string;
  detail: string;
  granted: boolean;
  statusText: string;
  onRequest: () => void;
  onOpenSettings: () => void;
}) {
  const pal = () => usePalette();

  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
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
        <Text style={{ fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
          {props.detail}
        </Text>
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
  title: string;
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

  const badge = () => {
    const p = pal();
    if (props.runtimeState === "active") {
      return { dot: p.success, fg: p.success, bg: p.successSoft, text: "已生效" };
    }
    if (props.runtimeState === "needsAuth") {
      return { dot: p.warning, fg: p.warning, bg: p.warningSoft, text: "待授权" };
    }
    return { dot: p.textMuted, fg: p.textMuted, bg: p.controlBg, text: "已暂停" };
  };

  const stageOpacity = () => {
    if (props.runtimeState === "active") return 1;
    if (props.runtimeState === "needsAuth") return 0.62;
    return 0.42;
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
      <View style={{ padding: 16, gap: 11 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
            <Text style={{ fontSize: 15.5, fontWeight: "600", letterSpacing: -0.2, color: pal().textPrimary }}>
              {props.title}
            </Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4.5,
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor: badge().bg,
              }}
            >
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: badge().dot,
                  opacity: props.runtimeState === "off" ? 0.5 : 1,
                }}
              />
              <Text style={{ fontSize: 10, fontWeight: "600", color: badge().fg }}>
                {badge().text}
              </Text>
            </View>
          </View>
          <GlassSwitch
            checked={props.enabled}
            disabled={props.disabled}
            accessibilityLabel={props.switchLabel}
            onChange={props.onToggle}
          />
        </View>

        <Text style={{ fontSize: 12, color: pal().textSecondary, numberOfLines: 1 }}>
          {props.summary}
        </Text>

        <Button
          onPress={props.onOpen}
          accessibilityLabel={props.actionLabel}
          style={[
            liquidGlassPill("glass", 999),
            {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingVertical: 8,
              paddingHorizontal: 13,
              ...springMotion(),
            },
          ]}
          hoverStyle={{ backgroundColor: pal().controlHoverBg }}
          activeStyle={{ opacity: 0.84, transform: [{ scale: 0.97 }] }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: pal().textPrimary }}>
            {props.actionLabel}
          </Text>
          <Icon name="chevronRight" size={13} color={pal().textSecondary} />
        </Button>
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
