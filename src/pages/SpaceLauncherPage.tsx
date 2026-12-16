import { Image, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import {
  ACTION_TYPE_LABELS,
  type AlreadyFrontAction,
  config,
  formatLeaderKey,
  getModuleRuntimeState,
  getTargetIconUri,
  hudPreviewGroupPath,
  hudPreviewOpen,
  installedApps,
  type LauncherActionType,
  type LauncherBinding,
  type LeaderKeyKind,
  openAccessibilitySettings,
  openInputMonitoringSettings,
  refreshInstalledApps,
  removeLauncherBinding,
  removeLauncherChildBinding,
  requestAccessibilityPermission,
  requestInputMonitoringPermission,
  status,
  testLauncherBinding,
  toggleLauncherBinding,
  toggleLauncherChildBinding,
  updateLauncherConfig,
  upsertLauncherBinding,
  upsertLauncherChildBinding,
} from "../state/store";
import {
  animateSectionLayout,
  liquidGlassSurface,
  springMotion,
  usePalette,
} from "../theme/tokens";
import { AppExclusionPanel } from "../ui/AppExclusionPanel";
import { FeatureIllustration } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
import { GlassSegment } from "../ui/GlassSegment";
import { GlassSlider } from "../ui/GlassSlider";
import { GlassSwitch } from "../ui/GlassSwitch";
import { Icon, type IconName } from "../ui/Icon";
import { PageHeader } from "../ui/PageHeader";
import { SettingRow } from "../ui/SettingRow";

const LEADER_KEY_OPTIONS = [
  { value: "space" as LeaderKeyKind, label: "Space 空格" },
  { value: "capsLock" as LeaderKeyKind, label: "Caps Lock" },
  { value: "rightOption" as LeaderKeyKind, label: "右 Option ⌥" },
  { value: "rightCommand" as LeaderKeyKind, label: "右 Command ⌘" },
];

const FRONT_ACTION_OPTIONS = [
  { value: "hide" as AlreadyFrontAction, label: "隐藏并切回上一个应用" },
  { value: "keepFocus" as AlreadyFrontAction, label: "保持当前前台" },
];

const ACTION_TYPE_OPTIONS = [
  { value: "app" as LauncherActionType, label: "应用" },
  { value: "folder" as LauncherActionType, label: "目录" },
  { value: "url" as LauncherActionType, label: "网页" },
  { value: "command" as LauncherActionType, label: "命令" },
  { value: "group" as LauncherActionType, label: "分组" },
];

const CHILD_ACTION_TYPE_OPTIONS = [
  { value: "app" as LauncherActionType, label: "应用" },
  { value: "folder" as LauncherActionType, label: "目录" },
  { value: "url" as LauncherActionType, label: "网页" },
  { value: "command" as LauncherActionType, label: "命令" },
];

const QUICK_FOLDER_PRESETS = [
  { label: "下载目录", target: "~/Downloads" },
  { label: "桌面", target: "~/Desktop" },
  { label: "应用程序", target: "/Applications" },
  { label: "文稿", target: "~/Documents" },
  { label: "个人目录", target: "~" },
] as const;

const KEY_CANDIDATES = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
  "1", "2", "3", "4", "5", "6", "7", "8", "9",
];

function formatGroupPreview(binding: LauncherBinding): string {
  const children = binding.children ?? [];
  if (children.length === 0) {
    return "暂无子快捷键，点击右侧展开添加二级映射";
  }
  const enabled = children.filter((c) => c.enabled);
  const source = enabled.length > 0 ? enabled : children;
  const preview = source
    .slice(0, 4)
    .map((c) => `${c.key} ${c.label}`)
    .join(" · ");
  return source.length > 4 ? `${preview} · 等 ${source.length} 项` : preview;
}

function BindingIconBadge(props: { binding: LauncherBinding; size?: number }) {
  const pal = () => usePalette();
  const size = () => props.size ?? 30;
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
          bg: p.isDark ? "rgba(56, 189, 248, 0.14)" : "rgba(14, 165, 233, 0.11)",
          border: p.isDark ? "rgba(56, 189, 248, 0.28)" : "rgba(14, 165, 233, 0.24)",
          fg: p.isDark ? "#38BDF8" : "#0284C7",
        };
      case "url":
        return {
          icon: "globe",
          bg: p.isDark ? "rgba(45, 212, 191, 0.14)" : "rgba(13, 148, 136, 0.10)",
          border: p.isDark ? "rgba(45, 212, 191, 0.28)" : "rgba(13, 148, 136, 0.22)",
          fg: p.isDark ? "#2DD4BF" : "#0D9488",
        };
      case "command":
        return {
          icon: "terminal",
          bg: p.isDark ? "rgba(167, 139, 250, 0.15)" : "rgba(124, 58, 237, 0.10)",
          border: p.isDark ? "rgba(167, 139, 250, 0.30)" : "rgba(124, 58, 237, 0.22)",
          fg: p.isDark ? "#C4B5FD" : "#7C3AED",
        };
      default:
        return {
          icon: "sparkles",
          bg: p.segmentWellBg,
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
            width: size(),
            height: size(),
            borderRadius: 8.5,
            borderCurve: "continuous",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: badgeTone().bg,
            borderWidth: 0.5,
            borderColor: badgeTone().border,
            borderTopColor: pal().isDark
              ? "rgba(255, 255, 255, 0.22)"
              : "rgba(255, 255, 255, 0.88)",
          }}
        >
          <Icon name={badgeTone().icon} size={Math.round(size() * 0.52)} color={badgeTone().fg} />
        </View>
      }
    >
      <View
        style={{
          width: size(),
          height: size(),
          borderRadius: 8.5,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <Image
          src={iconUri()!}
          style={{
            width: size(),
            height: size(),
            objectFit: "contain",
          }}
        />
      </View>
    </If>
  );
}

