import { Text, View } from "nsh";
import { t } from "../i18n";
import {
  config,
  requestScreenCapturePermission,
  status,
  updateWindowConfig,
} from "../state/store";
import { animateSectionLayout, usePalette } from "../theme/tokens";
import { FeatureIllustration } from "./FeatureIllustration";
import { GlassButton } from "./GlassButton";
import { GlassCard, GlassDivider } from "./GlassCard";
import { GlassSwitch } from "./GlassSwitch";
import { Icon } from "./Icon";
import { SettingRow } from "./SettingRow";

export function WindowPreviewSection(props: { moduleDisabled: boolean }) {
  const pal = () => usePalette();
  const w = () => config().window;
  const st = () => status();
  const anyEnabled = () => w().switcherEnabled || w().dockPreviewEnabled;
  const needsScreenCapture = () =>
    !props.moduleDisabled && anyEnabled() && !st().screenCaptureGranted;

  return (
    <GlassCard
      icon="bringToFront"
      title={t("window.preview.title")}
      subtitle={t("window.preview.subtitle")}
    >
      <View style={{ gap: 14 }}>
        <FeatureIllustration
          name="window-preview"
          height={112}
          state={{
            switcherEnabled: w().switcherEnabled,
            dockPreviewEnabled: w().dockPreviewEnabled,
            screenCaptureGranted: st().screenCaptureGranted,
            disabled: props.moduleDisabled,
          }}
        />

        <SettingRow
          icon="keyboard"
          title={t("window.preview.switcherTitle")}
          description={t("window.preview.switcherDesc")}
          disabled={props.moduleDisabled}
          right={
            <GlassSwitch
              checked={w().switcherEnabled}
              disabled={props.moduleDisabled}
              accessibilityLabel={t("window.preview.switcherEnableA11y")}
              onChange={(switcherEnabled) => {
                animateSectionLayout();
                updateWindowConfig({ switcherEnabled });
              }}
            />
          }
        />

        <GlassDivider />

        <SettingRow
          icon="dock"
          title={t("window.preview.dockTitle")}
          description={t("window.preview.dockDesc")}
          disabled={props.moduleDisabled}
          right={
            <GlassSwitch
              checked={w().dockPreviewEnabled}
              disabled={props.moduleDisabled}
              accessibilityLabel={t("window.preview.dockEnableA11y")}
              onChange={(dockPreviewEnabled) => {
                animateSectionLayout();
                updateWindowConfig({ dockPreviewEnabled });
              }}
            />
          }
        />

        <If when={needsScreenCapture()}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9, flex: 1 }}>
              <Icon name="window" size={14} color={pal().textSecondary} />
              <Text style={{ flex: 1, fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
                {t("window.preview.screenCaptureHint")}
              </Text>
            </View>
            <GlassButton
              label={t("window.preview.screenCaptureButton")}
              variant="glass"
              compact
              disabled={props.moduleDisabled}
              onPress={requestScreenCapturePermission}
            />
          </View>
        </If>
      </View>
    </GlassCard>
  );
}
