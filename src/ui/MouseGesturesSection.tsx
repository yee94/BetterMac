import { signal, Text, View } from "nsh";
import {
  config,
  formatGestureAxes,
  formatMouseGestureTrigger,
  type GestureAxes,
  type ModifierMask,
  type MouseDragGesture,
  type MouseGestureButton,
  mouseGestureTriggerEqual,
  removeMouseDragGesture,
  toggleMouseDragGesture,
  upsertMouseDragGesture,
} from "../state/store";
import { animateSectionLayout, usePalette } from "../theme/tokens";
import { GlassButton } from "./GlassButton";
import { GlassCard } from "./GlassCard";
import { GlassSegment } from "./GlassSegment";
import { GlassSwitch } from "./GlassSwitch";
import { type IconName } from "./Icon";
import { ModifierPicker } from "./ModifierPicker";
import { SettingIconBadge, SettingRow } from "./SettingRow";

const EMPTY_MODIFIERS: ModifierMask = { ctrl: false, opt: false, shift: false, cmd: false };

const BUTTON_OPTIONS: readonly { value: MouseGestureButton; label: string }[] = [
  { value: "button4", label: "侧键 4（后退）" },
  { value: "button5", label: "侧键 5（前进）" },
  { value: "middle", label: "中键" },
  { value: "right", label: "右键" },
];

const AXES_OPTIONS: readonly { value: GestureAxes; label: string }[] = [
  { value: "both", label: "四向滑动" },
  { value: "horizontal", label: "仅左右切桌面" },
  { value: "vertical", label: "仅上下调度中心" },
];

function buttonIcon(button: MouseGestureButton): IconName {
  switch (button) {
    case "button4":
      return "arrowBack";
    case "button5":
      return "arrowForward";
    case "middle":
      return "mouseMiddle";
    case "right":
      return "mouse";
  }
}

function gestureAxesDetail(item: MouseDragGesture): string {
  const parts = [formatGestureAxes(item.axes)];
  const showH = item.axes !== "vertical";
  const showV = item.axes !== "horizontal";
  if ((showH && item.invertHorizontal) || (showV && item.invertVertical)) {
    parts.push("反向");
  }
  return parts.join(" · ");
}

