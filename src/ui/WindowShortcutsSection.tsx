import { cleanup, type KeyEvent, signal, Text, View, type ViewRef } from "nsh";
import { displayShortcutLabel, t } from "../i18n";
import {
  config,
  type DisplayDirection,
  formatWindowShortcut,
  type ModifierMask,
  type MoveDirection,
  removeWindowShortcut,
  setShortcutRecording,
  shortcutChordEqual,
  toggleWindowShortcut,
  updateWindowConfig,
  upsertWindowShortcut,
  type WindowShortcut,
  type WindowShortcutAction,
} from "../state/store";
import { animateSectionLayout, usePalette } from "../theme/tokens";
import { GlassButton } from "./GlassButton";
import { GlassCard } from "./GlassCard";
import { GlassInput } from "./GlassInput";
import { GlassSegment } from "./GlassSegment";
import { GlassSelect } from "./GlassSelect";
import { GlassSwitch } from "./GlassSwitch";
import { Icon } from "./Icon";

type ActionKind = WindowShortcutAction["type"];

function actionKindOptions(): { value: ActionKind; label: string }[] {
  return [
    { value: "grid", label: t("window.shortcuts.actionGrid") },
    { value: "center", label: t("window.shortcuts.actionCenter") },
    { value: "move", label: t("window.shortcuts.actionMove") },
    { value: "moveDisplay", label: t("window.shortcuts.actionMoveDisplay") },
    { value: "revert", label: t("window.shortcuts.actionRevert") },
  ];
}

function moveDirectionOptions(): { value: MoveDirection; label: string }[] {
  return [
    { value: "left", label: t("window.shortcuts.moveLeft") },
    { value: "right", label: t("window.shortcuts.moveRight") },
    { value: "up", label: t("window.shortcuts.moveUp") },
    { value: "down", label: t("window.shortcuts.moveDown") },
  ];
}

const MOVE_STEP_PRESETS = [40, 80, 160, 240] as const;

function displayDirectionOptions(): { value: DisplayDirection; label: string }[] {
  return [
    { value: "next", label: t("window.shortcuts.nextDisplay") },
    { value: "previous", label: t("window.shortcuts.prevDisplay") },
  ];
}

const GRID_COL_COUNTS = [2, 3, 4, 6, 8] as const;
const GRID_ROW_COUNTS = [2, 3, 4, 6] as const;

function gridColOptions(): { value: string; label: string }[] {
  return GRID_COL_COUNTS.map((count) => ({
    value: String(count),
    label: t("window.shortcuts.gridCols", { count }),
  }));
}

function gridRowOptions(): { value: string; label: string }[] {
  return GRID_ROW_COUNTS.map((count) => ({
    value: String(count),
    label: t("window.shortcuts.gridRows", { count }),
  }));
}

type GridPresetLabelKey =
  | "window.shortcuts.presetLeft"
  | "window.shortcuts.presetRight"
  | "window.shortcuts.presetTop"
  | "window.shortcuts.presetBottom"
  | "window.shortcuts.presetFull"
  | "window.shortcuts.presetTopLeft"
  | "window.shortcuts.presetTopRight"
  | "window.shortcuts.presetBottomLeft"
  | "window.shortcuts.presetBottomRight"
  | "window.shortcuts.presetLeftThird"
  | "window.shortcuts.presetCenterThird"
  | "window.shortcuts.presetRightThird"
  | "window.shortcuts.presetLeftTwoThirds"
  | "window.shortcuts.presetCenterTwoThirds"
  | "window.shortcuts.presetRightTwoThirds";

