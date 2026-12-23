import { cleanup, type KeyEvent, signal, Text, View, type ViewRef } from "nsh";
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

const ACTION_KIND_OPTIONS: readonly { value: ActionKind; label: string }[] = [
  { value: "grid", label: "网格布局" },
  { value: "center", label: "居中" },
  { value: "move", label: "移动" },
  { value: "moveDisplay", label: "跨屏" },
  { value: "revert", label: "还原" },
];

const MOVE_DIRECTION_OPTIONS: readonly { value: MoveDirection; label: string }[] = [
  { value: "left", label: "← 向左" },
  { value: "right", label: "→ 向右" },
  { value: "up", label: "↑ 向上" },
  { value: "down", label: "↓ 向下" },
];

const MOVE_STEP_PRESETS = [40, 80, 160, 240] as const;

const DISPLAY_DIRECTION_OPTIONS: readonly { value: DisplayDirection; label: string }[] = [
  { value: "next", label: "下一个显示器" },
  { value: "previous", label: "上一个显示器" },
];

const GRID_COL_OPTIONS = [
  { value: "2", label: "2 列" },
  { value: "3", label: "3 列" },
  { value: "4", label: "4 列" },
  { value: "6", label: "6 列" },
  { value: "8", label: "8 列" },
] as const;

const GRID_ROW_OPTIONS = [
  { value: "2", label: "2 行" },
  { value: "3", label: "3 行" },
  { value: "4", label: "4 行" },
  { value: "6", label: "6 行" },
] as const;

interface GridPreset {
  id: string;
  label: string;
  columns: number;
  rows: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const GRID_PRESETS: readonly GridPreset[] = [
  { id: "left", label: "左半屏", columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 4 },
  { id: "right", label: "右半屏", columns: 6, rows: 4, x: 3, y: 0, width: 3, height: 4 },
  { id: "top", label: "上半屏", columns: 6, rows: 4, x: 0, y: 0, width: 6, height: 2 },
  { id: "bottom", label: "下半屏", columns: 6, rows: 4, x: 0, y: 2, width: 6, height: 2 },
  { id: "full", label: "铺满屏幕", columns: 6, rows: 4, x: 0, y: 0, width: 6, height: 4 },
  { id: "tl", label: "左上", columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 2 },
  { id: "tr", label: "右上", columns: 6, rows: 4, x: 3, y: 0, width: 3, height: 2 },
  { id: "bl", label: "左下", columns: 6, rows: 4, x: 0, y: 2, width: 3, height: 2 },
  { id: "br", label: "右下", columns: 6, rows: 4, x: 3, y: 2, width: 3, height: 2 },
  { id: "t1", label: "左 1/3", columns: 6, rows: 4, x: 0, y: 0, width: 2, height: 4 },
  { id: "t2", label: "中 1/3", columns: 6, rows: 4, x: 2, y: 0, width: 2, height: 4 },
  { id: "t3", label: "右 1/3", columns: 6, rows: 4, x: 4, y: 0, width: 2, height: 4 },
  { id: "l23", label: "左 2/3", columns: 6, rows: 4, x: 0, y: 0, width: 4, height: 4 },
  { id: "c23", label: "居中 2/3", columns: 6, rows: 4, x: 1, y: 0, width: 4, height: 4 },
  { id: "r23", label: "右 2/3", columns: 6, rows: 4, x: 2, y: 0, width: 4, height: 4 },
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
      if (matched) return matched.label;
      return `自定义网格 (${action.columns}×${action.rows})`;
    }
    case "center":
      return "居中";
    case "move": {
      const dirLabel: Record<MoveDirection, string> = {
        left: "左移",
        right: "右移",
        up: "上移",
        down: "下移",
      };
      return `${dirLabel[action.direction]} ${action.step} pt`;
    }
    case "moveDisplay":
      return action.direction === "next" ? "移到下一显示器" : "移到上一显示器";
    case "revert":
      return "还原窗口位置";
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
  const hint = signal<string | null>(null);
  let recorder!: ViewRef;

