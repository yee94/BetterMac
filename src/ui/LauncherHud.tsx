import { Image, Text, View } from "nsh";
import {
  config,
  getTargetIconUri,
  hudPreviewGroupPath,
  hudPreviewOpen,
  hudState,
  type LauncherBinding,
  type LeaderKeyKind,
} from "../state/store";
import { liquidGlassSurface, usePalette } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";

function formatLeaderBadge(kind: LeaderKeyKind): string {
  switch (kind) {
    case "space":
      return "SPACE";
    case "capsLock":
      return "CAPS";
    case "rightOption":
      return "⌥";
    case "rightCommand":
      return "⌘";
  }
}

interface ResolvedGroupContext {
  items: LauncherBinding[];
  chain: LauncherBinding[];
}

function resolveGroupContext(
  rootBindings: LauncherBinding[],
  groupPath: readonly string[],
): ResolvedGroupContext {
  let current = rootBindings;
  const chain: LauncherBinding[] = [];

  for (const seg of groupPath) {
    const match = current.find(
      (b) =>
        b.enabled &&
        b.actionType === "group" &&
        (b.id === seg || b.key.toUpperCase() === seg.toUpperCase()),
    );
    if (!match) break;
    chain.push(match);
    current = match.children ?? [];
  }

  return {
    items: current.filter((b) => b.enabled),
    chain,
  };
}

function formatBindingSubtitle(binding: LauncherBinding): string {
  if (binding.actionType === "group") {
    const enabledChildren = (binding.children ?? []).filter((c) => c.enabled);
    if (enabledChildren.length === 0) {
      return "空分组 · 可在设置中添加子快捷键";
    }
    const preview = enabledChildren
      .slice(0, 4)
      .map((c) => `${c.key} ${c.label}`)
      .join(" · ");
    return enabledChildren.length > 4
      ? `${preview} · 等 ${enabledChildren.length} 项`
      : preview;
  }
  if (binding.actionType === "folder") {
    return binding.target || "目录";
  }
  if (binding.actionType === "url") {
    return binding.target.replace(/^https?:\/\//i, "").replace(/\/$/, "") || "网页链接";
  }
  if (binding.actionType === "command") {
    return binding.target || "终端命令";
  }
  if (binding.target.startsWith("/") || binding.target.startsWith("~")) {
    return binding.target;
  }
  return "应用程序";
}

function HudTargetIcon(props: { binding: LauncherBinding }) {
  const pal = () => usePalette();
  const iconUri = () =>
    props.binding.actionType === "group" ? null : getTargetIconUri(props.binding);

  const badgeTone = (): {
    icon: IconName;
    bg: string;
    border: string;
    fg: string;
  } => {
    const p = pal();
    switch (props.binding.actionType) {
      case "group":
        return {
          icon: "layers",
          bg: p.accentSoft,
          border: p.accentBorder,
          fg: p.accent,
        };
      case "folder":
        return {
          icon: "folder",
          bg: p.isDark ? "rgba(255, 255, 255, 0.09)" : "rgba(24, 24, 27, 0.07)",
          border: p.isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(24, 24, 27, 0.15)",
          fg: p.isDark ? "#E4E4E7" : "#27272A",
        };
      case "url":
        return {
          icon: "globe",
          bg: p.isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(24, 24, 27, 0.06)",
          border: p.isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(24, 24, 27, 0.14)",
          fg: p.isDark ? "#D4D4D8" : "#3F3F46",
        };
      case "command":
        return {
          icon: "terminal",
          bg: p.isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(24, 24, 27, 0.06)",
          border: p.isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(24, 24, 27, 0.14)",
          fg: p.isDark ? "#D4D4D8" : "#3F3F46",
        };
      default:
        return {
          icon: "sparkles",
          bg: p.controlBg,
          border: p.controlBorder,
          fg: p.textSecondary,
        };
    }
  };

  return (
    <If
      when={Boolean(iconUri())}
      else={
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 9.5,
            borderCurve: "continuous",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: badgeTone().bg,
            backgroundImage: pal().isDark
              ? "linear-gradient(180deg, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0.01) 100%)"
              : "linear-gradient(180deg, rgba(255, 255, 255, 0.65) 0%, rgba(255, 255, 255, 0.12) 100%)",
            borderWidth: 0.5,
            borderColor: badgeTone().border,
            borderTopColor: pal().isDark
              ? "rgba(255, 255, 255, 0.24)"
              : "rgba(255, 255, 255, 0.90)",
          }}
        >
          <Icon name={badgeTone().icon} size={18} color={badgeTone().fg} />
        </View>
      }
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 9.5,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <Image
          src={iconUri()!}
          style={{
            width: 34,
            height: 34,
            objectFit: "contain",
          }}
        />
      </View>
    </If>
  );
}

