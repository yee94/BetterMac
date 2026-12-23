import { Text, View } from "nsh";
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
      title="窗口切换与预览"
      subtitle="同一应用的多个窗口也会分开显示，按最近使用的顺序切换。"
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
          title="窗口切换"
          description="⌘ Tab 切换全部窗口 · ⌘ ` 仅切换当前应用的窗口"
          disabled={props.moduleDisabled}
          right={
            <GlassSwitch
              checked={w().switcherEnabled}
              disabled={props.moduleDisabled}
              accessibilityLabel="启用窗口切换"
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
          title="程序坞悬停预览"
          description="将指针停在应用图标上，点选要打开的窗口。"
          disabled={props.moduleDisabled}
          right={
            <GlassSwitch
              checked={w().dockPreviewEnabled}
              disabled={props.moduleDisabled}
              accessibilityLabel="启用程序坞悬停预览"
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
                默认显示图标和标题，授权后可查看窗口缩略图。
              </Text>
            </View>
            <GlassButton
              label="授权屏幕录制"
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
