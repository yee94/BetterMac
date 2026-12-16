import { platform, Text, View } from "nsh";
import { Application } from "nsh/desktop";
import { BetterMacEngine } from "bettermac-native";
import {
  disableSystemDragGesture,
  openAccessibilitySettings,
  refreshStatus,
  requestAccessibilityPermission,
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
          <FeatureIllustration name="general-glass" height={102} />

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
            title="菜单栏常驻运行"
            description="关闭设置窗口后自动隐藏至右上角菜单栏，保持后台低占用运行，不占据 Dock 位置。"
            badge="Accessory"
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

      <GlassCard title="权限与冲突检查">
        <View style={{ gap: 14 }}>
          <SettingRow
            title="辅助功能权限"
            description={
              st().accessibilityTrusted
                ? "已获得 macOS 辅助功能授权，事件钩子运行正常。"
                : "尚未授权。请在系统设置 -> 隐私与安全性 -> 辅助功能中勾选 BetterMac。"
            }
            badge={st().accessibilityTrusted ? "已授权" : "待授权"}
            right={
              <View style={{ flexDirection: "row", gap: 8 }}>
                <GlassButton label="刷新状态" compact onPress={refreshStatus} />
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
            title="系统原生窗口拖移手势"
            description={
              st().systemDragGestureEnabled
                ? "已开启 NSWindowShouldDragOnGesture，建议关闭以免与 Ctrl + Cmd 冲突。"
                : "未开启，与 BetterMac 的 Ctrl + Cmd 窗口操控无冲突。"
            }
            badge={st().systemDragGestureEnabled ? "有冲突" : "正常"}
            right={
              <If when={st().systemDragGestureEnabled}>
                <GlassButton label="关闭冲突" compact onPress={disableSystemDragGesture} />
              </If>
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
