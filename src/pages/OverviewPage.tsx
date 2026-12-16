import { Text, View } from "nsh";
import { Button } from "nsh/base";
import {
  activeSection,
  config,
  disableSystemDragGesture,
  formatLeaderKey,
  formatModifiers,
  openAccessibilitySettings,
  requestAccessibilityPermission,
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
import { FeatureIllustration, type IllustrationName } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard } from "../ui/GlassCard";
import { GlassSwitch } from "../ui/GlassSwitch";
import { Icon } from "../ui/Icon";
import { BrandLogo } from "../ui/PageHeader";

export function OverviewPage() {
  const pal = () => usePalette();
  const cfg = () => config();
  const st = () => status();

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
                    backgroundColor:
                      cfg().masterEnabled && st().accessibilityTrusted
                        ? pal().successSoft
                        : pal().warningSoft,
                    borderWidth: 0.5,
                    borderColor: pal().cardInnerDivider,
                  }}
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 999,
                      backgroundColor:
                        cfg().masterEnabled && st().accessibilityTrusted
                          ? pal().success
                          : pal().warning,
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "600",
                      color:
                        cfg().masterEnabled && st().accessibilityTrusted
                          ? pal().success
                          : pal().warning,
                    }}
                  >
                    {cfg().masterEnabled
                      ? st().accessibilityTrusted
                        ? "引擎运行中"
                        : "等待授权"
                      : "已暂停"}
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

        <FeatureIllustration name="hero-workspace" width={268} height={144} />
      </View>

      {/* Accessibility permission banner */}
      <If when={!st().accessibilityTrusted}>
        <GlassCard
          title="需要开启 macOS 辅助功能权限"
          subtitle="监听全局修饰键、按住空格快捷启动以及平滑鼠标滚轮都需要一次辅助功能授权。授权完成后引擎自动激活。"
          badge="待授权"
          badgeTone="warning"
          headerRight={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <GlassButton label="请求授权" variant="primary" compact onPress={requestAccessibilityPermission} />
              <GlassButton label="系统设置" compact onPress={openAccessibilitySettings} />
            </View>
          }
        />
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

      {/* Three Clean Liquid Glass Capability Cards with Elegant Theme-Adaptive SVGs */}
      <View style={{ flexDirection: "row", gap: 16 }}>
        <CapabilityTile
          title="窗口操控"
          summary={windowGestureSummary()}
          illustration="card-window"
          enabled={cfg().window.enabled}
          disabled={!cfg().masterEnabled}
          switchLabel="启用窗口操控"
          actionLabel="配置修饰键与象限"
          onToggle={(v) => updateWindowConfig({ enabled: v })}
          onOpen={() => activeSection.set("window")}
        />
        <CapabilityTile
          title="鼠标增强"
          summary={mouseSummary()}
          illustration="card-mouse"
          enabled={cfg().mouse.enabled}
          disabled={!cfg().masterEnabled}
          switchLabel="启用鼠标增强"
          actionLabel="配置滚轮与侧键"
          onToggle={(v) => updateMouseConfig({ enabled: v })}
          onOpen={() => activeSection.set("mouse")}
        />
        <CapabilityTile
          title="快捷启动"
          summary={launcherSummary()}
          illustration="card-launcher"
          enabled={cfg().launcher.enabled}
          disabled={!cfg().masterEnabled}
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
          label="事件钩子"
          value={st().tapRunning ? "活跃" : "休眠"}
          tone={st().tapRunning ? "success" : "neutral"}
        />
        <MetricSep />
        <MetricCell label="窗口操作" value={`${st().windowActionsCount}`} tone="neutral" />
        <MetricSep />
        <MetricCell label="平滑帧数" value={`${st().smoothScrollFrames}`} tone="neutral" />
        <MetricSep />
        <MetricCell label="快捷直达" value={`${st().launcherTriggersCount}`} tone="neutral" />
        <MetricSep />
        <MetricCell label="拦截抖动" value={`${st().debouncedClicks}`} tone="neutral" />
      </View>
    </View>
  );
}

function CapabilityTile(props: {
  title: string;
  summary: string;
  illustration: IllustrationName;
  enabled: boolean;
  disabled: boolean;
  switchLabel: string;
  actionLabel: string;
  onToggle: (v: boolean) => void;
  onOpen: () => void;
}) {
  const pal = () => usePalette();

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
          opacity: props.enabled && !props.disabled ? 1 : 0.45,
          ...springMotion("opacity"),
        }}
      >
        <FeatureIllustration name={props.illustration} height={102} />
      </View>

      {/* Clean Liquid Glass body */}
      <View style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 15.5, fontWeight: "600", letterSpacing: -0.2, color: pal().textPrimary }}>
            {props.title}
          </Text>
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
