import { Text, View } from "nsh";
import {
  config,
  getModuleRuntimeState,
  isEngineReady,
  modifiersEqual,
  openAccessibilitySettings,
  requestAccessibilityPermission,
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
import { WindowPreviewSection } from "../ui/WindowPreviewSection";
import { WindowShortcutsSection } from "../ui/WindowShortcutsSection";

const TRIGGER_OPTIONS = [
  { value: "drag" as WindowTriggerMode, label: "按键 + 鼠标拖动" },
  { value: "hover" as WindowTriggerMode, label: "按键直接滑动（免点击）" },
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
        subtitle="任意位置拖移与缩放、边缘吸附分屏、窗口切换预览与快捷键布局。"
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
          icon="shield"
          title={
            st().accessibilityTrusted
              ? "全局事件钩子未就绪"
              : "需要辅助功能授权"
          }
          subtitle={
            st().accessibilityTrusted
              ? "请在系统设置中重新勾选 BetterMac 后生效。"
              : "窗口拖移与缩放依赖辅助功能权限，授权后立即生效。"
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
      <GlassCard icon="move" title="触发方式与任意位置拖移" subtitle="按住修饰键即可在窗口任意区域移动，支持拖动或免点击滑动。">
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
            icon="move"
            title="移动窗口"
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

      <GlassCard icon="maximize" title="调整窗口大小" subtitle="拖动窗口任意位置均可自由调整宽高，靠近四边或四角会自动选择对应的角。">
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="window-resize"
            height={112}
            state={{
              triggerMode: w().triggerMode,
              resizeEnabled: w().resizeEnabled,
              resizeModifiers: w().resizeModifiers,
              ready: isEngineReady(),
            }}
          />

          <SettingRow
            icon="maximize"
            title="缩放窗口"
            description={
              w().triggerMode === "hover" &&
              w().moveEnabled &&
              !w().moveModifiers.shift &&
              modifiersEqual({ ...w().moveModifiers, shift: true }, w().resizeModifiers)
                ? "移动时按住 Shift 调整大小，松开 Shift 继续移动。"
                : undefined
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
              modifiersEqual(w().moveModifiers, w().resizeModifiers)
                ? "与移动修饰键重复，请设置不同组合。"
                : undefined
            }
            value={w().resizeModifiers}
            disabled={moduleDisabled() || !w().resizeEnabled}
            onChange={(next) => updateWindowConfig({ resizeModifiers: next })}
          />
        </View>
      </GlassCard>

      <GlassCard
        icon="overview"
        title="智能吸附"
        subtitle="拖动窗口到屏幕边缘或四角，松手自动分屏。"
        headerRight={
          <GlassSwitch
            checked={w().snapEnabled}
            disabled={moduleDisabled()}
            accessibilityLabel="启用智能吸附"
            onChange={(snapEnabled) => updateWindowConfig({ snapEnabled })}
          />
        }
      >
        <FeatureIllustration name="window-snap" height={124} state={{ snapEnabled: w().snapEnabled }} />
      </GlassCard>

      {/* Custom global window layout shortcuts */}
      <WindowShortcutsSection moduleDisabled={moduleDisabled()} />

      {/* Window switcher & Dock hover preview */}
      <WindowPreviewSection moduleDisabled={moduleDisabled()} />

      {/* Behavior & polish */}
      <GlassCard icon="sparkles" title="交互体验与保护">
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
            icon="bringToFront"
            title="操作时自动置顶窗口"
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
            icon="fullscreen"
            title="忽略全屏窗口"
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
            icon="bolt"
            title="Electron / Chrome 流畅模式"
            description="拖动时临时关闭辅助树，减少浏览器与 VS Code 掉帧。"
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
            icon="rotateCcw"
            title="按 Esc 撤销本次移动或缩放"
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