interface GridPreset {
  id: string;
  labelKey: GridPresetLabelKey;
  columns: number;
  rows: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const GRID_PRESETS: readonly GridPreset[] = [
  { id: "left", labelKey: "window.shortcuts.presetLeft", columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 4 },
  { id: "right", labelKey: "window.shortcuts.presetRight", columns: 6, rows: 4, x: 3, y: 0, width: 3, height: 4 },
  { id: "top", labelKey: "window.shortcuts.presetTop", columns: 6, rows: 4, x: 0, y: 0, width: 6, height: 2 },
  { id: "bottom", labelKey: "window.shortcuts.presetBottom", columns: 6, rows: 4, x: 0, y: 2, width: 6, height: 2 },
  { id: "full", labelKey: "window.shortcuts.presetFull", columns: 6, rows: 4, x: 0, y: 0, width: 6, height: 4 },
  { id: "tl", labelKey: "window.shortcuts.presetTopLeft", columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 2 },
  { id: "tr", labelKey: "window.shortcuts.presetTopRight", columns: 6, rows: 4, x: 3, y: 0, width: 3, height: 2 },
  { id: "bl", labelKey: "window.shortcuts.presetBottomLeft", columns: 6, rows: 4, x: 0, y: 2, width: 3, height: 2 },
  { id: "br", labelKey: "window.shortcuts.presetBottomRight", columns: 6, rows: 4, x: 3, y: 2, width: 3, height: 2 },
  { id: "t1", labelKey: "window.shortcuts.presetLeftThird", columns: 6, rows: 4, x: 0, y: 0, width: 2, height: 4 },
  { id: "t2", labelKey: "window.shortcuts.presetCenterThird", columns: 6, rows: 4, x: 2, y: 0, width: 2, height: 4 },
  { id: "t3", labelKey: "window.shortcuts.presetRightThird", columns: 6, rows: 4, x: 4, y: 0, width: 2, height: 4 },
  { id: "l23", labelKey: "window.shortcuts.presetLeftTwoThirds", columns: 6, rows: 4, x: 0, y: 0, width: 4, height: 4 },
  { id: "c23", labelKey: "window.shortcuts.presetCenterTwoThirds", columns: 6, rows: 4, x: 1, y: 0, width: 4, height: 4 },
  { id: "r23", labelKey: "window.shortcuts.presetRightTwoThirds", columns: 6, rows: 4, x: 2, y: 0, width: 4, height: 4 },
];

const CODE_TO_CANONICAL_KEY: Record<string, string> = {
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Enter: "Return",
  Space: "Space",
  Tab: "Tab",
  Backspace: "Backspace",
  Slash: "Slash",
  Backslash: "Backslash",
  Minus: "Minus",
  Equal: "Equal",
  BracketLeft: "LeftBracket",
  BracketRight: "RightBracket",
  Semicolon: "Semicolon",
  Quote: "Quote",
  Comma: "Comma",
  Period: "Period",
  Backquote: "Grave",
};

const KEY_TO_CANONICAL_KEY: Record<string, string> = {
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Enter: "Return",
  " ": "Space",
  Space: "Space",
  Tab: "Tab",
  Backspace: "Backspace",
  "/": "Slash",
  "?": "Slash",
  "\\": "Backslash",
  "|": "Backslash",
  "-": "Minus",
  _: "Minus",
  "=": "Equal",
  "+": "Equal",
  "[": "LeftBracket",
  "{": "LeftBracket",
  "]": "RightBracket",
  "}": "RightBracket",
  ";": "Semicolon",
  ":": "Semicolon",
  "'": "Quote",
  '"': "Quote",
  ",": "Comma",
  "<": "Comma",
  ".": "Period",
  ">": "Period",
  "`": "Grave",
  "~": "Grave",
};

const MODIFIER_ONLY_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "OS",
  "Super",
  "CapsLock",
  "Fn",
]);

function normalizeRecordedKey(event: KeyEvent): string | null {
  if (MODIFIER_ONLY_KEYS.has(event.key)) return null;
  if (event.code) {
    if (event.code.startsWith("Key") && event.code.length === 4) {
      return event.code.slice(3).toUpperCase();
    }
    if (event.code.startsWith("Digit") && event.code.length === 6) {
      return event.code.slice(5);
    }
    if (CODE_TO_CANONICAL_KEY[event.code]) {
      return CODE_TO_CANONICAL_KEY[event.code];
    }
  }
  if (KEY_TO_CANONICAL_KEY[event.key]) {
    return KEY_TO_CANONICAL_KEY[event.key];
  }
  if (event.key.length === 1 && /^[a-zA-Z0-9]$/.test(event.key)) {
    return event.key.toUpperCase();
  }
  return null;
}

