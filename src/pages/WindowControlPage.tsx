import { Text, View } from "nsh";
import {
  config,
  getModuleRuntimeState,
  isEngineReady,
  modifiersEqual,
  openAccessibilitySettings,
  requestAccessibilityPermission,
  type ResizeAnchorMode,
  type ResizeMouseButton,
  status,
  updateWindowConfig,
  type WindowTriggerMode,
} from "../state/store";
import { animateSectionLayout, usePalette } from "../theme/tokens";
import { AppExclusionPanel } from "../ui/AppExclusionPanel";
import { FeatureIllustration } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
import { GlassSegment } from "../ui/GlassSegment";
import { GlassSwitch } from "../ui/GlassSwitch";
import { ModifierPicker } from "../ui/ModifierPicker";
import { PageHeader } from "../ui/PageHeader";
import { SettingRow } from "../ui/SettingRow";

const TRIGGER_OPTIONS = [
  { value: "drag" as WindowTriggerMode, label: "按键 + 鼠标拖动" },
  { value: "hover" as WindowTriggerMode, label: "按键直接滑动（免点击）" },
];

const RESIZE_ANCHOR_OPTIONS = [
  { value: "quadrants" as ResizeAnchorMode, label: "智能象限（最近边/角）" },
  { value: "bottomRight" as ResizeAnchorMode, label: "固定右下角" },
];

const RESIZE_BUTTON_OPTIONS = [
  { value: "right" as ResizeMouseButton, label: "鼠标右键" },
  { value: "middle" as ResizeMouseButton, label: "鼠标中键" },
];

