import { Text, View } from "nsh";
import { t } from "../i18n";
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

function getTriggerOptions() {
  return [
    { value: "drag" as WindowTriggerMode, label: t("window.triggerDrag") },
    { value: "hover" as WindowTriggerMode, label: t("window.triggerHover") },
  ];
}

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
        title={t("window.pageTitle")}
        subtitle={t("window.pageSubtitle")}
        toggle={{
          checked: w().enabled,
          disabled: !config().masterEnabled,
          label: t("window.enableModuleA11y"),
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
              ? t("overview.permTitleTapNotReady")
              : t("window.authTitleAccessibility")
          }
          subtitle={
            st().accessibilityTrusted
              ? t("window.authSubtitleTap")
              : t("window.authSubtitleAccessibility")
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

      {/* Trigger mode & move modifiers */}
      <GlassCard icon="move" title={t("window.triggerCardTitle")} subtitle={t("window.triggerCardSubtitle")}>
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
            options={getTriggerOptions()}
            disabled={moduleDisabled()}
            onChange={(mode) => {
              animateSectionLayout();
              updateWindowConfig({ triggerMode: mode });
            }}
          />

          <GlassDivider />

          <SettingRow
            icon="move"
            title={t("window.moveTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().moveEnabled}
                disabled={moduleDisabled()}
                accessibilityLabel={t("window.moveEnableA11y")}
                onChange={(v) => updateWindowConfig({ moveEnabled: v })}
              />
            }
          />

          <ModifierPicker
            label={t("window.moveModifiers")}
            value={w().moveModifiers}
            disabled={moduleDisabled() || !w().moveEnabled}
            onChange={(next) => updateWindowConfig({ moveModifiers: next })}
          />
        </View>
      </GlassCard>

      <GlassCard icon="maximize" title={t("window.resizeCardTitle")} subtitle={t("window.resizeCardSubtitle")}>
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
            title={t("window.resizeTitle")}
            description={
              w().triggerMode === "hover" &&
              w().moveEnabled &&
              !w().moveModifiers.shift &&
              modifiersEqual({ ...w().moveModifiers, shift: true }, w().resizeModifiers)
                ? t("window.resizeHoverShiftHint")
                : undefined
            }
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().resizeEnabled}
                disabled={moduleDisabled()}
                accessibilityLabel={t("window.resizeEnableA11y")}
                onChange={(v) => updateWindowConfig({ resizeEnabled: v })}
              />
            }
          />

          <ModifierPicker
            label={t("window.resizeModifiers")}
            hint={
              modifiersEqual(w().moveModifiers, w().resizeModifiers)
                ? t("window.resizeModifiersConflict")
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
        title={t("window.snapCardTitle")}
        subtitle={t("window.snapCardSubtitle")}
        headerRight={
          <GlassSwitch
            checked={w().snapEnabled}
            disabled={moduleDisabled()}
            accessibilityLabel={t("window.snapEnableA11y")}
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
      <GlassCard icon="sparkles" title={t("window.polishCardTitle")}>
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
            title={t("window.focusOnAction")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().focusOnAction}
                disabled={moduleDisabled()}
                accessibilityLabel={t("window.focusOnAction")}
                onChange={(v) => updateWindowConfig({ focusOnAction: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="fullscreen"
            title={t("window.ignoreFullscreen")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().ignoreFullscreen}
                disabled={moduleDisabled()}
                accessibilityLabel={t("window.ignoreFullscreen")}
                onChange={(v) => updateWindowConfig({ ignoreFullscreen: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="bolt"
            title={t("window.electronSmoothTitle")}
            description={t("window.electronSmoothDesc")}
            badge={t("common.recommended")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().disableEnhancedUi}
                disabled={moduleDisabled()}
                accessibilityLabel={t("window.electronSmoothA11y")}
                onChange={(v) => updateWindowConfig({ disableEnhancedUi: v })}
              />
            }
          />
          <GlassDivider />
          <SettingRow
            icon="rotateCcw"
            title={t("window.escToCancel")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={w().escToCancel}
                disabled={moduleDisabled()}
                accessibilityLabel={t("window.escToCancelA11y")}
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
