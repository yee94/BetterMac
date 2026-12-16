import { signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { refreshRunningApps, runningApps, toggleExcludedApp } from "../state/store";
import { animateSectionLayout, springMotion, usePalette } from "../theme/tokens";
import { GlassButton } from "./GlassButton";
import { Icon } from "./Icon";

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
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: pal().textPrimary }}>
            排除应用
          </Text>
          <Text style={{ fontSize: 12, color: pal().textSecondary }}>
            名单内的应用将完全直通系统原始输入，不触发此模块拦截。
          </Text>
        </View>
        <GlassButton
          label={pickerOpen() ? "收起应用列表" : "从运行中应用添加"}
          compact
          disabled={props.disabled}
          onPress={togglePicker}
        />
      </View>

      <If
        when={props.excludedApps.length > 0}
        else={
          <Text style={{ fontSize: 12, color: pal().textMuted }}>
            当前没有排除的应用，对所有桌面窗口生效。
          </Text>
        }
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Each of={props.excludedApps}>
            {(bundleId) => (
              <Button
                disabled={props.disabled}
                onPress={() => toggleExcludedApp(props.scope, bundleId())}
                accessibilityLabel={`移除 ${bundleId()}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor: pal().controlBg,
                  borderWidth: 0.5,
                  borderColor: pal().controlBorder,
                  ...springMotion(),
                }}
                activeStyle={{ opacity: 0.75, transform: [{ scale: 0.95 }] }}
              >
                <Text style={{ fontSize: 12, fontWeight: "500", color: pal().textPrimary }}>
                  {bundleId()}
                </Text>
                <Icon name="close" size={12} color={pal().textMuted} />
              </Button>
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
              正在运行的桌面应用（点击切换排除状态）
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
                    <Button
                      onPress={() => toggleExcludedApp(props.scope, app().bundleId)}
                      accessibilityLabel={app().name}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 5.5,
                        borderRadius: 9,
                        borderCurve: "continuous",
                        backgroundColor: excluded() ? pal().accentSoft : pal().controlBg,
                        borderWidth: 0.5,
                        borderColor: excluded() ? pal().accentBorder : pal().controlBorder,
                        ...springMotion(),
                      }}
                      activeStyle={{ opacity: 0.8, transform: [{ scale: 0.96 }] }}
                    >
                      <If when={excluded()}>
                        <Icon name="check" size={12} color={pal().accent} />
                      </If>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: excluded() ? "600" : "500",
                          color: excluded() ? pal().accent : pal().textPrimary,
                        }}
                      >
                        {app().name}
                      </Text>
                    </Button>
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