export function SpaceLauncherPage() {
  const pal = () => usePalette();
  const l = () => config().launcher;
  const st = () => status();
  const runtimeState = () => getModuleRuntimeState("launcher");
  const moduleDisabled = () => !config().masterEnabled || !l().enabled;

  // Draft state for adding or editing a root shortcut binding / group.
  const editorOpen = signal(false);
  const editingBindingId = signal<string | null>(null);
  const appPickerOpen = signal(false);
  const draftKey = signal("W");
  const draftType = signal<LauncherActionType>("app");
  const draftLabel = signal("");
  const draftTarget = signal("");

  // Multi-level group expansion and child binding add / edit state.
  const expandedGroupIds = signal<string[]>([]);
  const childEditorParentId = signal<string | null>(null);
  const editingChildId = signal<string | null>(null);
  const childAppPickerOpen = signal(false);
  const childDraftKey = signal("D");
  const childDraftType = signal<LauncherActionType>("folder");
  const childDraftLabel = signal("");
  const childDraftTarget = signal("");

  const enabledGroups = () =>
    l().bindings.filter((b) => b.actionType === "group" && b.enabled);

  const illustrationState = () => {
    const cfg = l();
    return {
      leaderKey: cfg.leaderKey,
      keepTapBehavior: cfg.keepTapBehavior,
      typingCooldownMs: cfg.typingCooldownMs,
      rolloverGraceMs: cfg.rolloverGraceMs,
      holdDelayMs: cfg.holdDelayMs,
      showHud: cfg.showHud,
      allowSpaceMousePan: cfg.allowSpaceMousePan,
      hasGroups: cfg.bindings.some((b) => b.actionType === "group" && b.enabled),
      ready: runtimeState() === "active",
    };
  };

  const isGroupExpanded = (id: string) => expandedGroupIds().includes(id);

  const toggleGroupExpanded = (id: string) => {
    animateSectionLayout();
    const currentlyExpanded = isGroupExpanded(id);
    expandedGroupIds.update((list) =>
      currentlyExpanded ? list.filter((x) => x !== id) : [...list, id],
    );
    if (currentlyExpanded && childEditorParentId() === id) {
      childEditorParentId.set(null);
      editingChildId.set(null);
      childAppPickerOpen.set(false);
    }
  };

  const openEditor = () => {
    animateSectionLayout();
    const used = new Set(l().bindings.map((b) => b.key.toUpperCase()));
    const free = KEY_CANDIDATES.find((k) => !used.has(k)) ?? "W";
    editingBindingId.set(null);
    draftKey.set(free);
    draftType.set("app");
    draftLabel.set("");
    draftTarget.set("");
    appPickerOpen.set(false);
    editorOpen.set(true);
    if (installedApps().length === 0) {
      refreshInstalledApps();
    }
  };

  const openEditBinding = (binding: LauncherBinding) => {
    animateSectionLayout();
    editingBindingId.set(binding.id);
    draftKey.set(binding.key.toUpperCase());
    draftType.set(binding.actionType);
    draftLabel.set(binding.label);
    draftTarget.set(binding.target);
    appPickerOpen.set(false);
    editorOpen.set(true);
    if (installedApps().length === 0) {
      refreshInstalledApps();
    }
  };

  const canSubmitRootDraft = () =>
    draftType() === "group" ? Boolean(draftLabel().trim()) : Boolean(draftTarget().trim());

  const submitDraft = () => {
    if (!canSubmitRootDraft()) return;
    animateSectionLayout();
    const isGroup = draftType() === "group";
    const existingId = editingBindingId();
    const existing = existingId ? l().bindings.find((b) => b.id === existingId) : undefined;
    const targetId = existingId ?? `bind-${Date.now()}`;
    upsertLauncherBinding({
      id: targetId,
      key: draftKey(),
      label: draftLabel().trim() || (isGroup ? `分组 ${draftKey()}` : draftTarget().trim()),
      actionType: draftType(),
      target: isGroup ? "" : draftTarget().trim(),
      enabled: existing?.enabled ?? true,
      ...(isGroup ? { children: existing?.children ?? [] } : {}),
    });
    if (isGroup && !existingId) {
      expandedGroupIds.update((list) => (list.includes(targetId) ? list : [...list, targetId]));
    } else if (!isGroup && existingId) {
      expandedGroupIds.update((list) => list.filter((x) => x !== existingId));
      if (childEditorParentId() === existingId) {
        childEditorParentId.set(null);
        editingChildId.set(null);
      }
      if (hudPreviewGroupPath().includes(existingId)) {
        hudPreviewGroupPath.set([]);
      }
    }
    editingBindingId.set(null);
    editorOpen.set(false);
    appPickerOpen.set(false);
  };

  const openChildEditor = (parent: LauncherBinding) => {
    animateSectionLayout();
    const used = new Set((parent.children ?? []).map((c) => c.key.toUpperCase()));
    const free = KEY_CANDIDATES.find((k) => !used.has(k)) ?? "D";
    editingChildId.set(null);
    childDraftKey.set(free);
    childDraftType.set("folder");
    childDraftLabel.set("");
    childDraftTarget.set("");
    childAppPickerOpen.set(false);
    childEditorParentId.set(parent.id);
    if (!isGroupExpanded(parent.id)) {
      expandedGroupIds.update((list) => [...list, parent.id]);
    }
    if (installedApps().length === 0) {
      refreshInstalledApps();
    }
  };

  const openEditChildBinding = (parent: LauncherBinding, child: LauncherBinding) => {
    animateSectionLayout();
    editingChildId.set(child.id);
    childDraftKey.set(child.key.toUpperCase());
    childDraftType.set(child.actionType === "group" ? "folder" : child.actionType);
    childDraftLabel.set(child.label);
    childDraftTarget.set(child.target);
    childAppPickerOpen.set(false);
    childEditorParentId.set(parent.id);
    if (!isGroupExpanded(parent.id)) {
      expandedGroupIds.update((list) => [...list, parent.id]);
    }
    if (installedApps().length === 0) {
      refreshInstalledApps();
    }
  };

  const submitChildDraft = (parentId: string) => {
    if (!childDraftTarget().trim()) return;
    animateSectionLayout();
    const parent = l().bindings.find((b) => b.id === parentId);
    const existingChildId = editingChildId();
    const existingChild = existingChildId
      ? (parent?.children ?? []).find((c) => c.id === existingChildId)
      : undefined;
    upsertLauncherChildBinding(parentId, {
      id: existingChildId ?? `child-${Date.now()}`,
      key: childDraftKey(),
      label: childDraftLabel().trim() || childDraftTarget().trim(),
      actionType: childDraftType(),
      target: childDraftTarget().trim(),
      enabled: existingChild?.enabled ?? true,
    });
    editingChildId.set(null);
    childEditorParentId.set(null);
    childAppPickerOpen.set(false);
  };

  const handleRemoveBinding = (id: string) => {
    animateSectionLayout();
    removeLauncherBinding(id);
    expandedGroupIds.update((list) => list.filter((x) => x !== id));
    if (editingBindingId() === id) {
      editingBindingId.set(null);
      editorOpen.set(false);
    }
    if (childEditorParentId() === id) {
      childEditorParentId.set(null);
      editingChildId.set(null);
    }
    if (hudPreviewGroupPath().includes(id)) {
      hudPreviewGroupPath.set([]);
    }
  };

  const toggleHudPreview = () => {
    const next = !hudPreviewOpen();
    hudPreviewOpen.set(next);
    if (!next) {
      hudPreviewGroupPath.set([]);
    }
  };

  return (
    <View style={{ gap: 18 }}>
      {/* Spacious macOS native header */}
      <PageHeader
        title="快捷启动"
        subtitle="按住空格 + 字母即可直达常用应用与目录，支持多级分组（如 F → D）与 Tap-Hold 防高速盲打误触引擎。"
        toggle={{
          checked: l().enabled,
          disabled: !config().masterEnabled,
          runtimeState: runtimeState(),
          label: "启用快捷启动模块",
          onChange: (v) => {
            animateSectionLayout();
            updateLauncherConfig({ enabled: v });
          },
        }}
      />

      {/* Permission truth compact guidance bar when enabled but not yet authorized */}
      <If when={runtimeState() === "needsAuth"}>
        <View
          style={[
            liquidGlassSurface(16, { variant: "clear" }),
            {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              paddingHorizontal: 16,
              paddingVertical: 13,
              backgroundColor: pal().warningSoft,
              borderColor: pal().warning,
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1 }}>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pal().isDark
                  ? "rgba(245, 158, 11, 0.18)"
                  : "rgba(217, 119, 6, 0.14)",
              }}
            >
              <Icon name="alert" size={16} color={pal().warning} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
                {!st().accessibilityTrusted
                  ? "需要辅助功能授权才可生效"
                  : !st().inputMonitoringGranted
                    ? "需要输入监控授权才可生效"
                    : "全局按键监听尚未就绪"}
              </Text>
              <Text style={{ fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
                {!st().accessibilityTrusted
                  ? "当前尚未获得系统辅助功能权限，快捷启动配置已保存但暂未接管全局按键。"
                  : !st().inputMonitoringGranted
                    ? "快捷启动需要「输入监控」权限以识别先导键与连续按键序列，授权后立即生效。"
                    : "辅助功能或输入监控监听尚未启动，请在系统设置中重新勾选 BetterMac 后生效。"}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GlassButton
              label="请求授权"
              variant="primary"
              compact
              onPress={() => {
                if (!st().accessibilityTrusted) {
                  requestAccessibilityPermission();
                } else {
                  requestInputMonitoringPermission();
                }
              }}
            />
            <GlassButton
              label="系统设置"
              variant="glass"
              compact
              onPress={() => {
                if (!st().accessibilityTrusted) {
                  openAccessibilitySettings();
                } else {
                  openInputMonitoringSettings();
                }
              }}
            />
          </View>
        </View>
      </If>

      {/* Leader key settings */}
      <GlassCard
        title="先导键与触发方式"
        subtitle={`当前：按住 ${formatLeaderKey(l().leaderKey)} 再按字母即可直达目标，支持多级分组连续触发。`}
      >
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="launcher-space-hold"
            height={128}
            state={illustrationState()}
          />

          <GlassSegment
            value={l().leaderKey}
            options={LEADER_KEY_OPTIONS}
            disabled={moduleDisabled()}
            onChange={(leaderKey) => {
              animateSectionLayout();
              updateLauncherConfig({ leaderKey });
            }}
          />

          <GlassDivider />

          <SettingRow
            title="保留短按原功能（打字不中断）"
            description="快速轻点先导键照常输出空格，只有按住配合字母才会激活快捷启动。"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={l().keepTapBehavior}
                disabled={moduleDisabled()}
                accessibilityLabel="保留短按原功能"
                onChange={(v) => updateLauncherConfig({ keepTapBehavior: v })}
              />
            }
          />

          <If when={l().leaderKey === "space"}>
            <View style={{ gap: 14 }}>
              <GlassDivider />
              <SettingRow
                title="Shift + Space 连续输入空格"
                description="长按空格默认等待快捷键而非连发空格；需要连续敲空格时按住 Shift + Space 即可直通。"
                disabled={moduleDisabled()}
                right={
                  <GlassSwitch
                    checked={l().repeatSpaceWithShift}
                    disabled={moduleDisabled()}
                    accessibilityLabel="Shift 加空格连续输入"
                    onChange={(v) => updateLauncherConfig({ repeatSpaceWithShift: v })}
                  />
                }
              />
              <GlassDivider />
              <SettingRow
                title="自动放行 Space + 鼠标拖动画布"
                description="在 Figma、Photoshop 等设计软件中按住空格并点击拖拽时，自动交还空格键以平移画布。"
                disabled={moduleDisabled()}
                right={
                  <GlassSwitch
                    checked={l().allowSpaceMousePan}
                    disabled={moduleDisabled()}
                    accessibilityLabel="自动放行空格拖动画布"
                    onChange={(v) => updateLauncherConfig({ allowSpaceMousePan: v })}
                  />
                }
              />
            </View>
          </If>
        </View>
      </GlassCard>

      {/* Anti-misfire Tap-Hold engine card with visual timeline illustration */}
      <GlassCard
        title="Tap-Hold 防高速打字误触引擎"
        subtitle="融合打字冷却保护（prior-idle）与松键顺序判定（tap-hold-release），彻底解决盲打吞空格与误触。"
      >
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="launcher-tap-hold-timeline"
            height={122}
            state={illustrationState()}
          />

          <GlassSlider
            label="打字冷却保护窗口（Prior Idle）"
            value={l().typingCooldownMs}
            valueText={`${l().typingCooldownMs} ms`}
            min={0}
            max={240}
            step={5}
            disabled={moduleDisabled()}
            onChange={(v) => updateLauncherConfig({ typingCooldownMs: Math.round(v) })}
          />

          <GlassSlider
            label="Rollover 松键判定宽限（Tap-Hold-Release）"
            value={l().rolloverGraceMs}
            valueText={`${l().rolloverGraceMs} ms`}
            min={0}
            max={240}
            step={5}
            disabled={moduleDisabled()}
            onChange={(v) => updateLauncherConfig({ rolloverGraceMs: Math.round(v) })}
          />

          <GlassSlider
            label="长按锁定阈值（Hold Delay）"
            value={l().holdDelayMs}
            valueText={`${l().holdDelayMs} ms`}
            min={90}
            max={340}
            step={10}
            disabled={moduleDisabled()}
            onChange={(v) => updateLauncherConfig({ holdDelayMs: Math.round(v) })}
          />
        </View>
      </GlassCard>

      {/* Shortcut bindings card */}
      <GlassCard
        title="按键直达映射"
        subtitle="支持单键直达应用/目录，也支持创建「分组」实现两级连按（例如按住空格后依次按 F → D 打开下载目录）。"
        badge={
          runtimeState() === "needsAuth"
            ? `待授权 · ${l().bindings.filter((b) => b.enabled).length} 项配置`
            : `${l().bindings.filter((b) => b.enabled).length} 项映射`
        }
        badgeTone={runtimeState() === "needsAuth" ? "warning" : "accent"}
        headerRight={
          <GlassButton
            label={editorOpen() ? (editingBindingId() ? "取消编辑" : "取消新增") : "新增快捷键"}
            variant={editorOpen() ? "subtle" : "primary"}
            compact
            disabled={moduleDisabled()}
            onPress={() => {
              if (editorOpen()) {
                animateSectionLayout();
                editingBindingId.set(null);
                editorOpen.set(false);
                appPickerOpen.set(false);
              } else {
                openEditor();
              }
            }}
          />
        }
      >
        <View style={{ gap: 14 }}>
          {/* Add / edit binding inline glass drawer */}
          <If when={editorOpen()}>
            <View
              style={{
                padding: 14,
                borderRadius: 15,
                borderCurve: "continuous",
                backgroundColor: pal().segmentWellBg,
                borderWidth: 0.5,
                borderColor: pal().accentBorder,
                gap: 12,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
                {editingBindingId()
                  ? draftType() === "group"
                    ? "编辑分组"
                    : "编辑快捷直达"
                  : "添加新的快捷直达或分组"}
              </Text>

              {/* Trigger letter picker */}
              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, color: pal().textSecondary }}>选择触发字母 / 数字</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                  <Each of={KEY_CANDIDATES}>
                    {(k) => {
                      const active = () => draftKey() === k();
                      const occupied = () =>
                        l().bindings.some(
                          (b) => b.id !== editingBindingId() && b.key.toUpperCase() === k(),
                        );
                      return (
                        <Button
                          onPress={() => draftKey.set(k())}
                          accessibilityLabel={`按键 ${k()}`}
                          style={{
                            width: 30,
                            height: 28,
                            borderRadius: 8,
                            borderCurve: "continuous",
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: active() ? pal().accent : pal().controlBg,
                            borderWidth: 0.5,
                            borderColor: active()
                              ? pal().accentBorder
                              : occupied()
                                ? pal().warning
                                : pal().controlBorder,
                            ...springMotion(),
                          }}
                          activeStyle={{ opacity: 0.8, transform: [{ scale: 0.94 }] }}
                        >
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: "600",
                              color: active() ? pal().textOnAccent : pal().textPrimary,
                            }}
                          >
                            {k()}
                          </Text>
                        </Button>
                      );
                    }}
                  </Each>
                </View>
              </View>

              {/* Action type */}
              <GlassSegment
                value={draftType()}
                options={ACTION_TYPE_OPTIONS}
                onChange={(nextType) => {
                  draftType.set(nextType);
                  appPickerOpen.set(false);
                }}
              />

              {/* Quick installed macOS app picker */}
              <If when={draftType() === "app"}>
                <View style={{ gap: 8 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                      从已安装应用快速填入（或手动输入 Bundle ID）
                    </Text>
                    <GlassButton
                      label={appPickerOpen() ? "收起应用列表" : "浏览应用"}
                      variant="glass"
                      compact
                      onPress={() => {
                        animateSectionLayout();
                        const next = !appPickerOpen();
                        appPickerOpen.set(next);
                        if (next) refreshInstalledApps();
                      }}
                    />
                  </View>
                  <If when={appPickerOpen()}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      <Each of={installedApps().slice(0, 36)} key={(a) => a.bundleId}>
                        {(app) => (
                          <Button
                            onPress={() => {
                              draftLabel.set(app().name);
                              draftTarget.set(app().bundleId);
                              appPickerOpen.set(false);
                            }}
                            accessibilityLabel={app().name}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 9,
                              borderCurve: "continuous",
                              backgroundColor: pal().controlBg,
                              borderWidth: 0.5,
                              borderColor: pal().controlBorder,
                              ...springMotion(),
                            }}
                            activeStyle={{ opacity: 0.8, transform: [{ scale: 0.96 }] }}
                          >
                            <Text style={{ fontSize: 12, color: pal().textPrimary }}>
                              {app().name}
                            </Text>
                          </Button>
                        )}
                      </Each>
                    </View>
                  </If>
                </View>
              </If>

              {/* Quick common macOS folder chips */}
              <If when={draftType() === "folder"}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                    常用目录快速填入
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Each of={QUICK_FOLDER_PRESETS} key={(p) => p.target}>
                      {(preset) => (
                        <Button
                          onPress={() => {
                            draftLabel.set(preset().label);
                            draftTarget.set(preset().target);
                          }}
                          accessibilityLabel={preset().label}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 9,
                            borderCurve: "continuous",
                            backgroundColor: pal().controlBg,
                            borderWidth: 0.5,
                            borderColor: pal().controlBorder,
                            ...springMotion(),
                          }}
                          activeStyle={{ opacity: 0.8, transform: [{ scale: 0.96 }] }}
                        >
                          <Text style={{ fontSize: 12, color: pal().textPrimary }}>
                            {preset().label}
                          </Text>
                        </Button>
                      )}
                    </Each>
                  </View>
                </View>
              </If>

              {/* Group creation helper hint */}
              <If when={draftType() === "group"}>
                <Text style={{ fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
                  创建分组后将自动展开，可在分组内继续绑定二级快捷键（例如 {draftKey()} → D 打开下载目录）。
                </Text>
              </If>

              {/* Inputs */}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Input
                  value={draftLabel()}
                  placeholder={
                    draftType() === "group"
                      ? "分组名称（如 访达与目录）"
                      : "显示名称（如 Chrome）"
                  }
                  onChange={(e) => draftLabel.set(e.value)}
                  style={{
                    flex: 1,
                    height: 34,
                    paddingHorizontal: 11,
                    borderRadius: 10,
                    borderCurve: "continuous",
                    fontSize: 13,
                    backgroundColor: pal().controlBg,
                    borderWidth: 0.5,
                    borderColor: pal().controlBorder,
                    color: pal().textPrimary,
                    placeholderColor: pal().textMuted,
                  }}
                />
                <If when={draftType() !== "group"}>
                  <Input
                    value={draftTarget()}
                    placeholder={
                      draftType() === "app"
                        ? "Bundle ID 或应用名（如 com.google.Chrome）"
                        : draftType() === "url"
                          ? "https://github.com"
                          : draftType() === "folder"
                            ? "~/Downloads"
                            : "open -a Terminal"
                    }
                    onChange={(e) => draftTarget.set(e.value)}
                    style={{
                      flex: 1.5,
                      height: 34,
                      paddingHorizontal: 11,
                      borderRadius: 10,
                      borderCurve: "continuous",
                      fontSize: 13,
                      backgroundColor: pal().controlBg,
                      borderWidth: 0.5,
                      borderColor: pal().controlBorder,
                      color: pal().textPrimary,
                      placeholderColor: pal().textMuted,
                    }}
                  />
                </If>
              </View>

              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <GlassButton
                  label={
                    editingBindingId()
                      ? draftType() === "group"
                        ? "更新分组"
                        : "更新映射"
                      : draftType() === "group"
                        ? "创建分组"
                        : "保存映射"
                  }
                  variant="primary"
                  compact
                  disabled={!canSubmitRootDraft()}
                  onPress={submitDraft}
                />
              </View>
            </View>
          </If>

          {/* Bindings list */}
          <If
            when={l().bindings.length > 0}
            else={
              <View
                style={{
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: 24,
                  gap: 8,
                  borderRadius: 14,
                  borderCurve: "continuous",
                  backgroundColor: pal().segmentWellBg,
                  borderWidth: 0.5,
                  borderColor: pal().cardInnerDivider,
                }}
              >
                <Icon name="sparkles" size={18} color={pal().textMuted} />
                <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
                  还没有配置任何快捷键
                </Text>
                <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                  点击上方「新增快捷键」添加常用应用、目录或二级分组。
                </Text>
              </View>
            }
          >
            <View style={{ gap: 8 }}>
              <Each of={l().bindings} key={(b) => b.id}>
                {(item) => {
                  const isGroup = () => item().actionType === "group";
                  const expanded = () => isGroup() && isGroupExpanded(item().id);
                  const childrenList = () => item().children ?? [];
                  const isEditingChild = () => childEditorParentId() === item().id;

                  return (
                    <View
                      style={{
                        borderRadius: 14,
                        borderCurve: "continuous",
                        backgroundColor: pal().controlBg,
                        borderWidth: 0.5,
                        borderColor: expanded() ? pal().accentBorder : pal().controlBorder,
                        overflow: "hidden",
                        opacity: moduleDisabled() || !item().enabled ? 0.55 : 1,
                      }}
                    >
                      {/* Primary binding row */}
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                          {/* Keycap */}
                          <View
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 8,
                              borderCurve: "continuous",
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: isGroup() ? pal().accentSoft : pal().segmentWellBg,
                              borderWidth: 0.5,
                              borderColor: isGroup() ? pal().accentBorder : pal().controlBorder,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 12.5,
                                fontWeight: "700",
                                color: isGroup() ? pal().accent : pal().textPrimary,
                              }}
                            >
                              {item().key}
                            </Text>
                          </View>

                          {/* Real 30x30pt macOS icon or refined group/type badge */}
                          <BindingIconBadge binding={item()} size={30} />

                          {/* Label + type pill + subtitle */}
                          <View style={{ flex: 1, gap: 2 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                              <Text
                                style={{
                                  fontSize: 13.5,
                                  fontWeight: "600",
                                  color: pal().textPrimary,
                                  numberOfLines: 1,
                                }}
                              >
                                {item().label}
                              </Text>
                              <View
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 1.5,
                                  borderRadius: 999,
                                  backgroundColor: isGroup()
                                    ? pal().accentSoft
                                    : pal().segmentWellBg,
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: "600",
                                    color: isGroup() ? pal().accent : pal().textSecondary,
                                  }}
                                >
                                  {isGroup()
                                    ? `${ACTION_TYPE_LABELS[item().actionType] ?? "分组"} · ${childrenList().length} 项`
                                    : ACTION_TYPE_LABELS[item().actionType]}
                                </Text>
                              </View>
                            </View>
                            <Text
                              style={{
                                fontSize: 11.5,
                                color: pal().textMuted,
                                numberOfLines: 1,
                              }}
                            >
                              {isGroup() ? formatGroupPreview(item()) : item().target}
                            </Text>
                          </View>
                        </View>

                        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                          <If
                            when={isGroup()}
                            else={
                              <Button
                                disabled={moduleDisabled()}
                                onPress={() => testLauncherBinding(item())}
                                accessibilityLabel={`试运行 ${item().label}`}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 8,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: pal().segmentWellBg,
                                  ...springMotion(),
                                }}
                                activeStyle={{ opacity: 0.75, transform: [{ scale: 0.92 }] }}
                              >
                                <Icon name="play" size={13} color={pal().textSecondary} />
                              </Button>
                            }
                          >
                            <Button
                              onPress={() => toggleGroupExpanded(item().id)}
                              accessibilityLabel={
                                expanded() ? `收起分组 ${item().label}` : `展开分组 ${item().label}`
                              }
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 4,
                                height: 28,
                                paddingHorizontal: 9,
                                borderRadius: 8,
                                borderCurve: "continuous",
                                backgroundColor: expanded()
                                  ? pal().accentSoft
                                  : pal().segmentWellBg,
                                borderWidth: 0.5,
                                borderColor: expanded()
                                  ? pal().accentBorder
                                  : pal().cardInnerDivider,
                                ...springMotion(),
                              }}
                              activeStyle={{ opacity: 0.78, transform: [{ scale: 0.95 }] }}
                            >
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: "600",
                                  color: expanded() ? pal().accent : pal().textSecondary,
                                }}
                              >
                                {expanded() ? "收起" : "展开"}
                              </Text>
                              <Icon
                                name={expanded() ? "chevronDown" : "chevronRight"}
                                size={12}
                                color={expanded() ? pal().accent : pal().textSecondary}
                              />
                            </Button>
                          </If>

                          <Button
                            disabled={moduleDisabled()}
                            onPress={() => openEditBinding(item())}
                            accessibilityLabel={`编辑 ${item().label}`}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 8,
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor:
                                editingBindingId() === item().id
                                  ? pal().accentSoft
                                  : pal().segmentWellBg,
                              ...springMotion(),
                            }}
                            activeStyle={{ opacity: 0.75, transform: [{ scale: 0.92 }] }}
                          >
                            <Icon
                              name="edit"
                              size={13}
                              color={
                                editingBindingId() === item().id
                                  ? pal().accent
                                  : pal().textSecondary
                              }
                            />
                          </Button>

                          <GlassSwitch
                            checked={item().enabled}
                            disabled={moduleDisabled()}
                            accessibilityLabel={`启用 ${item().label}`}
                            onChange={(checked) => toggleLauncherBinding(item().id, checked)}
                          />

                          <Button
                            disabled={moduleDisabled()}
                            onPress={() => handleRemoveBinding(item().id)}
                            accessibilityLabel={`删除 ${item().label}`}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 8,
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: pal().dangerSoft,
                              ...springMotion(),
                            }}
                            activeStyle={{ opacity: 0.75, transform: [{ scale: 0.92 }] }}
                          >
                            <Icon name="trash" size={13} color={pal().danger} />
                          </Button>
                        </View>
                      </View>

                      {/* Expanded nested group children drawer */}
                      <If when={expanded()}>
                        <View
                          style={{
                            borderTopWidth: 0.5,
                            borderTopColor: pal().cardInnerDivider,
                            backgroundColor: pal().segmentWellBg,
                            paddingHorizontal: 12,
                            paddingVertical: 11,
                            gap: 10,
                          }}
                        >
                          {/* Subgroup toolbar */}
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, color: pal().textSecondary }}>
                              触发方式：按住 {formatLeaderKey(l().leaderKey)} → 按 {item().key} → 再按子键
                            </Text>
                            <GlassButton
                              label={
                                isEditingChild()
                                  ? editingChildId()
                                    ? "取消编辑"
                                    : "取消添加"
                                  : "添加子快捷键"
                              }
                              variant={isEditingChild() ? "subtle" : "glass"}
                              compact
                              disabled={moduleDisabled()}
                              onPress={() => {
                                if (isEditingChild()) {
                                  animateSectionLayout();
                                  childEditorParentId.set(null);
                                  editingChildId.set(null);
                                  childAppPickerOpen.set(false);
                                } else {
                                  openChildEditor(item());
                                }
                              }}
                            />
                          </View>

                          {/* Inline add / edit child binding form */}
                          <If when={isEditingChild()}>
                            <View
                              style={{
                                padding: 12,
                                borderRadius: 12,
                                borderCurve: "continuous",
                                backgroundColor: pal().controlBg,
                                borderWidth: 0.5,
                                borderColor: pal().accentBorder,
                                gap: 10,
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: "600",
                                  color: pal().textPrimary,
                                }}
                              >
                                {editingChildId()
                                  ? `编辑「${item().key} · ${item().label}」中的子快捷键`
                                  : `在「${item().key} · ${item().label}」分组内添加子快捷键`}
                              </Text>

                              {/* Child key picker */}
                              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4.5 }}>
                                <Each of={KEY_CANDIDATES}>
                                  {(k) => {
                                    const active = () => childDraftKey() === k();
                                    const occupied = () =>
                                      childrenList().some(
                                        (c) =>
                                          c.id !== editingChildId() && c.key.toUpperCase() === k(),
                                      );
                                    return (
                                      <Button
                                        onPress={() => childDraftKey.set(k())}
                                        accessibilityLabel={`子按键 ${k()}`}
                                        style={{
                                          width: 28,
                                          height: 26,
                                          borderRadius: 7,
                                          borderCurve: "continuous",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          backgroundColor: active()
                                            ? pal().accent
                                            : pal().segmentWellBg,
                                          borderWidth: 0.5,
                                          borderColor: active()
                                            ? pal().accentBorder
                                            : occupied()
                                              ? pal().warning
                                              : pal().controlBorder,
                                          ...springMotion(),
                                        }}
                                        activeStyle={{ opacity: 0.8, transform: [{ scale: 0.94 }] }}
                                      >
                                        <Text
                                          style={{
                                            fontSize: 11,
                                            fontWeight: "600",
                                            color: active()
                                              ? pal().textOnAccent
                                              : pal().textPrimary,
                                          }}
                                        >
                                          {k()}
                                        </Text>
                                      </Button>
                                    );
                                  }}
                                </Each>
                              </View>

                              {/* Child action type segment */}
                              <GlassSegment
                                value={childDraftType()}
                                options={CHILD_ACTION_TYPE_OPTIONS}
                                onChange={(nextType) => {
                                  childDraftType.set(nextType);
                                  childAppPickerOpen.set(false);
                                }}
                              />

                              {/* Quick app picker for child */}
                              <If when={childDraftType() === "app"}>
                                <View style={{ gap: 7 }}>
                                  <View
                                    style={{
                                      flexDirection: "row",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                    }}
                                  >
                                    <Text style={{ fontSize: 11.5, color: pal().textSecondary }}>
                                      从已安装应用快速填入
                                    </Text>
                                    <GlassButton
                                      label={childAppPickerOpen() ? "收起列表" : "浏览应用"}
                                      variant="glass"
                                      compact
                                      onPress={() => {
                                        animateSectionLayout();
                                        const next = !childAppPickerOpen();
                                        childAppPickerOpen.set(next);
                                        if (next) refreshInstalledApps();
                                      }}
                                    />
                                  </View>
                                  <If when={childAppPickerOpen()}>
                                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                                      <Each of={installedApps().slice(0, 30)} key={(a) => a.bundleId}>
                                        {(app) => (
                                          <Button
                                            onPress={() => {
                                              childDraftLabel.set(app().name);
                                              childDraftTarget.set(app().bundleId);
                                              childAppPickerOpen.set(false);
                                            }}
                                            accessibilityLabel={app().name}
                                            style={{
                                              paddingHorizontal: 9,
                                              paddingVertical: 4.5,
                                              borderRadius: 8,
                                              borderCurve: "continuous",
                                              backgroundColor: pal().segmentWellBg,
                                              borderWidth: 0.5,
                                              borderColor: pal().controlBorder,
                                              ...springMotion(),
                                            }}
                                            activeStyle={{
                                              opacity: 0.8,
                                              transform: [{ scale: 0.96 }],
                                            }}
                                          >
                                            <Text style={{ fontSize: 11.5, color: pal().textPrimary }}>
                                              {app().name}
                                            </Text>
                                          </Button>
                                        )}
                                      </Each>
                                    </View>
                                  </If>
                                </View>
                              </If>

                              {/* Quick folder chips for child */}
                              <If when={childDraftType() === "folder"}>
                                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                                  <Each of={QUICK_FOLDER_PRESETS} key={(p) => p.target}>
                                    {(preset) => (
                                      <Button
                                        onPress={() => {
                                          childDraftLabel.set(preset().label);
                                          childDraftTarget.set(preset().target);
                                        }}
                                        accessibilityLabel={preset().label}
                                        style={{
                                          paddingHorizontal: 9,
                                          paddingVertical: 4.5,
                                          borderRadius: 8,
                                          borderCurve: "continuous",
                                          backgroundColor: pal().segmentWellBg,
                                          borderWidth: 0.5,
                                          borderColor: pal().controlBorder,
                                          ...springMotion(),
                                        }}
                                        activeStyle={{
                                          opacity: 0.8,
                                          transform: [{ scale: 0.96 }],
                                        }}
                                      >
                                        <Text style={{ fontSize: 11.5, color: pal().textPrimary }}>
                                          {preset().label}
                                        </Text>
                                      </Button>
                                    )}
                                  </Each>
                                </View>
                              </If>

                              {/* Child inputs */}
                              <View style={{ flexDirection: "row", gap: 9 }}>
                                <Input
                                  value={childDraftLabel()}
                                  placeholder="显示名称（如 下载目录）"
                                  onChange={(e) => childDraftLabel.set(e.value)}
                                  style={{
                                    flex: 1,
                                    height: 32,
                                    paddingHorizontal: 10,
                                    borderRadius: 9,
                                    borderCurve: "continuous",
                                    fontSize: 12.5,
                                    backgroundColor: pal().segmentWellBg,
                                    borderWidth: 0.5,
                                    borderColor: pal().controlBorder,
                                    color: pal().textPrimary,
                                    placeholderColor: pal().textMuted,
                                  }}
                                />
                                <Input
                                  value={childDraftTarget()}
                                  placeholder={
                                    childDraftType() === "app"
                                      ? "com.apple.finder"
                                      : childDraftType() === "folder"
                                        ? "~/Downloads"
                                        : childDraftType() === "url"
                                          ? "https://github.com"
                                          : "open ~/Downloads"
                                  }
                                  onChange={(e) => childDraftTarget.set(e.value)}
                                  style={{
                                    flex: 1.5,
                                    height: 32,
                                    paddingHorizontal: 10,
                                    borderRadius: 9,
                                    borderCurve: "continuous",
                                    fontSize: 12.5,
                                    backgroundColor: pal().segmentWellBg,
                                    borderWidth: 0.5,
                                    borderColor: pal().controlBorder,
                                    color: pal().textPrimary,
                                    placeholderColor: pal().textMuted,
                                  }}
                                />
                              </View>

                              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                                <GlassButton
                                  label={
                                    editingChildId()
                                      ? `更新 ${item().key} → ${childDraftKey()}`
                                      : `保存 ${item().key} → ${childDraftKey()}`
                                  }
                                  variant="primary"
                                  compact
                                  disabled={!childDraftTarget().trim()}
                                  onPress={() => submitChildDraft(item().id)}
                                />
                              </View>
                            </View>
                          </If>

                          {/* Children items list */}
                          <If
                            when={childrenList().length > 0}
                            else={
                              <View
                                style={{
                                  paddingVertical: 14,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <Text style={{ fontSize: 12, color: pal().textMuted }}>
                                  该分组下还没有子快捷键，点击右上角「添加子快捷键」创建。
                                </Text>
                              </View>
                            }
                          >
                            <View style={{ gap: 6 }}>
                              <Each of={childrenList()} key={(c) => c.id}>
                                {(child) => (
                                  <View
                                    style={{
                                      flexDirection: "row",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: 10,
                                      paddingHorizontal: 10,
                                      paddingVertical: 8,
                                      borderRadius: 11,
                                      borderCurve: "continuous",
                                      backgroundColor: pal().controlBg,
                                      borderWidth: 0.5,
                                      borderColor: pal().cardInnerDivider,
                                      opacity: !child().enabled ? 0.52 : 1,
                                    }}
                                  >
                                    <View
                                      style={{
                                        flexDirection: "row",
                                        alignItems: "center",
                                        gap: 9,
                                        flex: 1,
                                      }}
                                    >
                                      {/* Two-key sequence indicator */}
                                      <View
                                        style={{
                                          flexDirection: "row",
                                          alignItems: "center",
                                          gap: 3,
                                          paddingHorizontal: 7,
                                          height: 24,
                                          borderRadius: 7,
                                          borderCurve: "continuous",
                                          backgroundColor: pal().accentSoft,
                                          borderWidth: 0.5,
                                          borderColor: pal().accentBorder,
                                        }}
                                      >
                                        <Text
                                          style={{
                                            fontSize: 10.5,
                                            fontWeight: "600",
                                            color: pal().textSecondary,
                                          }}
                                        >
                                          {item().key}
                                        </Text>
                                        <Icon name="chevronRight" size={9} color={pal().textMuted} />
                                        <Text
                                          style={{
                                            fontSize: 11.5,
                                            fontWeight: "700",
                                            color: pal().accent,
                                          }}
                                        >
                                          {child().key}
                                        </Text>
                                      </View>

                                      {/* Real 30x30pt macOS icon */}
                                      <BindingIconBadge binding={child()} size={30} />

                                      {/* Child label & target */}
                                      <View style={{ flex: 1, gap: 1.5 }}>
                                        <View
                                          style={{
                                            flexDirection: "row",
                                            alignItems: "center",
                                            gap: 6,
                                          }}
                                        >
                                          <Text
                                            style={{
                                              fontSize: 13,
                                              fontWeight: "600",
                                              color: pal().textPrimary,
                                              numberOfLines: 1,
                                            }}
                                          >
                                            {child().label}
                                          </Text>
                                          <View
                                            style={{
                                              paddingHorizontal: 6,
                                              paddingVertical: 1,
                                              borderRadius: 999,
                                              backgroundColor: pal().segmentWellBg,
                                            }}
                                          >
                                            <Text
                                              style={{
                                                fontSize: 10,
                                                fontWeight: "600",
                                                color: pal().textSecondary,
                                              }}
                                            >
                                              {ACTION_TYPE_LABELS[child().actionType]}
                                            </Text>
                                          </View>
                                        </View>
                                        <Text
                                          style={{
                                            fontSize: 11,
                                            color: pal().textMuted,
                                            numberOfLines: 1,
                                          }}
                                        >
                                          {child().target}
                                        </Text>
                                      </View>
                                    </View>

                                    <View
                                      style={{
                                        flexDirection: "row",
                                        alignItems: "center",
                                        gap: 7,
                                      }}
                                    >
                                      <Button
                                        disabled={moduleDisabled()}
                                        onPress={() => testLauncherBinding(child())}
                                        accessibilityLabel={`试运行 ${child().label}`}
                                        style={{
                                          width: 26,
                                          height: 26,
                                          borderRadius: 7.5,
                                          alignItems: "center",
                                          justifyContent: "center",
                                          backgroundColor: pal().segmentWellBg,
                                          ...springMotion(),
                                        }}
                                        activeStyle={{
                                          opacity: 0.75,
                                          transform: [{ scale: 0.92 }],
                                        }}
                                      >
                                        <Icon name="play" size={12} color={pal().textSecondary} />
                                      </Button>
                                      <Button
                                        disabled={moduleDisabled()}
                                        onPress={() => openEditChildBinding(item(), child())}
                                        accessibilityLabel={`编辑 ${child().label}`}
                                        style={{
                                          width: 26,
                                          height: 26,
                                          borderRadius: 7.5,
                                          alignItems: "center",
                                          justifyContent: "center",
                                          backgroundColor:
                                            editingChildId() === child().id
                                              ? pal().accentSoft
                                              : pal().segmentWellBg,
                                          ...springMotion(),
                                        }}
                                        activeStyle={{
                                          opacity: 0.75,
                                          transform: [{ scale: 0.92 }],
                                        }}
                                      >
                                        <Icon
                                          name="edit"
                                          size={12}
                                          color={
                                            editingChildId() === child().id
                                              ? pal().accent
                                              : pal().textSecondary
                                          }
                                        />
                                      </Button>
                                      <GlassSwitch
                                        checked={child().enabled}
                                        disabled={moduleDisabled()}
                                        accessibilityLabel={`启用 ${child().label}`}
                                        onChange={(checked) =>
                                          toggleLauncherChildBinding(item().id, child().id, checked)
                                        }
                                      />
                                      <Button
                                        disabled={moduleDisabled()}
                                        onPress={() => {
                                          animateSectionLayout();
                                          if (editingChildId() === child().id) {
                                            editingChildId.set(null);
                                            childEditorParentId.set(null);
                                          }
                                          removeLauncherChildBinding(item().id, child().id);
                                        }}
                                        accessibilityLabel={`删除 ${child().label}`}
                                        style={{
                                          width: 26,
                                          height: 26,
                                          borderRadius: 7.5,
                                          alignItems: "center",
                                          justifyContent: "center",
                                          backgroundColor: pal().dangerSoft,
                                          ...springMotion(),
                                        }}
                                        activeStyle={{
                                          opacity: 0.75,
                                          transform: [{ scale: 0.92 }],
                                        }}
                                      >
                                        <Icon name="trash" size={12} color={pal().danger} />
                                      </Button>
                                    </View>
                                  </View>
                                )}
                              </Each>
                            </View>
                          </If>
                        </View>
                      </If>
                    </View>
                  );
                }}
              </Each>
            </View>
          </If>

          <GlassDivider />

          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: "500", color: pal().textPrimary }}>
              目标应用已在最前台时
            </Text>
            <GlassSegment
              value={l().alreadyFrontAction}
              options={FRONT_ACTION_OPTIONS}
              disabled={moduleDisabled()}
              onChange={(action) => updateLauncherConfig({ alreadyFrontAction: action })}
            />
          </View>
        </View>
      </GlassCard>

      {/* Floating Liquid Glass HUD card */}
      <GlassCard
        title="液态玻璃浮动按键面板（HUD）"
        subtitle="长按先导键超过延迟时间时轻柔浮现竖排命令面板，支持真实应用图标与多级分组导览；肌肉记忆盲按不会闪烁干扰。"
        headerRight={
          <GlassButton
            label={hudPreviewOpen() ? "关闭 HUD 预览" : "预览浮动 HUD"}
            variant="glass"
            compact
            disabled={moduleDisabled()}
            onPress={toggleHudPreview}
          />
        }
      >
        <View style={{ gap: 14 }}>
          <FeatureIllustration
            name="launcher-hud-pan"
            height={98}
            state={illustrationState()}
          />

          {/* Interactive HUD preview level switcher when preview is open & groups exist */}
          <If when={hudPreviewOpen() && enabledGroups().length > 0}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                borderRadius: 12,
                borderCurve: "continuous",
                backgroundColor: pal().segmentWellBg,
                borderWidth: 0.5,
                borderColor: pal().accentBorder,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "500", color: pal().textSecondary }}>
                切换预览层级
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Button
                  onPress={() => hudPreviewGroupPath.set([])}
                  accessibilityLabel="预览根层级"
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4.5,
                    borderRadius: 999,
                    backgroundColor:
                      hudPreviewGroupPath().length === 0 ? pal().accentSoft : pal().controlBg,
                    borderWidth: 0.5,
                    borderColor:
                      hudPreviewGroupPath().length === 0
                        ? pal().accentBorder
                        : pal().controlBorder,
                    ...springMotion(),
                  }}
                  activeStyle={{ opacity: 0.8, transform: [{ scale: 0.96 }] }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "600",
                      color:
                        hudPreviewGroupPath().length === 0
                          ? pal().accent
                          : pal().textSecondary,
                    }}
                  >
                    根层级
                  </Text>
                </Button>

                <Each of={enabledGroups()} key={(g) => g.id}>
                  {(grp) => {
                    const active = () =>
                      hudPreviewGroupPath().length === 1 &&
                      hudPreviewGroupPath()[0] === grp().id;
                    return (
                      <Button
                        onPress={() => hudPreviewGroupPath.set([grp().id])}
                        accessibilityLabel={`预览分组 ${grp().label}`}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 4.5,
                          borderRadius: 999,
                          backgroundColor: active() ? pal().accentSoft : pal().controlBg,
                          borderWidth: 0.5,
                          borderColor: active() ? pal().accentBorder : pal().controlBorder,
                          ...springMotion(),
                        }}
                        activeStyle={{ opacity: 0.8, transform: [{ scale: 0.96 }] }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "600",
                            color: active() ? pal().accent : pal().textSecondary,
                          }}
                        >
                          {`${grp().key} · ${grp().label}`}
                        </Text>
                      </Button>
                    );
                  }}
                </Each>
              </View>
            </View>
          </If>

          <SettingRow
            title="长按时显示竖排液态玻璃面板"
            description="跨所有 macOS 桌面空间悬浮、不抢焦点、点击直通底层窗口。"
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={l().showHud}
                disabled={moduleDisabled()}
                accessibilityLabel="显示浮动 HUD"
                onChange={(v) => {
                  animateSectionLayout();
                  updateLauncherConfig({ showHud: v });
                }}
              />
            }
          />

          <If when={l().showHud}>
            <GlassSlider
              label="HUD 浮现延迟"
              value={l().hudDelayMs}
              valueText={`${l().hudDelayMs} ms`}
              min={120}
              max={600}
              step={20}
              disabled={moduleDisabled()}
              onChange={(v) => updateLauncherConfig({ hudDelayMs: Math.round(v) })}
            />
          </If>
        </View>
      </GlassCard>

      {/* Excluded apps */}
      <GlassCard>
        <AppExclusionPanel
          scope="launcher"
          excludedApps={l().excludedApps}
          disabled={moduleDisabled()}
        />
      </GlassCard>
    </View>
  );
}