export function WindowControlPage() {
  const pal = () => usePalette();
  const w = () => config().window;
  const st = () => status();
  const runtimeState = () => getModuleRuntimeState("window");
  const moduleDisabled = () => !config().masterEnabled || !w().enabled;

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader
        title="窗口操控"
        subtitle="在窗口任意位置按住修饰键即可流畅移动与缩放，无需瞄准标题栏或细窄边框。"
        toggle={{
          checked: w().enabled,
          disabled: !config().masterEnabled,
          label: "启用窗口操控模块",
          runtimeState: runtimeState(),
          onRequestAuth: requestAccessibilityPermission,
          onChange: (v) => {
            animateSectionLayout();
            updateWindowConfig({ enabled: v });
          },
        }}
      />

      {/* Permission truth notice when enabled but engine is not yet authorized/active */}
      <If when={runtimeState() === "needsAuth"}>
        <GlassCard
          title={
            st().accessibilityTrusted
              ? "全局事件钩子未就绪，窗口操控暂未生效"
              : "窗口操控待授权，当前尚未生效"
          }
          subtitle={
            st().accessibilityTrusted
              ? "已保存你的偏好配置，但全局事件钩子尚未启动。请前往系统设置重新确认辅助功能授权。"
              : "已保存你的偏好配置，但任意位置拖移与缩放依赖 macOS 辅助功能权限，完成授权后将立即生效。"
          }
          badge="待授权"
          badgeTone="warning"
          headerRight={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <GlassButton
                label="请求授权"
                variant="primary"
                compact
                onPress={requestAccessibilityPermission}
              />
              <GlassButton label="系统设置" compact onPress={openAccessibilitySettings} />
            </View>
          }
        />
      </If>

      {/* Trigger mode & move modifiers */}
      <GlassCard title="触发方式与任意位置拖移" subtitle="支持经典按住鼠标拖动，也支持免点击直接移动指针。">
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="window-drag"
            height={112}
            state={{
              triggerMode: w().triggerMode,
              moveEnabled: w().moveEnabled,
              moveModifiers: w().moveModifiers,
              ready: isEngineReady(),
            }}
          />

          <GlassSegment
            value={w().triggerMode}
            options={TRIGGER_OPTIONS}
            disabled={moduleDisabled()}
            onChange={(mode) => {
              animateSectionLayout();
              updateWindowConfig({ triggerMode: mode });
            }}
          />

          <GlassDivider />

          <SettingRow
            title="移动窗口"
            description={
              w().triggerMode === "drag"
                ? "按住修饰键并用左键在窗口任意位置拖动。"
                : "按住修饰键直接滑动鼠标指针即可带着窗口移动。"
            }
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().moveEnabled}
                disabled={moduleDisabled()}
                accessibilityLabel="启用移动窗口"
                onChange={(v) => updateWindowConfig({ moveEnabled: v })}
              />
            }
          />

          <ModifierPicker
            label="移动窗口修饰键"
            value={w().moveModifiers}
            disabled={moduleDisabled() || !w().moveEnabled}
            onChange={(next) => updateWindowConfig({ moveModifiers: next })}
          />
        </View>
      </GlassCard>

      {/* Quadrant resizing card with 3x3 visual diagram */}
      <GlassCard title="智能象限缩放" subtitle="自动判断点击所在象限，从最近的边或角落平滑拉伸窗口。">
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="window-quadrants"
            height={112}
            state={{
              triggerMode: w().triggerMode,
              resizeEnabled: w().resizeEnabled,
              resizeModifiers: w().resizeModifiers,
              resizeMouseButton: w().resizeMouseButton,
              resizeMode: w().resizeMode,
              ready: isEngineReady(),
            }}
          />

          <SettingRow
            title="缩放窗口"
            description={
              w().triggerMode === "drag"
                ? "按住修饰键并用选定鼠标键拖动以拉伸窗口尺寸。"
                : "按住独立的缩放修饰键直接滑动鼠标调整尺寸。"
            }
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().resizeEnabled}
                disabled={moduleDisabled()}
                accessibilityLabel="启用缩放窗口"
                onChange={(v) => updateWindowConfig({ resizeEnabled: v })}
              />
            }
          />

          <ModifierPicker
            label="缩放窗口修饰键"
            hint={
              w().triggerMode === "hover" && modifiersEqual(w().moveModifiers, w().resizeModifiers)
                ? "免点击模式下，请为缩放设置不同于移动的修饰键组合。"
                : undefined
            }
            value={w().resizeModifiers}
            disabled={moduleDisabled() || !w().resizeEnabled}
            onChange={(next) => updateWindowConfig({ resizeModifiers: next })}
          />

          <If when={w().triggerMode === "drag"}>
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: "500", color: pal().textPrimary }}>
                缩放触发鼠标键
              </Text>
              <GlassSegment
                value={w().resizeMouseButton}
                options={RESIZE_BUTTON_OPTIONS}
                disabled={moduleDisabled() || !w().resizeEnabled}
                onChange={(btn) => updateWindowConfig({ resizeMouseButton: btn })}
              />
            </View>
          </If>

          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: "500", color: pal().textPrimary }}>
              缩放定位方式
            </Text>
            <GlassSegment
              value={w().resizeMode}
              options={RESIZE_ANCHOR_OPTIONS}
              disabled={moduleDisabled() || !w().resizeEnabled}
              onChange={(mode) => updateWindowConfig({ resizeMode: mode })}
            />
          </View>
        </View>
      </GlassCard>

      {/* Behavior & polish */}
      <GlassCard title="交互体验与保护">
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="window-polish"
            height={96}
            state={{
              focusOnAction: w().focusOnAction,
              ignoreFullscreen: w().ignoreFullscreen,
              disableEnhancedUi: w().disableEnhancedUi,
              escToCancel: w().escToCancel,
              ready: isEngineReady(),
            }}
          />

          <SettingRow
            title="操作时自动置顶窗口"
            description="拖动或缩放后台窗口时同步将其激活并提到最前。"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().focusOnAction}
                disabled={moduleDisabled()}
                accessibilityLabel="操作时自动置顶窗口"
                onChange={(v) => updateWindowConfig({ focusOnAction: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            title="忽略全屏窗口"
            description="在原生全屏应用或全屏游戏中自动放行，不误触发拖拽。"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().ignoreFullscreen}
                disabled={moduleDisabled()}
                accessibilityLabel="忽略全屏窗口"
                onChange={(v) => updateWindowConfig({ ignoreFullscreen: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            title="Electron / Chrome 流畅模式"
            description="拖动期间临时关闭 AXEnhancedUserInterface，消除浏览器与 VS Code 拖移掉帧。"
            badge="推荐"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().disableEnhancedUi}
                disabled={moduleDisabled()}
                accessibilityLabel="Electron 流畅模式"
                onChange={(v) => updateWindowConfig({ disableEnhancedUi: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            title="按 Esc 撤销本次移动或缩放"
            description="拖拽中途按下 Esc 立即中断并将窗口恢复至原位置与尺寸。"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().escToCancel}
                disabled={moduleDisabled()}
                accessibilityLabel="按 Esc 撤销操作"
                onChange={(v) => updateWindowConfig({ escToCancel: v })}
              />
            }
          />
        </View>
      </GlassCard>

      {/* Excluded apps */}
      <GlassCard>
        <AppExclusionPanel
          scope="window"
          excludedApps={w().excludedApps}
          disabled={moduleDisabled()}
        />
      </GlassCard>
    </View>
  );
}
