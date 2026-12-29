import { Image, type KeyEvent, signal, Text, View, type ViewRef } from "nsh";
import { displayBindingLabel, t } from "../i18n";
import { GlassInput } from "../ui/GlassInput";
import {
  config,
  formatLeaderKey,
  getLauncherTypeLabels,
  getModuleRuntimeState,
  getTargetIconUri,
  hudPreviewGroupPath,
  hudPreviewOpen,
  pickApplication,
  type LauncherActionType,
  type LauncherBinding,
  type LeaderKeyKind,
  openAccessibilitySettings,
  openInputMonitoringSettings,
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
  usePalette,
} from "../theme/tokens";
import { AppExclusionPanel } from "../ui/AppExclusionPanel";
import { FeatureIllustration } from "../ui/FeatureIllustration";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard, GlassDivider } from "../ui/GlassCard";
import { GlassSegment } from "../ui/GlassSegment";
import { GlassSelect } from "../ui/GlassSelect";
import { GlassSlider } from "../ui/GlassSlider";
import { GlassSwitch } from "../ui/GlassSwitch";
import { Icon, type IconName } from "../ui/Icon";
import { PageHeader } from "../ui/PageHeader";
import { SettingRow } from "../ui/SettingRow";

function getLeaderKeyOptions() {
  return [
    { value: "space" as LeaderKeyKind, label: t("launcher.leaderSpace") },
    { value: "capsLock" as LeaderKeyKind, label: t("launcher.leaderCapsLock") },
    { value: "rightOption" as LeaderKeyKind, label: t("launcher.leaderRightOption") },
    { value: "rightCommand" as LeaderKeyKind, label: t("launcher.leaderRightCommand") },
  ];
}

function getActionTypeOptions() {
  return [
    { value: "app" as LauncherActionType, label: t("launcher.typeApp") },
    { value: "folder" as LauncherActionType, label: t("launcher.typeFolder") },
    { value: "url" as LauncherActionType, label: t("launcher.typeUrl") },
    { value: "command" as LauncherActionType, label: t("launcher.typeCommand") },
    { value: "group" as LauncherActionType, label: t("launcher.typeGroup") },
  ];
}

function getChildActionTypeOptions() {
  return [
    { value: "app" as LauncherActionType, label: t("launcher.typeApp") },
    { value: "folder" as LauncherActionType, label: t("launcher.typeFolder") },
    { value: "url" as LauncherActionType, label: t("launcher.typeUrl") },
    { value: "command" as LauncherActionType, label: t("launcher.typeCommand") },
  ];
}

function getQuickFolderPresets() {
  return [
    { label: t("launcher.folderDownloads"), target: "~/Downloads" },
    { label: t("launcher.folderDesktop"), target: "~/Desktop" },
    { label: t("launcher.folderApplications"), target: "/Applications" },
    { label: t("launcher.folderDocuments"), target: "~/Documents" },
    { label: t("launcher.folderHome"), target: "~" },
  ];
}

const KEY_CANDIDATES = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "0",
];

const RECORD_KEYS = [...KEY_CANDIDATES.map((key) => key.toLowerCase()), "escape"];

function keyOwner(bindings: LauncherBinding[], editingId: string | null, key: string) {
  return bindings.find((b) => b.id !== editingId && b.key.toUpperCase() === key);
}

