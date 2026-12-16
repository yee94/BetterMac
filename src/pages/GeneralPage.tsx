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
import { supportsLiquidGlass, usePalette } from "../theme/tokens";
import { FeatureIllustration } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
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
  const pal = () => usePalette();
  const st = () => status();

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader
        title="通用与系统"
        subtitle="启动项、菜单栏常驻、原生液态玻璃渲染状态与权限冲突诊断。"
      />

      <GlassCard title="应用行为">
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="general-glass"
            height={102}
            state={{ ready: isEngineReady() }}
          />

          <SettingRow
            title="登录 macOS 时自动启动"
            description="通过系统 SMAppService 注册登录项（打包为 .app 后生效）。"
            right={
              <GlassSwitch
                checked={props.launchAtLogin}
                accessibilityLabel="登录时自动启动"
                onChange={props.onToggleLaunchAtLogin}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            title="动态程序坞与菜单栏常驻"
            description="打开设置窗口时自动在程序坞显示图标；关闭窗口后隐藏至右上角菜单栏低占用常驻，不占据 Dock 位置。"
            badge="动态 Dock"
          />
          <GlassDivider />
          <SettingRow
            title="原生液态玻璃渲染"
            description={
              supportsLiquidGlass()
                ? `已启用 macOS ${platform.version} 原生 NSGlassEffectView 材质与系统明暗色自适应。`
                : "当前系统使用高斯模糊毛玻璃回退材质。"
            }
            badge={supportsLiquidGlass() ? "Liquid Glass" : "Blur"}
          />
        </View>
      </GlassCard>

      <GlassCard
        title="权限与冲突检查"
        subtitle="所有全局交互增强均以真实系统授权与事件钩子状态为准，未完成授权时不会标记为已生效。"
        headerRight={<GlassButton label="刷新状态" compact onPress={refreshStatus} />}
      >
        <View style={{ gap: 14 }}>
          <SettingRow
            title="辅助功能权限（Accessibility）"
            description={
              st().accessibilityTrusted
                ? "已获得 macOS 辅助功能授权，允许窗口任意拖移缩放与全局快捷键控制。"
                : "尚未授权。请在系统设置 -> 隐私与安全性 -> 辅助功能中勾选 BetterMac。"
            }
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().accessibilityTrusted ? "已授权" : "待授权"}
                  tone={st().accessibilityTrusted ? "success" : "warning"}
                />
                <If when={!st().accessibilityTrusted}>
                  <GlassButton
                    label="请求授权"
                    variant="primary"
                    compact
                    onPress={requestAccessibilityPermission}
                  />
                </If>
                <GlassButton label="系统设置" compact onPress={openAccessibilitySettings} />
              </View>
            }
          />
          <GlassDivider />
          <SettingRow
            title="输入监控权限（Input Monitoring）"
            description={
              st().inputMonitoringGranted
                ? "已获得输入监控授权，全局键盘与外接鼠标侧键监听稳定可用。"
                : "尚未授权。请在系统设置 -> 隐私与安全性 -> 输入监控中勾选 BetterMac，以保证全局按键监听稳定。"
            }
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().inputMonitoringGranted ? "已授权" : "待授权"}
                  tone={st().inputMonitoringGranted ? "success" : "warning"}
                />
                <If when={!st().inputMonitoringGranted}>
                  <GlassButton
                    label="请求授权"
                    variant="primary"
                    compact
                    onPress={requestInputMonitoringPermission}
                  />
                </If>
                <GlassButton label="系统设置" compact onPress={openInputMonitoringSettings} />
              </View>
            }
          />
          <GlassDivider />
          <SettingRow
            title="全局事件钩子（CGEventTap）"
            description={
              st().tapRunning
                ? "CGEventTap 事件监听线程活跃运行中，所有已开启模块实时响应。"
                : st().lastError
                  ? `事件钩子未就绪：${st().lastError}`
                  : st().accessibilityTrusted
                    ? "辅助功能已授权，但事件钩子尚未激活；请点击刷新状态或在系统设置中重新勾选。"
                    : "等待完成辅助功能授权后自动激活，在此之前所有增强模块均处于待授权状态。"
            }
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().tapRunning ? "运行中" : "未就绪"}
                  tone={st().tapRunning ? "success" : "warning"}
                />
                <GlassButton label="刷新状态" compact onPress={refreshStatus} />
              </View>
            }
          />
          <GlassDivider />
          <SettingRow
            title="系统原生窗口拖移手势"
            description={
              st().systemDragGestureEnabled
                ? "已开启 NSWindowShouldDragOnGesture，建议关闭以免与 Ctrl + Cmd 冲突。"
                : "未开启，与 BetterMac 的 Ctrl + Cmd 窗口操控无冲突。"
            }
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StatusChip
                  label={st().systemDragGestureEnabled ? "有冲突" : "正常"}
                  tone={st().systemDragGestureEnabled ? "warning" : "success"}
                />
                <If when={st().systemDragGestureEnabled}>
                  <GlassButton label="关闭冲突" compact onPress={disableSystemDragGesture} />
                </If>
              </View>
            }
          />
        </View>
      </GlassCard>

      <GlassCard title="重置与退出">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: pal().textPrimary }}>
              恢复默认设置
            </Text>
            <Text style={{ fontSize: 12, color: pal().textSecondary }}>
              将窗口操控、鼠标增强与快捷启动所有选项恢复为出厂推荐值。
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <GlassButton label="恢复默认" compact onPress={resetAllConfig} />
            <GlassButton
              label="退出 BetterMac"
              variant="danger"
              compact
              onPress={() => {
                BetterMacEngine.shutdown();
                Application.quit();
              }}
            />
          </View>
        </View>
      </GlassCard>
    </View>
  );
}