/**
 * Floating native macOS Liquid Glass vertical command palette shown above all
 * windows while holding the Quick Launcher leader key (or in HUD preview mode).
 */
export function LauncherHud() {
  const pal = () => usePalette();
  const lcfg = () => config().launcher;
  const isPreviewMode = () => hudPreviewOpen() && !hudState().visible;

  const activeGroupPath = () =>
    isPreviewMode() ? hudPreviewGroupPath() : (hudState().activeGroupPath ?? []);

  const groupContext = () => resolveGroupContext(lcfg().bindings, activeGroupPath());
  const activeBindings = () => groupContext().items;
  const groupChain = () => groupContext().chain;
  const inSubgroup = () => groupChain().length > 0;

  const groupCount = () =>
    activeBindings().filter((b) => b.actionType === "group").length;

  const footerLeftLabel = () => {
    const count = activeBindings().length;
    const groups = groupCount();
    if (groups > 0) {
      return `${count} 项可用 · 含 ${groups} 个分组`;
    }
    return `${count} 项可用`;
  };

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
        pointerEvents: "none",
      }}
    >
      <View
        style={[
          liquidGlassSurface(24, { variant: "regular" }),
          {
            width: 384,
            maxWidth: "100%",
            overflow: "hidden",
            borderTopColor: pal().isDark
              ? "rgba(255, 255, 255, 0.30)"
              : "rgba(255, 255, 255, 0.96)",
            boxShadow: pal().isDark
              ? "0 26px 60px rgba(0, 0, 0, 0.46), 0 1px 0 rgba(255, 255, 255, 0.16) inset"
              : "0 22px 52px rgba(15, 23, 42, 0.18), 0 1px 0 rgba(255, 255, 255, 0.96) inset",
          },
        ]}
      >
        {/* Top navigation & breadcrumb header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            paddingHorizontal: 16,
            paddingTop: 14,
            paddingBottom: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
            {/* Sculpted leader key capsule */}
            <View
              style={{
                paddingHorizontal: 8.5,
                height: 22,
                borderRadius: 7,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pal().accentSoft,
                backgroundImage: pal().isDark
                  ? "linear-gradient(180deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 100%)"
                  : "linear-gradient(180deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.15) 100%)",
                borderWidth: 0.5,
                borderColor: pal().accentBorder,
                borderTopColor: pal().isDark
                  ? "rgba(255, 255, 255, 0.28)"
                  : "rgba(255, 255, 255, 0.88)",
              }}
            >
              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: "700",
                  letterSpacing: 0.6,
                  color: pal().accent,
                }}
              >
                {formatLeaderBadge(lcfg().leaderKey)}
              </Text>
            </View>

            {/* Root title or nested group breadcrumb */}
            <If
              when={inSubgroup()}
              else={
                <Text
                  style={{
                    fontSize: 13.5,
                    fontWeight: "600",
                    letterSpacing: -0.2,
                    color: pal().textPrimary,
                  }}
                >
                  快捷直达
                </Text>
              }
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1 }}>
                <Each of={groupChain()} key={(g) => g.id}>
                  {(grp) => (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Icon name="chevronRight" size={11} color={pal().textMuted} />
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "600",
                          letterSpacing: -0.2,
                          color: pal().textPrimary,
                          numberOfLines: 1,
                        }}
                      >
                        {`${grp().key} · ${grp().label}`}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </View>

          {/* Right compact hint or preview pill */}
          <If
            when={isPreviewMode()}
            else={
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "500",
                  color: pal().textMuted,
                }}
              >
                {inSubgroup() ? "⌫ 返回 · Esc 取消" : "松手隐藏 · Esc 取消"}
              </Text>
            }
          >
            <View
              style={{
                paddingHorizontal: 8.5,
                paddingVertical: 2.5,
                borderRadius: 999,
                backgroundColor: pal().accentSoft,
                borderWidth: 0.5,
                borderColor: pal().accentBorder,
              }}
            >
              <Text style={{ fontSize: 10.5, fontWeight: "600", color: pal().accent }}>
                预览
              </Text>
            </View>
          </If>
        </View>

        <View style={{ height: 0.5, backgroundColor: pal().cardInnerDivider }} />

        {/* Vertical command list body */}
        <If
          when={activeBindings().length > 0}
          else={
            <View
              style={{
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 24,
                paddingVertical: 28,
                gap: 8,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 11,
                  borderCurve: "continuous",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pal().controlBg,
                  borderWidth: 0.5,
                  borderColor: pal().controlBorder,
                }}
              >
                <Icon
                  name={inSubgroup() ? "layers" : "sparkles"}
                  size={17}
                  color={pal().textMuted}
                />
              </View>
              <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
                {inSubgroup() ? "该分组暂无可用子项" : "尚未配置快捷映射"}
              </Text>
              <Text
                style={{
                  fontSize: 11.5,
                  color: pal().textSecondary,
                  textAlign: "center",
                }}
              >
                请在「快捷启动」页面添加应用、目录或分组。
              </Text>
            </View>
          }
        >
          <View style={{ paddingHorizontal: 10, paddingVertical: 8, gap: 3 }}>
            <Each of={activeBindings()} key={(b) => b.id}>
              {(b) => {
                const isGroup = () => b().actionType === "group";
                const isRecent = () =>
                  !isPreviewMode() &&
                  hudState().triggerSeq > 0 &&
                  hudState().lastTriggeredKey?.toUpperCase() === b().key.toUpperCase() &&
                  (!hudState().lastTriggeredLabel ||
                    hudState().lastTriggeredLabel === b().label);

                return (
                  <View
                    style={{
                      minHeight: 50,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 13.5,
                      borderCurve: "continuous",
                      backgroundColor: isRecent()
                        ? pal().accentSoft
                        : pal().isDark
                          ? "rgba(255, 255, 255, 0.032)"
                          : "rgba(255, 255, 255, 0.44)",
                      borderWidth: 0.5,
                      borderColor: isRecent()
                        ? pal().accentBorder
                        : pal().isDark
                          ? "rgba(255, 255, 255, 0.06)"
                          : "rgba(15, 23, 42, 0.045)",
                      borderTopColor: isRecent()
                        ? pal().isDark
                          ? "rgba(255, 255, 255, 0.24)"
                          : "rgba(255, 255, 255, 0.88)"
                        : pal().isDark
                          ? "rgba(255, 255, 255, 0.09)"
                          : "rgba(255, 255, 255, 0.72)",
                    }}
                  >
                    {/* Left real macOS icon or refined vector badge */}
                    <HudTargetIcon binding={b()} />

                    {/* Center title + secondary metadata / group child preview */}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "600",
                          letterSpacing: -0.22,
                          color: pal().textPrimary,
                          numberOfLines: 1,
                        }}
                      >
                        {b().label}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11.5,
                          color: isGroup() ? pal().textSecondary : pal().textMuted,
                          numberOfLines: 1,
                        }}
                      >
                        {formatBindingSubtitle(b())}
                      </Text>
                    </View>

                    {/* Right tactile glass keycap + drill-down chevron */}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View
                        style={{
                          minWidth: 26,
                          height: 26,
                          paddingHorizontal: 7,
                          borderRadius: 7.5,
                          borderCurve: "continuous",
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: isRecent()
                            ? pal().accent
                            : isGroup()
                              ? pal().accentSoft
                              : pal().isDark
                                ? "rgba(255, 255, 255, 0.09)"
                                : "rgba(255, 255, 255, 0.86)",
                          backgroundImage: isRecent()
                            ? pal().pillPrimarySheen
                            : pal().isDark
                              ? "linear-gradient(180deg, rgba(255, 255, 255, 0.13) 0%, rgba(255, 255, 255, 0.02) 100%)"
                              : "linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(241, 245, 249, 0.72) 100%)",
                          borderWidth: 0.5,
                          borderColor: isRecent() || isGroup()
                            ? pal().accentBorder
                            : pal().controlBorder,
                          borderTopColor: pal().isDark
                            ? "rgba(255, 255, 255, 0.26)"
                            : "rgba(255, 255, 255, 0.96)",
                          boxShadow: pal().isDark
                            ? "0 1.5px 4px rgba(0, 0, 0, 0.32)"
                            : "0 1.5px 3px rgba(15, 23, 42, 0.09)",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "700",
                            letterSpacing: 0.2,
                            color: isRecent()
                              ? pal().textOnAccent
                              : isGroup()
                                ? pal().accent
                                : pal().textPrimary,
                          }}
                        >
                          {b().key}
                        </Text>
                      </View>

                      <If when={groupCount() > 0}>
                        <View
                          style={{
                            width: 14,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <If when={isGroup()}>
                            <Icon name="chevronRight" size={13} color={pal().textMuted} />
                          </If>
                        </View>
                      </If>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>

        {/* Minimal bottom status strip */}
        <View style={{ height: 0.5, backgroundColor: pal().cardInnerDivider }} />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingVertical: 9.5,
          }}
        >
          <If
            when={inSubgroup()}
            else={
              <Text style={{ fontSize: 11, fontWeight: "500", color: pal().textMuted }}>
                {footerLeftLabel()}
              </Text>
            }
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Icon name="arrowLeft" size={11} color={pal().textMuted} />
              <Text style={{ fontSize: 11, fontWeight: "500", color: pal().textMuted }}>
                按 ⌫ 返回上一层
              </Text>
            </View>
          </If>
          <Text style={{ fontSize: 11, fontWeight: "500", color: pal().textMuted }}>
            {inSubgroup() ? "支持松手后间隔按子键" : "按住先导键或分组间隔直达"}
          </Text>
        </View>
      </View>
    </View>
  );
}
