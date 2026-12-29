import { effect, Image, type Point, Text, View } from "nsh";
import { currentWindow, displays, isAvailable, type Display } from "nsh/desktop";
import { displayBindingLabel, t } from "../i18n";
import {
  config,
  getTargetIconUri,
  hudPreviewGroupPath,
  hudPreviewOpen,
  hudState,
  type LauncherBinding,
  type LeaderKeyKind,
} from "../state/store";
import { launcherHudPalette as colors } from "../theme/tokens";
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
      return t("launcher.hud.emptyGroup");
    }
    const preview = enabledChildren
      .slice(0, 4)
      .map((c) => `${c.key} ${displayBindingLabel(c)}`)
      .join(" · ");
    return enabledChildren.length > 4
      ? t("launcher.previewMore", { preview, count: enabledChildren.length })
      : preview;
  }
  if (binding.actionType === "folder") {
    return binding.target || "";
  }
  if (binding.actionType === "url") {
    return binding.target.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  }
  if (binding.actionType === "command") {
    return binding.target || "";
  }
  if (binding.target.startsWith("/") || binding.target.startsWith("~")) {
    return binding.target;
  }
  return "";
}

function formatActionTypeTag(binding: LauncherBinding): string {
  switch (binding.actionType) {
    case "group":
      return t("launcher.typeGroup");
    case "folder":
      return t("launcher.typeFolder");
    case "url":
      return t("launcher.typeUrl");
    case "command":
      return t("launcher.typeCommand");
    default:
      return t("launcher.typeApp");
  }
}

const fallbackIcons: Record<LauncherBinding["actionType"], IconName> = {
  group: "layers",
  folder: "folder",
  url: "globe",
  command: "terminal",
  app: "sparkles",
};

function HudTargetIcon(props: { binding: LauncherBinding }) {
  const iconUri = () =>
    props.binding.actionType === "group" ? null : getTargetIconUri(props.binding);
  return (
    <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <If
        when={Boolean(iconUri())}
        else={
          <View
            style={{
              width: 21,
              height: 21,
              borderRadius: 5.5,
              borderCurve: "continuous",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.iconWellBg,
              borderWidth: 0.5,
              borderColor: colors.iconWellBorder,
            }}
          >
            <Icon name={fallbackIcons[props.binding.actionType]} size={12.5} color={colors.textKey} />
          </View>
        }
      >
        <Image src={iconUri()!} style={{ width: 21, height: 21, objectFit: "contain" }} />
      </If>
    </View>
  );
}

function MiniKeycap(props: { label: string }) {
  return (
    <View
      style={{
        minWidth: 20,
        height: 19,
        paddingHorizontal: 5.5,
        borderRadius: 5,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.keyBg,
        borderWidth: 0.5,
        borderColor: colors.keyBorder,
        borderTopColor: colors.keyTopRim,
      }}
    >
      <Text style={{ fontSize: 10, fontWeight: "600", color: colors.textKey }}>
        {props.label}
      </Text>
    </View>
  );
}

const HEADER_HEIGHT = 50;
const FOOTER_HEIGHT = 38;
const BODY_PADDING_Y = 8;
const CHROME_HEIGHT = HEADER_HEIGHT + FOOTER_HEIGHT + BODY_PADDING_Y * 2 + 1;
const ROW_HEIGHT = 36;
const MIN_ROWS = 7;
const MAX_ROWS = 9;
const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
const MAX_PANEL_HEIGHT = CHROME_HEIGHT + MAX_ROWS * ROW_HEIGHT;
const MAX_PANEL_WIDTH = Math.round(MAX_PANEL_HEIGHT * GOLDEN_RATIO);

// Generous transparent margins so the diffused ambient shadow never clips against NSWindow bounds.
const SHADOW_INSET_X = 84;
const SHADOW_INSET_TOP = 48;
const SHADOW_INSET_BOTTOM = 104;

export const launcherHudWindowSize = {
  width: MAX_PANEL_WIDTH + SHADOW_INSET_X * 2,
  height: MAX_PANEL_HEIGHT + SHADOW_INSET_TOP + SHADOW_INSET_BOTTOM,
};

/**
 * Compute an upper-center Spotlight/Raycast-style origin for the HUD overlay window,
 * anchoring the card's top edge at ~16% down the display's usable height.
 */
export function computeLauncherHudPosition(preferredDisplay?: Display | null): Point | "center" {
  const list = isAvailable ? displays() : [];
  const target = preferredDisplay ?? list.find((d) => d.primary) ?? list[0];
  if (!target) return "center";

  const vb = target.visibleBounds;
  const x = Math.round(vb.origin.x + (vb.size.width - launcherHudWindowSize.width) / 2);
  const topOffset = Math.round(Math.min(Math.max(vb.size.height * 0.145, 64), 164));
  const cardTopY = Math.min(
    vb.origin.y + topOffset,
    Math.max(vb.origin.y + 16, vb.origin.y + vb.size.height - MAX_PANEL_HEIGHT - 24),
  );
  const y = Math.round(cardTopY - SHADOW_INSET_TOP);
  return { x, y };
}

