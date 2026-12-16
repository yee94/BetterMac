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
        subtitle="独立控制外接鼠标滚轮、120Hz 物理平滑滚动、指针加速与侧键，完全不干扰触控板原生体验。"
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
          title={
            st().accessibilityTrusted
              ? "全局事件钩子未就绪，鼠标增强暂未生效"
              : "鼠标增强待授权，当前尚未生效"
          }
          subtitle={
            st().accessibilityTrusted
              ? "已保存滚轮、指针与侧键设置，但全局事件钩子尚未活跃，请前往系统设置重新确认辅助功能授权。"
              : "已保存滚轮、指针与侧键设置，但拦截外接鼠标滚轮与侧键依赖 macOS 辅助功能权限，授权完成后将立即生效。"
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
      <GlassCard title="滚轮方向与平滑滚动" subtitle="自动识别离散滚轮，触控板与妙控鼠标保持系统原生。">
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
            title="垂直滚轮独立反向"
            description="触控板保持自然滚动的同时，让鼠标滚轮按传统直觉方向滚动。"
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
            title="水平滚轮独立反向"
            description="反转外接鼠标横向滚轮或拇指滚轮方向。"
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
            title="120Hz 物理惯性平滑滚动"
            description="将刻度滚轮重塑为像素级平滑缓动，支持连滚惯性加速与即时反向刹停。"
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
            title="Shift + 滚轮横向滚动"
            description="按住 Shift 转动垂直滚轮即可左右平滑浏览表格与宽页面。"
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
            title="Option + 滚轮精细慢滚"
            description="按住 Option 滚动时自动降至 35% 步距，方便逐行精细定位。"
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
      <GlassCard title="指针曲线与微动保护">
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
            title="禁用鼠标指针加速度"
            description="通过 IOKit 移除 macOS 非线性指针加速曲线，获得 1:1 线性跟手定位；关闭或退出时自动还原系统原值。"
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
            title="防微动双击消抖"
            description="过滤老化鼠标按键在极短时间内产生的硬件误双击，同时自动屏蔽成对抬起事件。"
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

      <GlassCard title="Control + 右键手势" subtitle="按住 Control 和右键滑动，拖回起点可取消。系统不支持连续手势时，松开右键触发对应快捷键。">
        <SettingRow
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
      <GlassCard title="鼠标按键映射" subtitle="为侧键与中键绑定常用系统与导航动作。">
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
            title="侧键 4（后退键）"
            description="拇指靠后侧键，推荐绑定浏览器与编辑器通用后退。"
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
            title="侧键 5（前进键）"
            description="拇指靠前侧键，推荐绑定通用前进或桌面空间切换。"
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
            title="中键（滚轮按下）"
            description="滚轮点击动作，可设为调度中心或保持系统默认。"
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
