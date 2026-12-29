import { View } from "nsh";
import { t } from "../i18n";
import {
  applySmoothPreset,
  config,
  getModuleRuntimeState,
  getMouseButtonActionOptions,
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
import { MouseGesturesSection } from "../ui/MouseGesturesSection";
import { PageHeader } from "../ui/PageHeader";
import { SettingRow } from "../ui/SettingRow";

function getSmoothPresetOptions() {
  return [
    { value: "crisp" as SmoothPreset, label: t("mouse.presetCrisp") },
    { value: "balanced" as SmoothPreset, label: t("mouse.presetBalanced") },
    { value: "silky" as SmoothPreset, label: t("mouse.presetSilky") },
    { value: "custom" as SmoothPreset, label: t("mouse.presetCustom") },
  ];
}

export function MouseEnhancePage() {
  const m = () => config().mouse;
  const st = () => status();
  const runtimeState = () => getModuleRuntimeState("mouse");
  const moduleDisabled = () => !config().masterEnabled || !m().enabled;

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader
        title={t("mouse.pageTitle")}
        subtitle={t("mouse.pageSubtitle")}
        toggle={{
          checked: m().enabled,
          disabled: !config().masterEnabled,
          label: t("mouse.enableModuleA11y"),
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
              ? t("overview.permTitleTapNotReady")
              : t("window.authTitleAccessibility")
          }
          subtitle={
            st().accessibilityTrusted
              ? t("window.authSubtitleTap")
              : t("mouse.authSubtitleAccessibility")
          }
          badge={t("common.pendingAuth")}
          badgeTone="warning"
          headerRight={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <GlassButton
                label={t("common.requestPermission")}
                variant="primary"
                compact
                onPress={requestAccessibilityPermission}
              />
              <GlassButton label={t("common.systemSettings")} compact onPress={openAccessibilitySettings} />
            </View>
          }
        />
      </If>

      {/* Scrolling card with 120Hz interpolation guide */}
      <GlassCard icon="scrollVertical" title={t("mouse.scrollCardTitle")} subtitle={t("mouse.scrollCardSubtitle")}>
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
            title={t("mouse.reverseVertical")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().reverseVertical}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.reverseVertical")}
                onChange={(v) => updateMouseConfig({ reverseVertical: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="scrollHorizontal"
            title={t("mouse.reverseHorizontal")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().reverseHorizontal}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.reverseHorizontal")}
                onChange={(v) => updateMouseConfig({ reverseHorizontal: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="bolt"
            title={t("mouse.smoothScrollTitle")}
            badge="120Hz"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().smoothScroll}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.smoothScrollEnableA11y")}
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
                options={getSmoothPresetOptions()}
                disabled={moduleDisabled()}
                onChange={(preset) => {
                  animateSectionLayout();
                  applySmoothPreset(preset);
                }}
              />

              <If when={m().smoothPreset === "custom"}>
                <View style={{ gap: 14, paddingTop: 4 }}>
                  <GlassSlider
                    label={t("mouse.scrollSpeed")}
                    value={m().scrollSpeed}
                    valueText={`${m().scrollSpeed.toFixed(2)}×`}
                    min={0.4}
                    max={3.5}
                    step={0.05}
                    disabled={moduleDisabled()}
                    onChange={(v) => updateMouseConfig({ scrollSpeed: Number(v.toFixed(2)) })}
                  />
                  <GlassSlider
                    label={t("mouse.scrollDuration")}
                    value={m().scrollDurationMs}
                    valueText={`${Math.round(m().scrollDurationMs)} ms`}
                    min={100}
                    max={500}
                    step={10}
                    disabled={moduleDisabled()}
                    onChange={(v) => updateMouseConfig({ scrollDurationMs: Math.round(v) })}
                  />
                  <GlassSlider
                    label={t("mouse.scrollAcceleration")}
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
            title={t("mouse.shiftHorizontalTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().shiftHorizontalScroll}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.shiftHorizontalA11y")}
                onChange={(v) => updateMouseConfig({ shiftHorizontalScroll: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="crosshair"
            title={t("mouse.optionPreciseTitle")}
            badge="35%"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().optionPreciseScroll}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.optionPreciseA11y")}
                onChange={(v) => updateMouseConfig({ optionPreciseScroll: v })}
              />
            }
          />
        </View>
      </GlassCard>

      {/* Pointer & micro-switch with curve + debounce illustration */}
      <GlassCard icon="gauge" title={t("mouse.pointerCardTitle")} subtitle={t("mouse.pointerCardSubtitle")}>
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
            title={t("mouse.disableAccelTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().disablePointerAcceleration}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.disableAccelA11y")}
                onChange={(v) => updateMouseConfig({ disablePointerAcceleration: v })}
              />
            }
          />

          <If when={!m().disablePointerAcceleration}>
            <GlassSlider
              label={t("mouse.pointerSpeed")}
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
            title={t("mouse.debounceTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={m().debounceEnabled}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.debounceTitle")}
                onChange={(v) => {
                  animateSectionLayout();
                  updateMouseConfig({ debounceEnabled: v });
                }}
              />
            }
          />

          <If when={m().debounceEnabled}>
            <GlassSlider
              label={t("mouse.debounceWindow")}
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

      <MouseGesturesSection moduleDisabled={moduleDisabled()} />

      {/* Button mapping with side-button diagram */}
      <GlassCard icon="mouse" title={t("mouse.buttonsCardTitle")} subtitle={t("mouse.buttonsCardSubtitle")}>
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
            title={t("mouse.button4Title")}
            disabled={moduleDisabled()}
            right={
              <GlassSelect
                value={m().button4Action}
                options={getMouseButtonActionOptions()}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.button4A11y")}
                onChange={(action) => updateMouseConfig({ button4Action: action })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="arrowForward"
            title={t("mouse.button5Title")}
            disabled={moduleDisabled()}
            right={
              <GlassSelect
                value={m().button5Action}
                options={getMouseButtonActionOptions()}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.button5A11y")}
                onChange={(action) => updateMouseConfig({ button5Action: action })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="mouseMiddle"
            title={t("mouse.middleButtonTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSelect
                value={m().middleButtonAction}
                options={getMouseButtonActionOptions()}
                disabled={moduleDisabled()}
                accessibilityLabel={t("mouse.middleButtonA11y")}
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