function suggestActionLabel(action: WindowShortcutAction): string {
  switch (action.type) {
    case "grid": {
      const matched = GRID_PRESETS.find(
        (p) =>
          p.columns * action.x === action.columns * p.x &&
          p.rows * action.y === action.rows * p.y &&
          p.columns * action.width === action.columns * p.width &&
          p.rows * action.height === action.rows * p.height,
      );
      if (matched) return t(matched.labelKey);
      return t("window.shortcuts.suggestCustomGrid", {
        cols: action.columns,
        rows: action.rows,
      });
    }
    case "center":
      return t("window.shortcuts.suggestCenter");
    case "move": {
      switch (action.direction) {
        case "left":
          return t("window.shortcuts.suggestMoveLeft", { step: action.step });
        case "right":
          return t("window.shortcuts.suggestMoveRight", { step: action.step });
        case "up":
          return t("window.shortcuts.suggestMoveUp", { step: action.step });
        case "down":
          return t("window.shortcuts.suggestMoveDown", { step: action.step });
      }
    }
    case "moveDisplay":
      return action.direction === "next"
        ? t("window.shortcuts.suggestNextDisplay")
        : t("window.shortcuts.suggestPrevDisplay");
    case "revert":
      return t("window.shortcuts.suggestRevert");
  }
}

function ActionThumbnail(props: { action: WindowShortcutAction }) {
  const pal = () => usePalette();
  const gridRect = () => {
    const act = props.action;
    if (act.type !== "grid") return { left: 2, top: 2, width: 0, height: 0 };
    const pad = 2;
    const innerW = 24;
    const innerH = 16;
    return {
      left: pad + (act.x / act.columns) * innerW,
      top: pad + (act.y / act.rows) * innerH,
      width: Math.max(3, (act.width / act.columns) * innerW),
      height: Math.max(3, (act.height / act.rows) * innerH),
    };
  };

  return (
    <View
      style={{
        width: 30,
        height: 22,
        borderRadius: 6,
        borderCurve: "continuous",
        backgroundColor: pal().segmentWellBg,
        borderWidth: 1,
        borderColor: pal().controlBorder,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
      }}
    >
      <If when={props.action.type === "grid"}>
        <View
          style={{
            position: "absolute",
            left: gridRect().left,
            top: gridRect().top,
            width: gridRect().width,
            height: gridRect().height,
            borderRadius: 2.5,
            backgroundColor: pal().accent,
          }}
        />
      </If>

      <If when={props.action.type === "center"}>
        <View
          style={{
            width: 14,
            height: 10,
            borderRadius: 2.5,
            backgroundColor: pal().accent,
          }}
        />
      </If>

      <If when={props.action.type === "move"}>
        <Icon name="move" size={13} color={pal().accent} />
      </If>

      <If when={props.action.type === "moveDisplay"}>
        <Icon name="layers" size={13} color={pal().accent} />
      </If>

      <If when={props.action.type === "revert"}>
        <Icon name="rotateCcw" size={13} color={pal().accent} />
      </If>
    </View>
  );
}

function ShortcutRecorder(props: {
  modifiers: ModifierMask;
  keyName: string;
  conflictLabel?: string;
  onChange: (modifiers: ModifierMask, keyName: string) => void;
}) {
  const pal = () => usePalette();
  const recording = signal(false);
  const needModifierHint = signal(false);
  let recorder!: ViewRef;

  const setArmed = (next: boolean) => {
    recording.set(next);
    setShortcutRecording(next);
    if (!next) {
      needModifierHint.set(false);
    }
  };

  cleanup(() => {
    if (recording()) {
      setShortcutRecording(false);
    }
  });

  const handleKeyDown = (event: KeyEvent) => {
    if (!recording() || event.repeat) return;
    const { control, alt, shift, platform } = event.modifiers;
    if (event.key === "Escape" && !control && !alt && !shift && !platform) {
      setArmed(false);
      return;
    }
    const canonical = normalizeRecordedKey(event);
    if (!canonical) return;
    if (!control && !alt && !platform) {
      needModifierHint.set(true);
      return;
    }
    props.onChange(
      { ctrl: control, opt: alt, shift, cmd: platform },
      canonical,
    );
    setArmed(false);
  };

  const formatted = () => formatWindowShortcut(props.modifiers, props.keyName);

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text style={{ fontSize: 12.5, fontWeight: "500", color: pal().textSecondary }}>
          {t("window.shortcuts.recorderLabel")}
        </Text>
        <View
          ref={recorder}
          focusable
          onBlur={() => setArmed(false)}
          captureKeys={recording() ? "all" : "none"}
          onKeyDown={handleKeyDown}
        >
          <GlassButton
            label={
              recording()
                ? t("window.shortcuts.recorderArmed")
                : formatted()
                  ? t("window.shortcuts.recorderClickToRecord", { shortcut: formatted() })
                  : t("window.shortcuts.recorderEmpty")
            }
            variant={recording() ? "primary" : "glass"}
            accessibilityLabel={t("window.shortcuts.recorderA11y")}
            onPress={() => {
              recorder.focus();
              setArmed(!recording());
            }}
          />
        </View>
      </View>

      <If when={needModifierHint()}>
        <Text style={{ fontSize: 12, color: pal().warning }}>
          {t("window.shortcuts.recorderNeedModifier")}
        </Text>
      </If>
      <If when={Boolean(props.conflictLabel)}>
        <Text style={{ fontSize: 12, color: pal().warning }}>
          {t("window.shortcuts.conflictWarning", {
            shortcut: formatted(),
            label: props.conflictLabel!,
          })}
        </Text>
      </If>
    </View>
  );
}

