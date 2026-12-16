import { View } from "nsh";
import {
  applySmoothPreset,
  BUTTON_ACTION_OPTIONS,
  config,
  getModuleRuntimeState,
  isEngineReady,
  openAccessibilitySettings,
  requestAccessibilityPermission,
  type SmoothPreset,
  status,
  updateMouseConfig,
} from "../state/store";
import { animateSectionLayout } from "../theme/tokens";
import { AppExclusionPanel } from "../ui/AppExclusionPanel";
import { FeatureIllustration } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
import { GlassSegment } from "../ui/GlassSegment";
import { GlassSelect } from "../ui/GlassSelect";
import { GlassSlider } from "../ui/GlassSlider";
import { GlassSwitch } from "../ui/GlassSwitch";
import { PageHeader } from "../ui/PageHeader";
import { SettingRow } from "../ui/SettingRow";

const SMOOTH_PRESET_OPTIONS = [
  { value: "crisp" as SmoothPreset, label: "利落" },
  { value: "balanced" as SmoothPreset, label: "均衡" },
  { value: "silky" as SmoothPreset, label: "丝滑" },
  { value: "custom" as SmoothPreset, label: "自定义" },
];

export function MouseEnhancePage() {
  const m = () => config().mouse;
  const st = () => status();
  const runtimeState = () => getModuleRuntimeState("mouse");
  const moduleDisabled = () => !config().masterEnabled || !m().enabled;

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader
        title="鼠标增强"
        subtitle="独立增强外接鼠标滚轮、平滑滚动、指针曲线与侧键，不干扰触控板。"
        toggle={{
          checked: m().enabled,
          disabled: !config().masterEnabled,
          label: "启用鼠标增强模块",
          runtimeState: runtimeState(),
          onRequestAuth: requestAccessibilityPermission,
          onChange: (v) => {
            animateSectionLayout();
            updateMouseConfig({ enabled: v });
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
              : "鼠标滚轮与侧键增强依赖辅助功能权限，授权后立即生效。"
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

      {/* Scrolling card with 120Hz interpolation guide */}
      <GlassCard icon="scrollVertical" title="滚轮方向与平滑滚动" subtitle="仅作用于外接离散滚轮，触控板与妙控鼠标保持原生。">
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="mouse-scroll"
            height={114}
            state={{
              reverseVertical: m().reverseVertical,
              reverseHorizontal: m().reverseHorizontal,
              smoothScroll: m().smoothScroll,
              smoothPreset: m().smoothPreset,
              scrollSpeed: m().scrollSpeed,
              scrollDurationMs: m().scrollDurationMs,
              shiftHorizontalScroll: m().shiftHorizontalScroll,
              optionPreciseScroll: m().optionPreciseScroll,
              ready: isEngineReady(),
            }}
          />

          <SettingRow
            icon="scrollVertical"
            title="垂直滚轮独立反向"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().reverseVertical}
                disabled={moduleDisabled()}
                accessibilityLabel="垂直滚轮独立反向"
                onChange={(v) => updateMouseConfig({ reverseVertical: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="scrollHorizontal"
            title="水平滚轮独立反向"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().reverseHorizontal}
                disabled={moduleDisabled()}
                accessibilityLabel="水平滚轮独立反向"
                onChange={(v) => updateMouseConfig({ reverseHorizontal: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="bolt"
            title="120Hz 物理惯性平滑滚动"
            badge="120Hz"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().smoothScroll}
                disabled={moduleDisabled()}
                accessibilityLabel="启用平滑滚动"
                onChange={(v) => {
                  animateSectionLayout();
                  updateMouseConfig({ smoothScroll: v });
                }}
              />
            }
          />

          <If when={m().smoothScroll}>
            <View style={{ gap: 14, paddingTop: 4 }}>
              <GlassSegment
                value={m().smoothPreset}
                options={SMOOTH_PRESET_OPTIONS}
                disabled={moduleDisabled()}
                onChange={(preset) => {
                  animateSectionLayout();
                  applySmoothPreset(preset);
                }}
              />

              <If when={m().smoothPreset === "custom"}>
                <View style={{ gap: 14, paddingTop: 4 }}>
                  <GlassSlider
                    label="滚动速度倍率"
                    value={m().scrollSpeed}
                    valueText={`${m().scrollSpeed.toFixed(2)}×`}
                    min={0.4}
                    max={3.5}
                    step={0.05}
                    disabled={moduleDisabled()}
                    onChange={(v) => updateMouseConfig({ scrollSpeed: Number(v.toFixed(2)) })}
                  />
                  <GlassSlider
                    label="缓动持续时长"
                    value={m().scrollDurationMs}
                    valueText={`${Math.round(m().scrollDurationMs)} ms`}
                    min={100}
                    max={500}
                    step={10}
                    disabled={moduleDisabled()}
                    onChange={(v) => updateMouseConfig({ scrollDurationMs: Math.round(v) })}
                  />
                  <GlassSlider
                    label="连续快滚加速"
                    value={m().scrollAcceleration}
                    valueText={`${m().scrollAcceleration.toFixed(2)}×`}
                    min={1.0}
                    max={2.8}
                    step={0.05}
                    disabled={moduleDisabled()}
                    onChange={(v) => updateMouseConfig({ scrollAcceleration: Number(v.toFixed(2)) })}
                  />
                </View>
              </If>
            </View>
          </If>

          <GlassDivider />
          <SettingRow
            icon="scrollHorizontal"
            title="Shift + 滚轮横向滚动"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().shiftHorizontalScroll}
                disabled={moduleDisabled()}
                accessibilityLabel="Shift 滚轮横向滚动"
                onChange={(v) => updateMouseConfig({ shiftHorizontalScroll: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="crosshair"
            title="Option + 滚轮精细慢滚"
            badge="35%"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().optionPreciseScroll}
                disabled={moduleDisabled()}
                accessibilityLabel="Option 滚轮精细慢滚"
                onChange={(v) => updateMouseConfig({ optionPreciseScroll: v })}
              />
            }
          />
        </View>
      </GlassCard>

      {/* Pointer & micro-switch with curve + debounce illustration */}
      <GlassCard icon="gauge" title="指针曲线与微动保护" subtitle="移除指针非线性加速，过滤老化微动误双击。">
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="mouse-pointer"
            height={104}
            state={{
              disablePointerAcceleration: m().disablePointerAcceleration,
              pointerSpeed: m().pointerSpeed,
              debounceEnabled: m().debounceEnabled,
              debounceMs: m().debounceMs,
              ready: isEngineReady(),
            }}
          />

          <SettingRow
            icon="gauge"
            title="禁用鼠标指针加速度"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().disablePointerAcceleration}
                disabled={moduleDisabled()}
                accessibilityLabel="禁用指针加速度"
                onChange={(v) => updateMouseConfig({ disablePointerAcceleration: v })}
              />
            }
          />

          <If when={!m().disablePointerAcceleration}>
            <GlassSlider
              label="指针速度倍率"
              value={m().pointerSpeed}
              valueText={`${m().pointerSpeed.toFixed(2)}×`}
              min={0.4}
              max={2.4}
              step={0.05}
              disabled={moduleDisabled()}
              onChange={(v) => updateMouseConfig({ pointerSpeed: Number(v.toFixed(2)) })}
            />
          </If>

          <GlassDivider />

          <SettingRow
            icon="shield"
            title="防微动双击消抖"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().debounceEnabled}
                disabled={moduleDisabled()}
                accessibilityLabel="防微动双击消抖"
                onChange={(v) => {
                  animateSectionLayout();
                  updateMouseConfig({ debounceEnabled: v });
                }}
              />
            }
          />

          <If when={m().debounceEnabled}>
            <GlassSlider
              label="消抖时间窗口"
              value={m().debounceMs}
              valueText={`${m().debounceMs} ms`}
              min={15}
              max={120}
              step={5}
              disabled={moduleDisabled()}
              onChange={(v) => updateMouseConfig({ debounceMs: Math.round(v) })}
            />
          </If>
        </View>
      </GlassCard>

      <GlassCard icon="gesture" title="Control + 右键手势" subtitle="按住 Control 和右键四向滑动，拖回起点可取消。">
        <SettingRow
          icon="gesture"
          title="四向滑动"
          description="↑ 调度中心　↓ 当前应用窗口　← 下一个桌面　→ 上一个桌面"
          disabled={moduleDisabled()}
          right={
            <GlassSwitch
              checked={m().controlRightGestures}
              disabled={moduleDisabled()}
              accessibilityLabel="启用 Control + 右键手势"
              onChange={(v) => updateMouseConfig({ controlRightGestures: v })}
            />
          }
        />
      </GlassCard>

      {/* Button mapping with side-button diagram */}
      <GlassCard icon="mouse" title="鼠标按键映射" subtitle="自定义外接鼠标侧键与中键动作。">
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="mouse-buttons"
            height={102}
            state={{
              button4Action: m().button4Action,
              button5Action: m().button5Action,
              middleButtonAction: m().middleButtonAction,
              ready: isEngineReady(),
            }}
          />

          <SettingRow
            icon="arrowBack"
            title="侧键 4（后退键）"
            disabled={moduleDisabled()}
            right={
              <GlassSelect
                value={m().button4Action}
                options={BUTTON_ACTION_OPTIONS}
                disabled={moduleDisabled()}
                accessibilityLabel="侧键 4 映射动作"
                onChange={(action) => updateMouseConfig({ button4Action: action })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="arrowForward"
            title="侧键 5（前进键）"
            disabled={moduleDisabled()}
            right={
              <GlassSelect
                value={m().button5Action}
                options={BUTTON_ACTION_OPTIONS}
                disabled={moduleDisabled()}
                accessibilityLabel="侧键 5 映射动作"
                onChange={(action) => updateMouseConfig({ button5Action: action })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="mouseMiddle"
            title="中键（滚轮按下）"
            disabled={moduleDisabled()}
            right={
              <GlassSelect
                value={m().middleButtonAction}
                options={BUTTON_ACTION_OPTIONS}
                disabled={moduleDisabled()}
                accessibilityLabel="中键映射动作"
                onChange={(action) => updateMouseConfig({ middleButtonAction: action })}
              />
            }
          />
        </View>
      </GlassCard>

      {/* Excluded apps */}
      <GlassCard>
        <AppExclusionPanel
          scope="mouse"
          excludedApps={m().excludedApps}
          disabled={moduleDisabled()}
        />
      </GlassCard>
    </View>
  );
}
