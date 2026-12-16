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
  const st = () => status();

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader title="通用与系统" subtitle="启动行为、系统权限状态与冲突诊断。" />

      <GlassCard icon="general" title="应用行为">
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="general-glass"
            height={102}
            state={{ ready: isEngineReady() }}
          />

          <SettingRow
            icon="power"
            title="登录 macOS 时自动启动"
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
            icon="dock"
            title="动态程序坞与菜单栏常驻"
            description="关窗后隐藏 Dock 图标，仅留菜单栏常驻。"
            badge="动态 Dock"
          />
          <GlassDivider />
          <SettingRow
            icon="sparkles"
            title="原生液态玻璃渲染"
            badge={supportsLiquidGlass() ? `Liquid Glass · macOS ${platform.version}` : "Blur"}
          />
          <GlassDivider />
          <SettingRow
            icon="rotateCcw"
            title="检查更新"
            description={currentVersion() ? `当前版本 ${currentVersion()}，更新来自 GitHub Releases。` : "更新来自 GitHub Releases。"}
            right={<GlassButton label="检查更新" compact onPress={checkForUpdatesManually} />}
          />
        </View>
      </GlassCard>

      <GlassCard
        icon="shield"
        title="权限与冲突检查"
        subtitle="以系统真实授权和事件钩子状态为准。"
        headerRight={<GlassButton label="刷新状态" compact onPress={refreshStatus} />}
      >
        <View style={{ gap: 14 }}>
          <SettingRow
            icon="accessibility"
            iconTone={st().accessibilityTrusted ? "success" : "warning"}
            title="辅助功能权限"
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
            icon="keyboard"
            iconTone={st().inputMonitoringGranted ? "success" : "warning"}
            title="输入监控权限"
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
            icon="activity"
            iconTone={st().tapRunning ? "success" : "warning"}
            title="全局事件钩子"
            description={!st().tapRunning && st().lastError ? st().lastError! : undefined}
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
            icon="hand"
            iconTone={st().systemDragGestureEnabled ? "warning" : "success"}
            title="系统原生窗口拖移手势"
            description={st().systemDragGestureEnabled ? "与 Ctrl + Cmd 冲突" : undefined}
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

      <GlassCard icon="rotateCcw" title="重置与退出">
        <SettingRow
          icon="rotateCcw"
          title="恢复默认设置"
          right={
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
          }
        />
      </GlassCard>
    </View>
  );
}