export function LauncherHud() {
  const lcfg = () => config().launcher;
  const isPreviewMode = () => hudPreviewOpen() && !hudState().visible;

  // Keep the overlay window anchored at the upper-center of the active/primary display.
  if (isAvailable) {
    const win = currentWindow();
    effect(() => {
      const origin = computeLauncherHudPosition();
      if (origin !== "center") {
        win.setBounds({ origin, size: launcherHudWindowSize });
      }
    });
  }

  const activeGroupPath = () =>
    isPreviewMode() ? hudPreviewGroupPath() : (hudState().activeGroupPath ?? []);

  const groupContext = () => resolveGroupContext(lcfg().bindings, activeGroupPath());
  const activeBindings = () => groupContext().items;
  const groupChain = () => groupContext().chain;
  const inSubgroup = () => groupChain().length > 0;

  const columns = () => Math.max(1, Math.ceil(activeBindings().length / MAX_ROWS));
  const rows = () =>
    Math.max(
      columns() > 1 ? 8 : MIN_ROWS,
      Math.ceil(activeBindings().length / columns()),
    );
  const panelHeight = () => CHROME_HEIGHT + rows() * ROW_HEIGHT;
  const panelWidth = () => Math.round(panelHeight() * GOLDEN_RATIO);
  const groupCount = () => activeBindings().filter((b) => b.actionType === "group").length;

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: SHADOW_INSET_TOP,
        pointerEvents: "none",
      }}
    >
      {/* Outer shadow shell: unclipped so the wide ambient shadow + dark contact ring render seamlessly */}
      <View
        style={{
          width: panelWidth(),
          height: panelHeight(),
          borderRadius: 22,
          borderCurve: "continuous",
          boxShadow: colors.shadow,
        }}
      >
        {/* Inner dark frosted glass container: uses NSVisualEffectView behindWindow blur without forcing an opaque window plate */}
        <View
          macos={{
            backdrop: {
              material: "hudWindow",
              blending: "behindWindow",
              state: "active",
            },
          }}
          style={{
            flex: 1,
            borderRadius: 22,
            borderCurve: "continuous",
            overflow: "hidden",
            backgroundColor: colors.surface,
            backgroundImage: colors.surfaceSheen,
            backdropFilter: "blur(36px)",
            borderWidth: 0.5,
            borderColor: colors.rim,
            borderTopColor: colors.rimTop,
            borderBottomColor: colors.rimBottom,
          }}
        >
          {/* Header bar */}
          <View
            style={{
              height: HEADER_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 18,
              gap: 10,
            }}
          >
            <View
              style={{
                height: 22,
                paddingHorizontal: 7.5,
                borderRadius: 6,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.keyBg,
                borderWidth: 0.5,
                borderColor: colors.keyBorder,
                borderTopColor: colors.keyTopRim,
              }}
            >
              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: "600",
                  letterSpacing: 0.55,
                  color: colors.textKey,
                }}
              >
                {formatLeaderBadge(lcfg().leaderKey)}
              </Text>
            </View>

            <If
              when={inSubgroup()}
              else={
                <Text
                  style={{
                    flex: 1,
                    fontSize: 14.5,
                    fontWeight: "500",
                    letterSpacing: -0.2,
                    color: colors.textPrimary,
                    numberOfLines: 1,
                  }}
                >
                  {t("launcher.hud.title")}
                </Text>
              }
            >
              <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "500", color: colors.textSecondary }}>
                  {t("launcher.hud.title")}
                </Text>
                <Each of={groupChain()} key={(g) => g.id}>
                  {(grp) => (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Icon name="chevronRight" size={11} color={colors.textMuted} />
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "500",
                          letterSpacing: -0.15,
                          color: colors.textPrimary,
                          numberOfLines: 1,
                        }}
                      >
                        {displayBindingLabel(grp())}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
            </If>

            <If
              when={isPreviewMode()}
              else={
                <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                  {inSubgroup() ? t("launcher.hud.hintSubgroup") : t("launcher.hud.hintRoot")}
                </Text>
              }
            >
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 999,
                  backgroundColor: colors.iconWellBg,
                  borderWidth: 0.5,
                  borderColor: colors.iconWellBorder,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: "500", color: colors.textSecondary }}>
                  {t("launcher.hud.previewBadge")}
                </Text>
              </View>
            </If>
          </View>

          <View style={{ height: 0.5, backgroundColor: colors.divider }} />

          {/* Command list body */}
          <If
            when={activeBindings().length > 0}
            else={
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 24,
                  gap: 8,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    borderCurve: "continuous",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors.iconWellBg,
                    borderWidth: 0.5,
                    borderColor: colors.iconWellBorder,
                  }}
                >
                  <Icon
                    name={inSubgroup() ? "layers" : "sparkles"}
                    size={16}
                    color={colors.textSecondary}
                  />
                </View>
                <Text style={{ fontSize: 13, fontWeight: "500", color: colors.textPrimary }}>
                  {inSubgroup() ? t("launcher.hud.emptySubgroupTitle") : t("launcher.hud.emptyRootTitle")}
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textSecondary, textAlign: "center" }}>
                  {t("launcher.hud.emptyHint")}
                </Text>
              </View>
            }
          >
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                flexWrap: "wrap",
                paddingHorizontal: 10,
                paddingVertical: BODY_PADDING_Y,
                alignContent: "flex-start",
              }}
            >
              <Each of={activeBindings()} key={(b) => b.id}>
                {(b) => {
                  const isGroup = () => b().actionType === "group";
                  const label = () => displayBindingLabel(b());
                  const subtitle = () => formatBindingSubtitle(b());
                  const isRecent = () =>
                    !isPreviewMode() &&
                    hudState().triggerSeq > 0 &&
                    hudState().lastTriggeredKey?.toUpperCase() === b().key.toUpperCase() &&
                    (!hudState().lastTriggeredLabel ||
                      hudState().lastTriggeredLabel === b().label ||
                      hudState().lastTriggeredLabel === label());

                  return (
                    <View
                      style={{
                        width: Math.floor((panelWidth() - 21) / columns()),
                        height: ROW_HEIGHT,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        paddingHorizontal: 10,
                        borderRadius: 9,
                        borderCurve: "continuous",
                        backgroundColor: isRecent() ? colors.rowHighlight : "transparent",
                        borderWidth: isRecent() ? 0.5 : 0,
                        borderColor: isRecent() ? colors.rowHighlightBorder : "transparent",
                      }}
                    >
                      <HudTargetIcon binding={b()} />

                      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text
                          style={{
                            flexShrink: 1,
                            maxWidth: columns() === 1 && subtitle() ? "48%" : "100%",
                            fontSize: 13.5,
                            fontWeight: "500",
                            letterSpacing: -0.15,
                            color: colors.textPrimary,
                            numberOfLines: 1,
                          }}
                        >
                          {label()}
                        </Text>
                        <If when={columns() === 1 && Boolean(subtitle())}>
                          <Text
                            style={{
                              flex: 1,
                              fontSize: 12,
                              color: colors.textSecondary,
                              numberOfLines: 1,
                            }}
                          >
                            {subtitle()}
                          </Text>
                        </If>
                      </View>

                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <If when={columns() === 1}>
                          <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                            {formatActionTypeTag(b())}
                          </Text>
                        </If>

                        <View style={{ width: 10, alignItems: "center", justifyContent: "center" }}>
                          <If when={isGroup()}>
                            <Icon name="chevronRight" size={11} color={colors.textMuted} />
                          </If>
                        </View>

                        <View
                          style={{
                            minWidth: 23,
                            height: 22,
                            paddingHorizontal: 6,
                            borderRadius: 5.5,
                            borderCurve: "continuous",
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: isRecent() ? colors.keyActiveBg : colors.keyBg,
                            borderWidth: 0.5,
                            borderColor: isRecent() ? colors.keyActiveBg : colors.keyBorder,
                            borderTopColor: isRecent() ? colors.keyActiveBg : colors.keyTopRim,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: "600",
                              color: isRecent() ? colors.keyActiveFg : colors.textKey,
                            }}
                          >
                            {b().key}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
          </If>

          {/* Grounded bottom action bar */}
          <View style={{ height: 0.5, backgroundColor: colors.divider }} />
          <View
            style={{
              height: FOOTER_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 18,
              backgroundColor: colors.footerBg,
            }}
          >
            <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
              {groupCount()
                ? t("launcher.hud.footerCountWithGroups", {
                    count: activeBindings().length,
                    groups: groupCount(),
                  })
                : t("launcher.hud.footerCount", { count: activeBindings().length })}
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <If
                when={inSubgroup()}
                else={
                  <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
                    {t("launcher.hud.footerPressKey")}
                  </Text>
                }
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
                    {t("launcher.hud.footerBack")}
                  </Text>
                  <MiniKeycap label="⌫" />
                </View>
              </If>
              <View style={{ width: 0.5, height: 11, backgroundColor: colors.divider }} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
                  {t("launcher.hud.footerCancel")}
                </Text>
                <MiniKeycap label="Esc" />
              </View>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
