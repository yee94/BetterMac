import { signal, Text, View } from "nsh";
import { refreshRunningApps, runningApps, toggleExcludedApp } from "../state/store";
import { animateSectionLayout, usePalette } from "../theme/tokens";
import { GlassButton } from "./GlassButton";
import { SettingIconBadge } from "./SettingRow";

export interface AppExclusionPanelProps {
  scope: "window" | "mouse" | "launcher";
  excludedApps: string[];
  disabled?: boolean;
}

export function AppExclusionPanel(props: AppExclusionPanelProps) {
  const pal = () => usePalette();
  const pickerOpen = signal(false);

  const togglePicker = () => {
    animateSectionLayout();
    const next = !pickerOpen();
    pickerOpen.set(next);
    if (next) {
      refreshRunningApps();
    }
  };

  return (
    <View style={{ gap: 12, opacity: props.disabled ? 0.45 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1 }}>
          <SettingIconBadge icon="ban" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: pal().textPrimary }}>
              排除应用
            </Text>
            <Text style={{ fontSize: 12, color: pal().textSecondary }}>
              名单内应用直通原始输入，不触发此模块。
            </Text>
          </View>
        </View>
        <GlassButton
          label={pickerOpen() ? "收起" : "添加应用"}
          compact
          disabled={props.disabled}
          onPress={togglePicker}
        />
      </View>

      <If
        when={props.excludedApps.length > 0}
        else={
          <Text style={{ fontSize: 12, color: pal().textMuted }}>
            暂无排除应用
          </Text>
        }
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Each of={props.excludedApps}>
            {(bundleId) => (
              <GlassButton compact
                label={`${bundleId()}  ×`}
                disabled={props.disabled}
                onPress={() => toggleExcludedApp(props.scope, bundleId())}
                accessibilityLabel={`移除 ${bundleId()}`}
              />
            )}
          </Each>
        </View>
      </If>

      <If when={pickerOpen()}>
        <View
          style={{
            padding: 12,
            borderRadius: 14,
            borderCurve: "continuous",
            backgroundColor: pal().segmentWellBg,
            borderWidth: 0.5,
            borderColor: pal().cardInnerDivider,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: pal().textSecondary }}>
              运行中的应用
            </Text>
            <GlassButton label="刷新" compact variant="subtle" onPress={refreshRunningApps} />
          </View>
          <If
            when={runningApps().length > 0}
            else={
              <Text style={{ fontSize: 12, color: pal().textMuted }}>
                未检测到其他桌面应用。
              </Text>
            }
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Each of={runningApps()}>
                {(app) => {
                  const excluded = () => props.excludedApps.includes(app().bundleId);
                  return (
                    <GlassButton compact
                      label={`${excluded() ? "✓  " : ""}${app().name}`}
                      disabled={props.disabled}
                      variant={excluded() ? "primary" : "glass"}
                      onPress={() => toggleExcludedApp(props.scope, app().bundleId)}
                      accessibilityLabel={app().name}
                    />
                  );
                }}
              </Each>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