  const setArmed = (next: boolean) => {
    recording.set(next);
    setShortcutRecording(next);
    if (!next) {
      hint.set(null);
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
      hint.set("请至少配合 ⌃ / ⌥ / ⌘ 中的一个修饰键");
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
          快捷键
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
                ? "请按下组合键，Esc 取消"
                : formatted()
                  ? `${formatted()}  ·  点击录入`
                  : "点击录入快捷键"
            }
            variant={recording() ? "primary" : "glass"}
            accessibilityLabel="录入窗口快捷键"
            onPress={() => {
              recorder.focus();
              setArmed(!recording());
            }}
          />
        </View>
      </View>

      <If when={Boolean(hint())}>
        <Text style={{ fontSize: 12, color: pal().warning }}>{hint()!}</Text>
      </If>
      <If when={Boolean(props.conflictLabel)}>
        <Text style={{ fontSize: 12, color: pal().warning }}>
          {`${formatted()} 已用于「${props.conflictLabel}」，请换一个组合键`}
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
          {(preset) => (
            <GlassButton
              compact
              label={preset().label}
              variant={isPresetActive(preset()) ? "primary" : "glass"}
              accessibilityLabel={`预设 ${preset().label}`}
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
          )}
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
            点选或拖选网格区域
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <GlassSelect
              value={String(props.columns)}
              options={GRID_COL_OPTIONS}
              width={78}
              accessibilityLabel="网格列数"
              onChange={(val) => handleGridResize(Number(val), props.rows)}
            />
            <Text style={{ fontSize: 12, color: pal().textMuted }}>×</Text>
            <GlassSelect
              value={String(props.rows)}
              options={GRID_ROW_OPTIONS}
              width={78}
              accessibilityLabel="网格行数"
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
                        accessibilityLabel={`网格 ${col() + 1},${row() + 1}`}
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

  const conflictingShortcut = () => {
    const key = draftKey();
    const mods = draftModifiers();
    if (!key) return undefined;
    if (reservedForSwitcher(mods, key)) return { label: "窗口切换" };
    return shortcuts().find(
      (s) => s.id !== editingId() && shortcutChordEqual(s, { modifiers: mods, key }),
    );
  };

  const hasValidModifier = () => {
    const m = draftModifiers();
    return m.ctrl || m.opt || m.cmd;
  };

  const canSubmit = () => Boolean(draftKey()) && hasValidModifier() && !conflictingShortcut();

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
    draftLabel.set(item.label);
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
      title="窗口快捷键"
      subtitle="按快捷键将当前窗口快速分屏、居中、跨屏或微调位置，可按需逐项添加。"
      badge={`${enabledCount()} 项`}
      badgeTone="accent"
      headerRight={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <GlassSwitch
            checked={w().shortcutsEnabled}
            disabled={props.moduleDisabled}
            accessibilityLabel="启用窗口快捷键"
            onChange={(shortcutsEnabled) => updateWindowConfig({ shortcutsEnabled })}
          />
          <GlassButton
            label={editorOpen() ? (editingId() ? "取消编辑" : "取消新增") : "新增快捷键"}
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
              {editingId() ? "编辑窗口快捷键" : "添加窗口快捷键"}
            </Text>

            <ShortcutRecorder
              modifiers={draftModifiers()}
              keyName={draftKey()}
              conflictLabel={conflictingShortcut()?.label}
              onChange={(mods, keyName) => {
                draftModifiers.set(mods);
                draftKey.set(keyName);
              }}
            />

            <GlassSegment
              value={draftKind()}
              options={ACTION_KIND_OPTIONS}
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
                  options={MOVE_DIRECTION_OPTIONS}
                  onChange={(dir) => draftMoveDir.set(dir)}
                />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 12, color: pal().textSecondary }}>移动距离</Text>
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
                options={DISPLAY_DIRECTION_OPTIONS}
                onChange={(dir) => draftDisplayDir.set(dir)}
              />
            </If>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <GlassInput
                value={draftLabel()}
                placeholder={`名称（留空自动命名为「${suggestActionLabel(currentDraftAction())}」）`}
                onChange={(v) => draftLabel.set(v)}
                flex={1}
              />
              <GlassButton
                label={editingId() ? "更新快捷键" : "保存快捷键"}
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
                暂无窗口快捷键
              </Text>
              <Text style={{ fontSize: 12, color: pal().textSecondary }}>
                点击右上角「新增快捷键」按需添加。
              </Text>
            </View>
          }
        >
          <View style={{ gap: 7 }}>
            <Each of={shortcuts()} key={(s) => s.id}>
              {(item) => (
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
                      {item().label}
                    </Text>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <If when={item().enabled && reservedForSwitcher(item().modifiers, item().key)}>
                      <Text style={{ fontSize: 12, color: pal().warning }}>窗口切换占用</Text>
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
                      label="编辑"
                      symbol="pencil"
                      style={{ width: 32 }}
                      variant={editingId() === item().id ? "primary" : "glass"}
                      disabled={sectionDisabled()}
                      onPress={() => openEdit(item())}
                      accessibilityLabel={`编辑 ${item().label}`}
                    />

                    <GlassSwitch
                      checked={item().enabled}
                      disabled={sectionDisabled()}
                      accessibilityLabel={`启用 ${item().label}`}
                      onChange={(checked) => toggleWindowShortcut(item().id, checked)}
                    />

                    <GlassButton
                      compact
                      label="删除"
                      symbol="trash"
                      variant="danger"
                      style={{ width: 32 }}
                      disabled={sectionDisabled()}
                      onPress={() => handleRemove(item().id)}
                      accessibilityLabel={`删除 ${item().label}`}
                    />
                  </View>
                </View>
              )}
            </Each>
          </View>
        </If>
      </View>
    </GlassCard>
  );
}