function TriggerKeyPicker(props: {
  value: string;
  label: string;
  owner: (key: string) => LauncherBinding | undefined;
  onSelect: (key: string) => void;
}) {
  const pal = () => usePalette();
  const recording = signal(false);
  const expanded = signal(false);
  const conflict = () => props.owner(props.value);
  let recorder!: ViewRef;

  const record = (event: KeyEvent) => {
    if (!recording() || event.repeat) return;
    if (event.key === "Escape") {
      recording.set(false);
      return;
    }
    const { control, alt, platform } = event.modifiers;
    if (control || alt || platform) return;
    // The launcher matches physical ANSI key positions, even with a different input source.
    const key = event.code ? event.code.replace(/^(Key|Digit)/, "") : event.key.toUpperCase();
    if (!KEY_CANDIDATES.includes(key)) return;
    props.onSelect(key);
    recording.set(false);
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text style={{ fontSize: 12, color: pal().textSecondary }}>{props.label}</Text>
        <View
          ref={recorder}
          focusable
          onBlur={() => recording.set(false)}
          captureKeys={recording() ? RECORD_KEYS : "none"}
          onKeyDown={record}
        >
          <GlassButton
            label={recording() ? t("launcher.recordKeyArmed") : t("launcher.recordKeyIdle", { key: props.value })}
            variant={recording() ? "primary" : "glass"}
            accessibilityLabel={t("launcher.recordKeyA11y", { label: props.label })}
            onPress={() => {
              recorder.focus();
              recording.set(!recording());
            }}
          />
        </View>
        <View style={{ flex: 1 }} />
        <GlassButton
          compact
          variant="subtle"
          label={expanded() ? t("launcher.collapseKeyboard") : t("launcher.expandKeyboard")}
          onPress={() => {
            recording.set(false);
            expanded.set(!expanded());
          }}
        />
      </View>
      <If when={!!conflict()}>
        <Text style={{ fontSize: 12, color: pal().warning }}>
          {t("launcher.keyConflict", {
            key: props.value,
            label: conflict() ? displayBindingLabel(conflict()!) : "",
          })}
        </Text>
      </If>
      <If when={expanded()}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          <Each of={KEY_CANDIDATES}>
            {(k) => (
              <GlassButton compact
                label={k()} style={{ width: 36 }}
                variant={props.value === k() ? "primary" : props.owner(k()) ? "warning" : "glass"}
                accessibilityLabel={`${props.label} ${k()}`}
                onPress={() => { recording.set(false); props.onSelect(k()); }}
              />
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}

function formatGroupPreview(binding: LauncherBinding): string {
  const children = binding.children ?? [];
  if (children.length === 0) {
    return t("launcher.emptyGroupPreview");
  }
  const enabled = children.filter((c) => c.enabled);
  const source = enabled.length > 0 ? enabled : children;
  const preview = source
    .slice(0, 4)
    .map((c) => `${c.key} ${displayBindingLabel(c)}`)
    .join(" · ");
  return source.length > 4 ? t("launcher.previewMore", { preview, count: source.length }) : preview;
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

function ApplicationPicker(props: { onSelect: (name: string, target: string) => void }) {
  const failed = signal(false);
  const choose = async () => {
    failed.set(false);
    try {
      const app = await pickApplication();
      if (app) props.onSelect(app.name, app.bundleId);
    } catch {
      failed.set(true);
    }
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text style={{ fontSize: 12, color: failed() ? usePalette().danger : usePalette().textSecondary }}>
        {failed() ? t("launcher.appPickerError") : t("launcher.appPickerHint")}
      </Text>
      <GlassButton label={t("launcher.appPickerButton")} compact onPress={choose} />
    </View>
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
  const draftKey = signal("W");
  const draftType = signal<LauncherActionType>("app");
  const draftLabel = signal("");
  const draftTarget = signal("");

  // Multi-level group expansion and child binding add / edit state.
  const expandedGroupIds = signal<string[]>([]);
  const childEditorParentId = signal<string | null>(null);
  const editingChildId = signal<string | null>(null);
  const childDraftKey = signal("D");
  const childDraftType = signal<LauncherActionType>("folder");
  const childDraftLabel = signal("");
  const childDraftTarget = signal("");

  const enabledGroups = () =>
    l().bindings.filter((b) => b.actionType === "group" && b.enabled);
  const previewOptions = () => [
    { value: "", label: t("launcher.hudPreviewRoot") },
    ...enabledGroups().map((group) => ({
      value: group.id,
      label: `${group.key} · ${displayBindingLabel(group)}`,
    })),
  ];
  const selectPreview = (id: string) => hudPreviewGroupPath.set(id ? [id] : []);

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
    editorOpen.set(true);
  };

  const openEditBinding = (binding: LauncherBinding) => {
    animateSectionLayout();
    editingBindingId.set(binding.id);
    draftKey.set(binding.key.toUpperCase());
    draftType.set(binding.actionType);
    draftLabel.set(displayBindingLabel(binding));
    draftTarget.set(binding.target);
    editorOpen.set(true);
  };

  const rootOwner = (key: string) => keyOwner(l().bindings, editingBindingId(), key);
  const childOwner = (key: string) => {
    const parent = l().bindings.find((b) => b.id === childEditorParentId());
    return keyOwner(parent?.children ?? [], editingChildId(), key);
  };
  const canSubmitRootDraft = () => !rootOwner(draftKey()) &&
    (draftType() === "group" ? Boolean(draftLabel().trim()) : Boolean(draftTarget().trim()));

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
      label:
        draftLabel().trim() ||
        (isGroup ? t("launcher.defaultGroupName", { key: draftKey() }) : draftTarget().trim()),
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
    childEditorParentId.set(parent.id);
    if (!isGroupExpanded(parent.id)) {
      expandedGroupIds.update((list) => [...list, parent.id]);
    }
  };

  const openEditChildBinding = (parent: LauncherBinding, child: LauncherBinding) => {
    animateSectionLayout();
    editingChildId.set(child.id);
    childDraftKey.set(child.key.toUpperCase());
    childDraftType.set(child.actionType === "group" ? "folder" : child.actionType);
    childDraftLabel.set(displayBindingLabel(child));
    childDraftTarget.set(child.target);
    childEditorParentId.set(parent.id);
    if (!isGroupExpanded(parent.id)) {
      expandedGroupIds.update((list) => [...list, parent.id]);
    }
  };

  const submitChildDraft = (parentId: string) => {
    if (!childDraftTarget().trim() || childOwner(childDraftKey())) return;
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
        title={t("launcher.pageTitle")}
        subtitle={t("launcher.pageSubtitle")}
        toggle={{
          checked: l().enabled,
          disabled: !config().masterEnabled,
          runtimeState: runtimeState(),
          label: t("launcher.enableModuleA11y"),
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
            <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
              {!st().accessibilityTrusted
                ? t("window.authTitleAccessibility")
                : !st().inputMonitoringGranted
                  ? t("launcher.authInputMonitoring")
                  : t("launcher.authTapNotReady")}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GlassButton
              label={t("common.requestPermission")}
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
              label={t("common.systemSettings")}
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
        icon="keyboard"
        title={t("launcher.leaderCardTitle")}
        subtitle={t("launcher.leaderCardSubtitle", { key: formatLeaderKey(l().leaderKey) })}
      >
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="launcher-space-hold"
            height={128}
            state={illustrationState()}
          />

          <GlassSegment
            value={l().leaderKey}
            options={getLeaderKeyOptions()}
            disabled={moduleDisabled()}
            onChange={(leaderKey) => {
              animateSectionLayout();
              updateLauncherConfig({ leaderKey });
            }}
          />

          <GlassDivider />

          <SettingRow
            icon="spacebar"
            title={t("launcher.keepTapTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={l().keepTapBehavior}
                disabled={moduleDisabled()}
                accessibilityLabel={t("launcher.keepTapTitle")}
                onChange={(v) => updateLauncherConfig({ keepTapBehavior: v })}
              />
            }
          />

          <If when={l().leaderKey === "space"}>
            <View style={{ gap: 14 }}>
              <GlassDivider />
              <SettingRow
                icon="repeat"
                title={t("launcher.repeatSpaceTitle")}
                disabled={moduleDisabled()}
                right={
                  <GlassSwitch
                    checked={l().repeatSpaceWithShift}
                    disabled={moduleDisabled()}
                    accessibilityLabel={t("launcher.repeatSpaceA11y")}
                    onChange={(v) => updateLauncherConfig({ repeatSpaceWithShift: v })}
                  />
                }
              />
              <GlassDivider />
              <SettingRow
                icon="hand"
                title={t("launcher.allowMousePanTitle")}
                disabled={moduleDisabled()}
                right={
                  <GlassSwitch
                    checked={l().allowSpaceMousePan}
                    disabled={moduleDisabled()}
                    accessibilityLabel={t("launcher.allowMousePanA11y")}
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
        icon="shield"
        title={t("launcher.antiMisfireCardTitle")}
        subtitle={t("launcher.antiMisfireCardSubtitle")}
      >
        <View style={{ gap: 16 }}>
          <FeatureIllustration
            name="launcher-tap-hold-timeline"
            height={122}
            state={illustrationState()}
          />

          <GlassSlider
            label={t("launcher.typingCooldown")}
            value={l().typingCooldownMs}
            valueText={`${l().typingCooldownMs} ms`}
            min={0}
            max={240}
            step={5}
            disabled={moduleDisabled()}
            onChange={(v) => updateLauncherConfig({ typingCooldownMs: Math.round(v) })}
          />

          <GlassSlider
            label={t("launcher.rolloverGrace")}
            value={l().rolloverGraceMs}
            valueText={`${l().rolloverGraceMs} ms`}
            min={0}
            max={240}
            step={5}
            disabled={moduleDisabled()}
            onChange={(v) => updateLauncherConfig({ rolloverGraceMs: Math.round(v) })}
          />

          <GlassSlider
            label={t("launcher.holdDelay")}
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
        icon="launcher"
        title={t("launcher.bindingsCardTitle")}
        subtitle={t("launcher.bindingsCardSubtitle")}
        badge={
          runtimeState() === "needsAuth"
            ? t("launcher.bindingsBadgeNeedsAuth", {
                count: l().bindings.filter((b) => b.enabled).length,
              })
            : t("launcher.bindingsBadgeCount", {
                count: l().bindings.filter((b) => b.enabled).length,
              })
        }
        badgeTone="accent"
        headerRight={
          <GlassButton
            label={
              editorOpen()
                ? editingBindingId()
                  ? t("common.cancelEdit")
                  : t("common.cancelAdd")
                : t("launcher.addBindingButton")
            }
            variant={editorOpen() ? "subtle" : "primary"}
            compact
            disabled={moduleDisabled()}
            onPress={() => {
              if (editorOpen()) {
                animateSectionLayout();
                editingBindingId.set(null);
                editorOpen.set(false);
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
                    ? t("launcher.editGroupTitle")
                    : t("launcher.editBindingTitle")
                  : t("launcher.addBindingTitle")}
              </Text>

              <TriggerKeyPicker
                label={t("launcher.triggerKeyLabel")}
                value={draftKey()}
                owner={rootOwner}
                onSelect={(key) => draftKey.set(key)}
              />

              {/* Action type */}
              <GlassSegment
                value={draftType()}
                options={getActionTypeOptions()}
                onChange={(nextType) => {
                  draftType.set(nextType);
                }}
              />

              <If when={draftType() === "app"}>
                <ApplicationPicker onSelect={(name, target) => {
                  draftLabel.set(name);
                  draftTarget.set(target);
                }} />
              </If>

              {/* Quick common macOS folder chips */}
              <If when={draftType() === "folder"}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                    {t("launcher.quickFoldersLabel")}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Each of={getQuickFolderPresets()} key={(p) => p.target}>
                      {(preset) => (
                        <GlassButton compact
                          label={preset().label}
                          onPress={() => {
                            draftLabel.set(preset().label);
                            draftTarget.set(preset().target);
                          }}
                          accessibilityLabel={preset().label}
                        />
                      )}
                    </Each>
                  </View>
                </View>
              </If>

              {/* Group creation helper hint */}
              <If when={draftType() === "group"}>
                <Text style={{ fontSize: 12, lineHeight: 17, color: pal().textSecondary }}>
                  {t("launcher.groupCreateHint", { key: draftKey() })}
                </Text>
              </If>

              {/* Inputs */}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <GlassInput
                  value={draftLabel()}
                  placeholder={
                    draftType() === "group"
                      ? t("launcher.groupNamePlaceholder")
                      : t("launcher.labelPlaceholder")
                  }
                  onChange={(value) => draftLabel.set(value)}
                  flex={1}
                />
                <If when={draftType() !== "group"}>
                  <GlassInput
                    value={draftTarget()}
                    placeholder={
                      draftType() === "app"
                        ? t("launcher.targetAppPlaceholder")
                        : draftType() === "url"
                          ? "https://github.com"
                          : draftType() === "folder"
                            ? "~/Downloads"
                            : "open -a Terminal"
                    }
                    onChange={(value) => draftTarget.set(value)}
                    flex={1.5}
                  />
                </If>
              </View>

              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <GlassButton
                  label={
                    editingBindingId()
                      ? draftType() === "group"
                        ? t("launcher.updateGroupButton")
                        : t("launcher.updateBindingButton")
                      : draftType() === "group"
                        ? t("launcher.createGroupButton")
                        : t("launcher.saveBindingButton")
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
                  {t("launcher.emptyBindingsTitle")}
                </Text>
                <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                  {t("launcher.emptyBindingsSubtitle")}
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
                  const itemLabel = () => displayBindingLabel(item());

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
                                {itemLabel()}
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
                                    ? t("launcher.groupCountTag", {
                                        type: getLauncherTypeLabels()[item().actionType] ?? t("launcher.typeGroup"),
                                        count: childrenList().length,
                                      })
                                    : getLauncherTypeLabels()[item().actionType]}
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
                              <GlassButton compact
                                label={t("launcher.testRun")} symbol="play.fill" style={{ width: 32 }}
                                disabled={moduleDisabled()}
                                onPress={() => testLauncherBinding(item())}
                                accessibilityLabel={t("launcher.testRunTarget", { label: itemLabel() })}
                              />
                            }
                          >
                            <GlassButton compact
                              label={expanded() ? t("launcher.collapseGroup") : t("launcher.expandGroup")}
                              onPress={() => toggleGroupExpanded(item().id)}
                              accessibilityLabel={
                                expanded()
                                  ? t("launcher.collapseGroupA11y", { label: itemLabel() })
                                  : t("launcher.expandGroupA11y", { label: itemLabel() })
                              }
                            />
                          </If>

                          <GlassButton compact
                            label={t("common.edit")} symbol="pencil" style={{ width: 32 }}
                            variant={editingBindingId() === item().id ? "primary" : "glass"}
                            disabled={moduleDisabled()}
                            onPress={() => openEditBinding(item())}
                            accessibilityLabel={t("common.editTarget", { label: itemLabel() })}
                          />

                          <GlassSwitch
                            checked={item().enabled}
                            disabled={moduleDisabled()}
                            accessibilityLabel={t("common.enableTarget", { label: itemLabel() })}
                            onChange={(checked) => toggleLauncherBinding(item().id, checked)}
                          />

                          <GlassButton compact
                            label={t("common.delete")} symbol="trash" variant="danger" style={{ width: 32 }}
                            disabled={moduleDisabled()}
                            onPress={() => handleRemoveBinding(item().id)}
                            accessibilityLabel={t("common.deleteTarget", { label: itemLabel() })}
                          />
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
                              {t("launcher.subgroupSequence", {
                                leader: formatLeaderKey(l().leaderKey),
                                key: item().key,
                              })}
                            </Text>
                            <GlassButton
                              label={
                                isEditingChild()
                                  ? editingChildId()
                                    ? t("common.cancelEdit")
                                    : t("common.cancelAddAlt")
                                  : t("launcher.addChildButton")
                              }
                              variant={isEditingChild() ? "subtle" : "glass"}
                              compact
                              disabled={moduleDisabled()}
                              onPress={() => {
                                if (isEditingChild()) {
                                  animateSectionLayout();
                                  childEditorParentId.set(null);
                                  editingChildId.set(null);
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
                                  ? t("launcher.editChildTitle", { key: item().key, label: itemLabel() })
                                  : t("launcher.addChildTitle", { key: item().key, label: itemLabel() })}
                              </Text>

                              <TriggerKeyPicker
                                label={t("launcher.childKeyLabel")}
                                value={childDraftKey()}
                                owner={childOwner}
                                onSelect={(key) => childDraftKey.set(key)}
                              />

                              {/* Child action type segment */}
                              <GlassSegment
                                value={childDraftType()}
                                options={getChildActionTypeOptions()}
                                onChange={(nextType) => {
                                  childDraftType.set(nextType);
                                }}
                              />

                              <If when={childDraftType() === "app"}>
                                <ApplicationPicker onSelect={(name, target) => {
                                  childDraftLabel.set(name);
                                  childDraftTarget.set(target);
                                }} />
                              </If>

                              {/* Quick folder chips for child */}
                              <If when={childDraftType() === "folder"}>
                                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                                  <Each of={getQuickFolderPresets()} key={(p) => p.target}>
                                    {(preset) => (
                                      <GlassButton compact
                                        label={preset().label}
                                        onPress={() => {
                                          childDraftLabel.set(preset().label);
                                          childDraftTarget.set(preset().target);
                                        }}
                                        accessibilityLabel={preset().label}
                                      />
                                    )}
                                  </Each>
                                </View>
                              </If>

                              {/* Child inputs */}
                              <View style={{ flexDirection: "row", gap: 9 }}>
                                <GlassInput
                                  value={childDraftLabel()}
                                  placeholder={t("launcher.childLabelPlaceholder")}
                                  onChange={(value) => childDraftLabel.set(value)}
                                  flex={1}
                                />
                                <GlassInput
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
                                  onChange={(value) => childDraftTarget.set(value)}
                                  flex={1.5}
                                />
                              </View>

                              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                                <GlassButton
                                  label={
                                    editingChildId()
                                      ? t("launcher.updateChildButton", {
                                          parentKey: item().key,
                                          childKey: childDraftKey(),
                                        })
                                      : t("launcher.saveChildButton", {
                                          parentKey: item().key,
                                          childKey: childDraftKey(),
                                        })
                                  }
                                  variant="primary"
                                  compact
                                  disabled={!childDraftTarget().trim() || !!childOwner(childDraftKey())}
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
                                  {t("launcher.emptyChildrenHint")}
                                </Text>
                              </View>
                            }
                          >
                            <View style={{ gap: 6 }}>
                              <Each of={childrenList()} key={(c) => c.id}>
                                {(child) => {
                                  const childLabel = () => displayBindingLabel(child());
                                  return (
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
                                              {childLabel()}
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
                                                {getLauncherTypeLabels()[child().actionType]}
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
                                        <GlassButton compact
                                          label={t("launcher.testRun")} symbol="play.fill" style={{ width: 32 }}
                                          disabled={moduleDisabled()}
                                          onPress={() => testLauncherBinding(child())}
                                          accessibilityLabel={t("launcher.testRunTarget", { label: childLabel() })}
                                        />
                                        <GlassButton compact
                                          label={t("common.edit")} symbol="pencil" style={{ width: 32 }}
                                          variant={editingChildId() === child().id ? "primary" : "glass"}
                                          disabled={moduleDisabled()}
                                          onPress={() => openEditChildBinding(item(), child())}
                                          accessibilityLabel={t("common.editTarget", { label: childLabel() })}
                                        />
                                        <GlassSwitch
                                          checked={child().enabled}
                                          disabled={moduleDisabled()}
                                          accessibilityLabel={t("common.enableTarget", { label: childLabel() })}
                                          onChange={(checked) =>
                                            toggleLauncherChildBinding(item().id, child().id, checked)
                                          }
                                        />
                                        <GlassButton compact
                                          label={t("common.delete")} symbol="trash" variant="danger" style={{ width: 32 }}
                                          disabled={moduleDisabled()}
                                          onPress={() => {
                                            animateSectionLayout();
                                            if (editingChildId() === child().id) {
                                              editingChildId.set(null);
                                              childEditorParentId.set(null);
                                            }
                                            removeLauncherChildBinding(item().id, child().id);
                                          }}
                                          accessibilityLabel={t("common.deleteTarget", { label: childLabel() })}
                                        />
                                      </View>
                                    </View>
                                  );
                                }}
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
        </View>
      </GlassCard>

      {/* Floating Liquid Glass HUD card */}
      <GlassCard
        icon="hud"
        title={t("launcher.hudCardTitle")}
        subtitle={t("launcher.hudCardSubtitle")}
        headerRight={
          <GlassButton
            label={hudPreviewOpen() ? t("launcher.hudPreviewClose") : t("launcher.hudPreviewOpen")}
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
                {t("launcher.hudPreviewSwitchLevel")}
              </Text>
              <View style={{ flex: 1 }}>
                <If when={enabledGroups().length <= 3} else={
                  <GlassSelect accessibilityLabel={t("launcher.hudPreviewSwitchLevel")} options={previewOptions()}
                    value={hudPreviewGroupPath()[0] ?? ""} onChange={selectPreview} />
                }>
                  <GlassSegment options={previewOptions()}
                    value={hudPreviewGroupPath()[0] ?? ""} onChange={selectPreview} />
                </If>
              </View>
            </View>
          </If>

          <SettingRow
            icon="hud"
            title={t("launcher.hudShowTitle")}
            disabled={moduleDisabled()}
            right={
              <GlassSwitch
                checked={l().showHud}
                disabled={moduleDisabled()}
                accessibilityLabel={t("launcher.hudShowA11y")}
                onChange={(v) => {
                  animateSectionLayout();
                  updateLauncherConfig({ showHud: v });
                }}
              />
            }
          />

          <If when={l().showHud}>
            <GlassSlider
              label={t("launcher.hudDelay")}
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