function GridRegionPicker(props: {
  columns: number;
  rows: number;
  x: number;
  y: number;
  width: number;
  height: number;
  onChange: (next: {
    columns: number;
    rows: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
}) {
  const pal = () => usePalette();
  const dragging = signal(false);
  const anchor = signal<{ col: number; row: number } | null>(null);

  const selectSpan = (c1: number, r1: number, c2: number, r2: number) => {
    const x = Math.min(c1, c2);
    const y = Math.min(r1, r2);
    const width = Math.abs(c2 - c1) + 1;
    const height = Math.abs(r2 - r1) + 1;
    props.onChange({
      columns: props.columns,
      rows: props.rows,
      x,
      y,
      width,
      height,
    });
  };

  const rowIndices = () => Array.from({ length: props.rows }, (_, i) => i);
  const colIndices = () => Array.from({ length: props.columns }, (_, i) => i);

  const isSelected = (col: number, row: number) =>
    col >= props.x &&
    col < props.x + props.width &&
    row >= props.y &&
    row < props.y + props.height;

  const isPresetActive = (p: GridPreset) =>
    p.columns * props.x === props.columns * p.x &&
    p.rows * props.y === props.rows * p.y &&
    p.columns * props.width === props.columns * p.width &&
    p.rows * props.height === props.rows * p.height;

  const handleGridResize = (nextCols: number, nextRows: number) => {
    const x = Math.min(props.x, nextCols - 1);
    const y = Math.min(props.y, nextRows - 1);
    const width = Math.min(props.width, nextCols - x);
    const height = Math.min(props.height, nextRows - y);
    props.onChange({
      columns: nextCols,
      rows: nextRows,
      x,
      y,
      width: Math.max(1, width),
      height: Math.max(1, height),
    });
  };

  return (
    <View style={{ gap: 12 }}>
      {/* Quick preset chips */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Each of={GRID_PRESETS} key={(p) => p.id}>
          {(preset) => {
            const presetLabel = () => t(preset().labelKey);
            return (
              <GlassButton
                compact
                label={presetLabel()}
                variant={isPresetActive(preset()) ? "primary" : "glass"}
                accessibilityLabel={t("window.shortcuts.presetA11y", { label: presetLabel() })}
                onPress={() =>
                  props.onChange({
                    columns: preset().columns,
                    rows: preset().rows,
                    x: preset().x,
                    y: preset().y,
                    width: preset().width,
                    height: preset().height,
                  })
                }
              />
            );
          }}
        </Each>
      </View>

      {/* Interactive cell matrix + grid dimensions */}
      <View
        style={{
          padding: 12,
          borderRadius: 12,
          borderCurve: "continuous",
          backgroundColor: pal().controlBg,
          borderWidth: 0.5,
          borderColor: pal().controlBorder,
          gap: 10,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "500", color: pal().textSecondary }}>
            {t("window.shortcuts.gridPickerHint")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <GlassSelect
              value={String(props.columns)}
              options={gridColOptions()}
              width={78}
              accessibilityLabel={t("window.shortcuts.gridColsA11y")}
              onChange={(val) => handleGridResize(Number(val), props.rows)}
            />
            <Text style={{ fontSize: 12, color: pal().textMuted }}>×</Text>
            <GlassSelect
              value={String(props.rows)}
              options={gridRowOptions()}
              width={78}
              accessibilityLabel={t("window.shortcuts.gridRowsA11y")}
              onChange={(val) => handleGridResize(props.columns, Number(val))}
            />
          </View>
        </View>

        <View
          onMouseUp={() => dragging.set(false)}
          onMouseLeave={() => dragging.set(false)}
          style={{
            width: 248,
            height: 118,
            alignSelf: "center",
            padding: 5,
            gap: 3,
            borderRadius: 10,
            borderCurve: "continuous",
            backgroundColor: pal().segmentWellBg,
            borderWidth: 0.5,
            borderColor: pal().controlBorder,
          }}
        >
          <Each of={rowIndices()}>
            {(row) => (
              <View style={{ flex: 1, flexDirection: "row", gap: 3 }}>
                <Each of={colIndices()}>
                  {(col) => {
                    const active = () => isSelected(col(), row());
                    return (
                      <View
                        accessibilityLabel={t("window.shortcuts.gridCellA11y", {
                          col: col() + 1,
                          row: row() + 1,
                        })}
                        onPressDown={() => {
                          dragging.set(true);
                          anchor.set({ col: col(), row: row() });
                          selectSpan(col(), row(), col(), row());
                        }}
                        onMouseEnter={() => {
                          const start = anchor();
                          if (dragging() && start) {
                            selectSpan(start.col, start.row, col(), row());
                          }
                        }}
                        onPressUp={() => dragging.set(false)}
                        style={{
                          flex: 1,
                          borderRadius: 4,
                          borderCurve: "continuous",
                          backgroundColor: active() ? pal().accent : pal().controlBg,
                          borderWidth: 0.5,
                          borderColor: active() ? pal().accent : pal().controlBorder,
                        }}
                      />
                    );
                  }}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </View>
    </View>
  );
}

export function WindowShortcutsSection(props: { moduleDisabled: boolean }) {
  const pal = () => usePalette();
  const w = () => config().window;
  const shortcuts = () => w().shortcuts;
  const sectionDisabled = () => props.moduleDisabled || !w().shortcutsEnabled;

  // Inline editor state (only expands when adding or editing an item)
  const editorOpen = signal(false);
  const editingId = signal<string | null>(null);
  const draftLabel = signal("");
  const draftModifiers = signal<ModifierMask>({ ctrl: true, opt: true, cmd: true, shift: false });
  const draftKey = signal("Left");
  const draftKind = signal<ActionKind>("grid");
  const draftGrid = signal({ columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 4 });
  const draftMoveDir = signal<MoveDirection>("left");
  const draftMoveStep = signal(80);
  const draftDisplayDir = signal<DisplayDirection>("next");

  const currentDraftAction = (): WindowShortcutAction => {
    switch (draftKind()) {
      case "grid":
        return { type: "grid", ...draftGrid() };
      case "center":
        return { type: "center" };
      case "move":
        return { type: "move", direction: draftMoveDir(), step: draftMoveStep() };
      case "moveDisplay":
        return { type: "moveDisplay", direction: draftDisplayDir() };
      case "revert":
        return { type: "revert" };
    }
  };

  const reservedForSwitcher = (mods: ModifierMask, key: string) =>
    config().window.switcherEnabled && mods.cmd && !mods.ctrl && !mods.opt &&
    (key === "Tab" || key === "Grave");

  const conflictingShortcutLabel = (): string | undefined => {
    const key = draftKey();
    const mods = draftModifiers();
    if (!key) return undefined;
    if (reservedForSwitcher(mods, key)) return t("window.preview.switcherTitle");
    const match = shortcuts().find(
      (s) => s.id !== editingId() && shortcutChordEqual(s, { modifiers: mods, key }),
    );
    return match ? displayShortcutLabel(match) : undefined;
  };

  const hasValidModifier = () => {
    const m = draftModifiers();
    return m.ctrl || m.opt || m.cmd;
  };

  const canSubmit = () => Boolean(draftKey()) && hasValidModifier() && !conflictingShortcutLabel();

  const openAdd = () => {
    animateSectionLayout();
    const defaultMods: ModifierMask = { ctrl: true, opt: true, cmd: true, shift: false };
    const candidateKeys = ["Slash", "1", "2", "3", "4", "R", "M", "Return", "Left", "Right"];
    const freeKey =
      candidateKeys.find(
        (key) => !shortcuts().some((s) => shortcutChordEqual(s, { modifiers: defaultMods, key })),
      ) ?? "Slash";

    editingId.set(null);
    draftLabel.set("");
    draftModifiers.set(defaultMods);
    draftKey.set(freeKey);
    draftKind.set("grid");
    draftGrid.set({ columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 4 });
    draftMoveDir.set("left");
    draftMoveStep.set(80);
    draftDisplayDir.set("next");
    editorOpen.set(true);
  };

  const openEdit = (item: WindowShortcut) => {
    animateSectionLayout();
    editingId.set(item.id);
    draftLabel.set(displayShortcutLabel(item));
    draftModifiers.set({ ...item.modifiers });
    draftKey.set(item.key);
    draftKind.set(item.action.type);
    if (item.action.type === "grid") {
      draftGrid.set({
        columns: item.action.columns,
        rows: item.action.rows,
        x: item.action.x,
        y: item.action.y,
        width: item.action.width,
        height: item.action.height,
      });
    } else if (item.action.type === "move") {
      draftMoveDir.set(item.action.direction);
      draftMoveStep.set(item.action.step);
    } else if (item.action.type === "moveDisplay") {
      draftDisplayDir.set(item.action.direction);
    }
    editorOpen.set(true);
  };

  const closeEditor = () => {
    animateSectionLayout();
    setShortcutRecording(false);
    editingId.set(null);
    editorOpen.set(false);
  };

  const submitDraft = () => {
    if (!canSubmit()) return;
    animateSectionLayout();
    const action = currentDraftAction();
    const existingId = editingId();
    const existing = existingId ? shortcuts().find((s) => s.id === existingId) : undefined;
    upsertWindowShortcut({
      id: existingId ?? `win-${Date.now()}`,
      label: draftLabel().trim() || suggestActionLabel(action),
      enabled: existing?.enabled ?? true,
      modifiers: { ...draftModifiers() },
      key: draftKey(),
      action,
    });
    setShortcutRecording(false);
    editingId.set(null);
    editorOpen.set(false);
  };

  const handleRemove = (id: string) => {
    animateSectionLayout();
    removeWindowShortcut(id);
    if (editingId() === id) {
      setShortcutRecording(false);
      editingId.set(null);
      editorOpen.set(false);
    }
  };

  const enabledCount = () => shortcuts().filter((s) => s.enabled).length;

  return (
    <GlassCard
      icon="keyboard"
      title={t("window.shortcuts.title")}
      subtitle={t("window.shortcuts.subtitle")}
      badge={t("common.itemsCount", { count: enabledCount() })}
      badgeTone="accent"
      headerRight={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <GlassSwitch
            checked={w().shortcutsEnabled}
            disabled={props.moduleDisabled}
            accessibilityLabel={t("window.shortcuts.enableA11y")}
            onChange={(shortcutsEnabled) => updateWindowConfig({ shortcutsEnabled })}
          />
          <GlassButton
            label={
              editorOpen()
                ? editingId()
                  ? t("common.cancelEdit")
                  : t("common.cancelAdd")
                : t("window.shortcuts.addButton")
            }
            variant={editorOpen() ? "subtle" : "primary"}
            compact
            disabled={sectionDisabled()}
            onPress={() => (editorOpen() ? closeEditor() : openAdd())}
          />
        </View>
      }
    >
      <View style={{ gap: 12 }}>
        {/* Inline compact add / edit drawer */}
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
              {editingId()
                ? t("window.shortcuts.editDrawerTitle")
                : t("window.shortcuts.addDrawerTitle")}
            </Text>

            <ShortcutRecorder
              modifiers={draftModifiers()}
              keyName={draftKey()}
              conflictLabel={conflictingShortcutLabel()}
              onChange={(mods, keyName) => {
                draftModifiers.set(mods);
                draftKey.set(keyName);
              }}
            />

            <GlassSegment
              value={draftKind()}
              options={actionKindOptions()}
              onChange={(kind) => {
                animateSectionLayout();
                draftKind.set(kind);
              }}
            />

            <If when={draftKind() === "grid"}>
              <GridRegionPicker
                columns={draftGrid().columns}
                rows={draftGrid().rows}
                x={draftGrid().x}
                y={draftGrid().y}
                width={draftGrid().width}
                height={draftGrid().height}
                onChange={(next) => draftGrid.set(next)}
              />
            </If>

            <If when={draftKind() === "move"}>
              <View style={{ gap: 10 }}>
                <GlassSegment
                  value={draftMoveDir()}
                  options={moveDirectionOptions()}
                  onChange={(dir) => draftMoveDir.set(dir)}
                />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                    {t("window.shortcuts.moveStepLabel")}
                  </Text>
                  <Each of={MOVE_STEP_PRESETS}>
                    {(step) => (
                      <GlassButton
                        compact
                        label={`${step()} pt`}
                        variant={draftMoveStep() === step() ? "primary" : "glass"}
                        onPress={() => draftMoveStep.set(step())}
                      />
                    )}
                  </Each>
                </View>
              </View>
            </If>

            <If when={draftKind() === "moveDisplay"}>
              <GlassSegment
                value={draftDisplayDir()}
                options={displayDirectionOptions()}
                onChange={(dir) => draftDisplayDir.set(dir)}
              />
            </If>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <GlassInput
                value={draftLabel()}
                placeholder={t("window.shortcuts.namePlaceholder", {
                  suggested: suggestActionLabel(currentDraftAction()),
                })}
                onChange={(v) => draftLabel.set(v)}
                flex={1}
              />
              <GlassButton
                label={
                  editingId()
                    ? t("window.shortcuts.updateButton")
                    : t("window.shortcuts.saveButton")
                }
                variant="primary"
                compact
                disabled={!canSubmit()}
                onPress={submitDraft}
              />
            </View>
          </View>
        </If>

        {/* Compact shortcut rows */}
        <If
          when={shortcuts().length > 0}
          else={
            <View
              style={{
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: 20,
                gap: 6,
                borderRadius: 14,
                borderCurve: "continuous",
                backgroundColor: pal().segmentWellBg,
                borderWidth: 0.5,
                borderColor: pal().cardInnerDivider,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: pal().textPrimary }}>
                {t("window.shortcuts.emptyTitle")}
              </Text>
              <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                {t("window.shortcuts.emptySubtitle")}
              </Text>
            </View>
          }
        >
          <View style={{ gap: 7 }}>
            <Each of={shortcuts()} key={(s) => s.id}>
              {(item) => {
                const itemLabel = () => displayShortcutLabel(item());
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
                      opacity: sectionDisabled() || !item().enabled ? 0.52 : 1,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                      <ActionThumbnail action={item().action} />
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontWeight: "600",
                          color: pal().textPrimary,
                          numberOfLines: 1,
                          flex: 1,
                        }}
                      >
                        {itemLabel()}
                      </Text>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                      <If when={item().enabled && reservedForSwitcher(item().modifiers, item().key)}>
                        <Text style={{ fontSize: 12, color: pal().warning }}>
                          {t("window.shortcuts.reservedBySwitcher")}
                        </Text>
                      </If>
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
                            fontSize: 12,
                            fontWeight: "600",
                            color: pal().textPrimary,
                          }}
                        >
                          {formatWindowShortcut(item().modifiers, item().key)}
                        </Text>
                      </View>

                      <GlassButton
                        compact
                        label={t("common.edit")}
                        symbol="pencil"
                        style={{ width: 32 }}
                        variant={editingId() === item().id ? "primary" : "glass"}
                        disabled={sectionDisabled()}
                        onPress={() => openEdit(item())}
                        accessibilityLabel={t("common.editTarget", { label: itemLabel() })}
                      />

                      <GlassSwitch
                        checked={item().enabled}
                        disabled={sectionDisabled()}
                        accessibilityLabel={t("common.enableTarget", { label: itemLabel() })}
                        onChange={(checked) => toggleWindowShortcut(item().id, checked)}
                      />

                      <GlassButton
                        compact
                        label={t("common.delete")}
                        symbol="trash"
                        variant="danger"
                        style={{ width: 32 }}
                        disabled={sectionDisabled()}
                        onPress={() => handleRemove(item().id)}
                        accessibilityLabel={t("common.deleteTarget", { label: itemLabel() })}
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