export function MouseGesturesSection(props: { moduleDisabled: boolean }) {
  const pal = () => usePalette();
  const gestures = () => config().mouse.dragGestures;
  const enabledCount = () => gestures().filter((g) => g.enabled).length;

  const editorOpen = signal(false);
  const editingId = signal<string | null>(null);
  const draftButton = signal<MouseGestureButton>("button4");
  const draftModifiers = signal<ModifierMask>({ ...EMPTY_MODIFIERS });
  const draftAxes = signal<GestureAxes>("both");
  const draftInvertH = signal(false);
  const draftInvertV = signal(false);

  const conflictingGesture = () =>
    gestures().find(
      (g) =>
        g.id !== editingId() &&
        mouseGestureTriggerEqual(g, {
          button: draftButton(),
          modifiers: draftModifiers(),
        }),
    );

  const isBareRightButton = () => {
    const m = draftModifiers();
    return draftButton() === "right" && !m.ctrl && !m.opt && !m.shift && !m.cmd;
  };

  const openAdd = () => {
    animateSectionLayout();
    const candidates: readonly { button: MouseGestureButton; modifiers: ModifierMask }[] = [
      { button: "button4", modifiers: { ...EMPTY_MODIFIERS } },
      { button: "button5", modifiers: { ...EMPTY_MODIFIERS } },
      { button: "middle", modifiers: { ...EMPTY_MODIFIERS } },
      { button: "right", modifiers: { ctrl: true, opt: false, shift: false, cmd: false } },
      { button: "button4", modifiers: { ctrl: false, opt: true, shift: false, cmd: false } },
    ];
    const free =
      candidates.find((c) => !gestures().some((g) => mouseGestureTriggerEqual(g, c))) ??
      candidates[0];

    editingId.set(null);
    draftButton.set(free.button);
    draftModifiers.set({ ...free.modifiers });
    draftAxes.set("both");
    draftInvertH.set(false);
    draftInvertV.set(false);
    editorOpen.set(true);
  };

  const openEdit = (item: MouseDragGesture) => {
    animateSectionLayout();
    editingId.set(item.id);
    draftButton.set(item.button);
    draftModifiers.set({ ...item.modifiers });
    draftAxes.set(item.axes);
    draftInvertH.set(item.invertHorizontal);
    draftInvertV.set(item.invertVertical);
    editorOpen.set(true);
  };

  const closeEditor = () => {
    animateSectionLayout();
    editingId.set(null);
    editorOpen.set(false);
  };

  const submitDraft = () => {
    if (conflictingGesture()) return;
    animateSectionLayout();
    const existingId = editingId();
    const existing = existingId ? gestures().find((g) => g.id === existingId) : undefined;
    upsertMouseDragGesture({
      id: existingId ?? `gesture-${Date.now()}`,
      enabled: existing?.enabled ?? true,
      button: draftButton(),
      modifiers: { ...draftModifiers() },
      axes: draftAxes(),
      invertHorizontal: draftInvertH(),
      invertVertical: draftInvertV(),
    });
    editingId.set(null);
    editorOpen.set(false);
  };

  const handleRemove = (id: string) => {
    animateSectionLayout();
    removeMouseDragGesture(id);
    if (editingId() === id) {
      editingId.set(null);
      editorOpen.set(false);
    }
  };

  return (
    <GlassCard
      icon="gesture"
      title="按键拖动与组合手势"
      subtitle="按住后退、前进、中键或右键并滑动，1:1 跟手无极切换桌面或调度中心；滑到一半可滑回取消，短按保留原单击动作。"
      badge={`${enabledCount()} 项`}
      badgeTone="accent"
      headerRight={
        <GlassButton
          label={editorOpen() ? (editingId() ? "取消编辑" : "取消新增") : "新增手势"}
          variant={editorOpen() ? "subtle" : "primary"}
          compact
          disabled={props.moduleDisabled}
          onPress={() => (editorOpen() ? closeEditor() : openAdd())}
        />
      }
    >
      <View style={{ gap: 12 }}>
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
              {editingId() ? "编辑拖动手势" : "新增拖动手势"}
            </Text>

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: pal().textSecondary }}>
                触发鼠标按键
              </Text>
              <GlassSegment
                value={draftButton()}
                options={BUTTON_OPTIONS}
                disabled={props.moduleDisabled}
                onChange={(btn) => draftButton.set(btn)}
              />
            </View>

            <ModifierPicker
              label="搭配修饰键（可选）"
              allowEmpty
              emptyLabel="无修饰键"
              hint={
                conflictingGesture()
                  ? `已存在相同的「${formatMouseGestureTrigger(draftModifiers(), draftButton())}」手势组合。`
                  : isBareRightButton()
                    ? "未搭配修饰键时将接管普通右键拖动，建议配合 ⌃ / ⌥ 等修饰键。"
                    : undefined
              }
              value={draftModifiers()}
              disabled={props.moduleDisabled}
              onChange={(next) => draftModifiers.set(next)}
            />

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: pal().textSecondary }}>
                滑动方向
              </Text>
              <GlassSegment
                value={draftAxes()}
                options={AXES_OPTIONS}
                disabled={props.moduleDisabled}
                onChange={(axes) => {
                  animateSectionLayout();
                  draftAxes.set(axes);
                }}
              />
            </View>

            <If when={draftAxes() !== "vertical"}>
              <SettingRow
                icon="scrollHorizontal"
                title="左右方向反转"
                disabled={props.moduleDisabled}
                right={
                  <GlassSwitch
                    checked={draftInvertH()}
                    disabled={props.moduleDisabled}
                    accessibilityLabel="手势左右方向反转"
                    onChange={(v) => draftInvertH.set(v)}
                  />
                }
              />
            </If>

            <If when={draftAxes() !== "horizontal"}>
              <SettingRow
                icon="scrollVertical"
                title="上下方向反转"
                disabled={props.moduleDisabled}
                right={
                  <GlassSwitch
                    checked={draftInvertV()}
                    disabled={props.moduleDisabled}
                    accessibilityLabel="手势上下方向反转"
                    onChange={(v) => draftInvertV.set(v)}
                  />
                }
              />
            </If>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: 2,
              }}
            >
              <Text style={{ fontSize: 12, color: pal().textMuted }}>
                {`当前组合：${formatMouseGestureTrigger(draftModifiers(), draftButton())}`}
              </Text>
              <GlassButton
                label={editingId() ? "更新手势" : "保存手势"}
                variant="primary"
                compact
                disabled={props.moduleDisabled || Boolean(conflictingGesture())}
                onPress={submitDraft}
              />
            </View>
          </View>
        </If>

        <If
          when={gestures().length > 0}
          else={
            <View
              style={{
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: 18,
                gap: 5,
                borderRadius: 14,
                borderCurve: "continuous",
                backgroundColor: pal().segmentWellBg,
                borderWidth: 0.5,
                borderColor: pal().cardInnerDivider,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
                暂无拖动手势
              </Text>
              <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                点击右上角「新增手势」配置侧键或修饰键组合。
              </Text>
            </View>
          }
        >
          <View style={{ gap: 7 }}>
            <Each of={gestures()} key={(g) => g.id}>
              {(item) => {
                const triggerLabel = () =>
                  formatMouseGestureTrigger(item().modifiers, item().button);
                return (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderRadius: 13,
                      borderCurve: "continuous",
                      backgroundColor: pal().controlBg,
                      borderWidth: 0.5,
                      borderColor:
                        editingId() === item().id ? pal().accentBorder : pal().controlBorder,
                      opacity: props.moduleDisabled || !item().enabled ? 0.52 : 1,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                      <SettingIconBadge
                        icon={buttonIcon(item().button)}
                        tone={item().enabled && !props.moduleDisabled ? "accent" : "neutral"}
                      />
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontWeight: "600",
                          color: pal().textPrimary,
                          numberOfLines: 1,
                          flex: 1,
                        }}
                      >
                        {triggerLabel()}
                      </Text>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                      <View
                        style={{
                          paddingHorizontal: 9,
                          height: 26,
                          borderRadius: 8,
                          borderCurve: "continuous",
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: pal().segmentWellBg,
                          borderWidth: 0.5,
                          borderColor: pal().controlBorder,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "500",
                            color: pal().textSecondary,
                          }}
                        >
                          {gestureAxesDetail(item())}
                        </Text>
                      </View>

                      <GlassButton
                        compact
                        label="编辑"
                        symbol="pencil"
                        style={{ width: 32 }}
                        variant={editingId() === item().id ? "primary" : "glass"}
                        disabled={props.moduleDisabled}
                        onPress={() => openEdit(item())}
                        accessibilityLabel={`编辑 ${triggerLabel()}`}
                      />

                      <GlassSwitch
                        checked={item().enabled}
                        disabled={props.moduleDisabled}
                        accessibilityLabel={`启用 ${triggerLabel()}`}
                        onChange={(checked) => toggleMouseDragGesture(item().id, checked)}
                      />

                      <GlassButton
                        compact
                        label="删除"
                        symbol="trash"
                        variant="danger"
                        style={{ width: 32 }}
                        disabled={props.moduleDisabled}
                        onPress={() => handleRemove(item().id)}
                        accessibilityLabel={`删除 ${triggerLabel()}`}
                      />
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
      </View>
    </GlassCard>
  );
}
