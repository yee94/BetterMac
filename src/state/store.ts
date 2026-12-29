import { computed, signal, Storage } from "nsh";
import { BetterMacEngine } from "bettermac-native";
import { t } from "../i18n";

export interface ModifierMask {
  ctrl: boolean;
  cmd: boolean;
  opt: boolean;
  shift: boolean;
}

export type WindowTriggerMode = "drag" | "hover";

export type MoveDirection = "left" | "right" | "up" | "down";
export type DisplayDirection = "next" | "previous";

export type WindowShortcutAction =
  | {
      type: "grid";
      columns: number;
      rows: number;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | { type: "center" }
  | { type: "move"; direction: MoveDirection; step: number }
  | { type: "moveDisplay"; direction: DisplayDirection }
  | { type: "revert" };

export interface WindowShortcut {
  id: string;
  label: string;
  enabled: boolean;
  modifiers: ModifierMask;
  key: string;
  action: WindowShortcutAction;
}

export interface WindowConfig {
  enabled: boolean;
  snapEnabled: boolean;
  switcherEnabled: boolean;
  dockPreviewEnabled: boolean;
  shortcutsEnabled: boolean;
  shortcuts: WindowShortcut[];
  moveEnabled: boolean;
  resizeEnabled: boolean;
  triggerMode: WindowTriggerMode;
  moveModifiers: ModifierMask;
  resizeModifiers: ModifierMask;
  focusOnAction: boolean;
  ignoreFullscreen: boolean;
  disableEnhancedUi: boolean;
  escToCancel: boolean;
  excludedApps: string[];
}

export type SmoothPreset = "crisp" | "balanced" | "silky" | "custom";

export type MouseGestureButton = "right" | "middle" | "button4" | "button5";
export type GestureAxes = "both" | "horizontal" | "vertical";

export interface MouseDragGesture {
  id: string;
  enabled: boolean;
  button: MouseGestureButton;
  modifiers: ModifierMask;
  axes: GestureAxes;
  invertHorizontal: boolean;
  invertVertical: boolean;
}

export type MouseButtonAction =
  | "default"
  | "back"
  | "forward"
  | "missionControl"
  | "spaceLeft"
  | "spaceRight"
  | "showDesktop"
  | "appExpose"
  | "disabled";

export interface MouseConfig {
  enabled: boolean;
  controlRightGestures: boolean;
  dragGestures: MouseDragGesture[];
  reverseVertical: boolean;
  reverseHorizontal: boolean;
  smoothScroll: boolean;
  smoothPreset: SmoothPreset;
  scrollSpeed: number;
  scrollDurationMs: number;
  scrollAcceleration: number;
  shiftHorizontalScroll: boolean;
  optionPreciseScroll: boolean;
  disablePointerAcceleration: boolean;
  pointerSpeed: number;
  button4Action: MouseButtonAction;
  button5Action: MouseButtonAction;
  middleButtonAction: MouseButtonAction;
  debounceEnabled: boolean;
  debounceMs: number;
  excludedApps: string[];
}

export type LeaderKeyKind = "space" | "capsLock" | "rightOption" | "rightCommand";
export type LauncherActionType = "app" | "url" | "folder" | "command" | "group";

export interface LauncherBinding {
  id: string;
  key: string;
  label: string;
  actionType: LauncherActionType;
  target: string;
  enabled: boolean;
  children?: LauncherBinding[];
}

export interface LauncherConfig {
  enabled: boolean;
  leaderKey: LeaderKeyKind;
  keepTapBehavior: boolean;
  holdDelayMs: number;
  rolloverGraceMs: number;
  typingCooldownMs: number;
  repeatSpaceWithShift: boolean;
  allowSpaceMousePan: boolean;
  showHud: boolean;
  hudDelayMs: number;
  bindings: LauncherBinding[];
  excludedApps: string[];
}

export interface EngineConfig {
  masterEnabled: boolean;
  window: WindowConfig;
  mouse: MouseConfig;
  launcher: LauncherConfig;
}

export interface EngineStatus {
  accessibilityTrusted: boolean;
  inputMonitoringGranted: boolean;
  screenCaptureGranted: boolean;
  tapRunning: boolean;
  masterEnabled: boolean;
  windowActive: boolean;
  mouseActive: boolean;
  launcherActive: boolean;
  systemDragGestureEnabled: boolean;
  pointerAccelOverridden: boolean;
  windowActionsCount: number;
  smoothScrollFrames: number;
  debouncedClicks: number;
  buttonRemapsCount: number;
  launcherTriggersCount: number;
  lastError: string | null;
}

export interface LauncherHudState {
  visible: boolean;
  leaderHeld: boolean;
  activeGroupPath: string[];
  breadcrumb: string[];
  lastTriggeredKey: string | null;
  lastTriggeredLabel: string | null;
  triggerSeq: number;
}

export interface RunningAppInfo {
  name: string;
  bundleId: string;
}

export type NavSection = "overview" | "window" | "mouse" | "launcher" | "general";
export type ModuleRuntimeState = "active" | "needsAuth" | "off";

const STORAGE_KEY = "bettermac.config.v1";

export const DEFAULT_LAUNCHER_BINDINGS: LauncherBinding[] = [
  {
    id: "bind-s",
    key: "S",
    label: "Safari",
    actionType: "app",
    target: "com.apple.Safari",
    enabled: true,
  },
  {
    id: "bind-f",
    key: "F",
    label: "访达与目录",
    actionType: "group",
    target: "",
    enabled: true,
    children: [
      {
        id: "bind-f-finder",
        key: "F",
        label: "访达",
        actionType: "app",
        target: "com.apple.finder",
        enabled: true,
      },
      {
        id: "bind-f-downloads",
        key: "D",
        label: "下载目录",
        actionType: "folder",
        target: "~/Downloads",
        enabled: true,
      },
      {
        id: "bind-f-apps",
        key: "A",
        label: "应用程序",
        actionType: "folder",
        target: "/Applications",
        enabled: true,
      },
      {
        id: "bind-f-desktop",
        key: "K",
        label: "桌面",
        actionType: "folder",
        target: "~/Desktop",
        enabled: true,
      },
    ],
  },
  {
    id: "bind-t",
    key: "T",
    label: "终端",
    actionType: "app",
    target: "com.apple.Terminal",
    enabled: true,
  },
  {
    id: "bind-w",
    key: "W",
    label: "微信",
    actionType: "app",
    target: "com.tencent.xinWeChat",
    enabled: true,
  },
  {
    id: "bind-c",
    key: "C",
    label: "Chrome",
    actionType: "app",
    target: "com.google.Chrome",
    enabled: true,
  },
  {
    id: "bind-n",
    key: "N",
    label: "备忘录",
    actionType: "app",
    target: "com.apple.Notes",
    enabled: true,
  },
];

function cloneBindings(list: LauncherBinding[]): LauncherBinding[] {
  return list.map((b) => {
    const cloned: LauncherBinding = {
      id: b.id,
      key: b.key,
      label: b.label,
      actionType: b.actionType,
      target: b.actionType === "group" ? "" : (b.target ?? ""),
      enabled: b.enabled ?? true,
    };
    if (b.actionType === "group" || (Array.isArray(b.children) && b.children.length > 0)) {
      cloned.children = Array.isArray(b.children) ? cloneBindings(b.children) : [];
    }
    return cloned;
  });
}

export const DEFAULT_WINDOW_SHORTCUTS: WindowShortcut[] = [
  {
    id: "win-left",
    label: "左半屏",
    enabled: true,
    modifiers: { ctrl: true, opt: true, cmd: true, shift: false },
    key: "Left",
    action: { type: "grid", columns: 6, rows: 4, x: 0, y: 0, width: 3, height: 4 },
  },
  {
    id: "win-right",
    label: "右半屏",
    enabled: true,
    modifiers: { ctrl: true, opt: true, cmd: true, shift: false },
    key: "Right",
    action: { type: "grid", columns: 6, rows: 4, x: 3, y: 0, width: 3, height: 4 },
  },
  {
    id: "win-top",
    label: "上半屏",
    enabled: true,
    modifiers: { ctrl: true, opt: true, cmd: true, shift: false },
    key: "Up",
    action: { type: "grid", columns: 6, rows: 4, x: 0, y: 0, width: 6, height: 2 },
  },
  {
    id: "win-bottom",
    label: "下半屏",
    enabled: true,
    modifiers: { ctrl: true, opt: true, cmd: true, shift: false },
    key: "Down",
    action: { type: "grid", columns: 6, rows: 4, x: 0, y: 2, width: 6, height: 2 },
  },
  {
    id: "win-full",
    label: "铺满屏幕",
    enabled: true,
    modifiers: { ctrl: true, opt: true, cmd: true, shift: false },
    key: "F",
    action: { type: "grid", columns: 6, rows: 4, x: 0, y: 0, width: 6, height: 4 },
  },
  {
    id: "win-center",
    label: "居中",
    enabled: true,
    modifiers: { ctrl: true, opt: true, cmd: true, shift: false },
    key: "C",
    action: { type: "center" },
  },
];

function cloneWindowShortcuts(list: WindowShortcut[]): WindowShortcut[] {
  return list.map((s) => ({
    id: s.id,
    label: s.label,
    enabled: s.enabled ?? true,
    modifiers: {
      ctrl: Boolean(s.modifiers?.ctrl),
      opt: Boolean(s.modifiers?.opt),
      shift: Boolean(s.modifiers?.shift),
      cmd: Boolean(s.modifiers?.cmd),
    },
    key: s.key,
    action: { ...s.action },
  }));
}

export const DEFAULT_MOUSE_DRAG_GESTURES: MouseDragGesture[] = [
  {
    id: "gesture-button4",
    enabled: true,
    button: "button4",
    modifiers: { ctrl: false, opt: false, shift: false, cmd: false },
    axes: "both",
    invertHorizontal: false,
    invertVertical: false,
  },
  {
    id: "gesture-ctrl-right",
    enabled: true,
    button: "right",
    modifiers: { ctrl: true, opt: false, shift: false, cmd: false },
    axes: "both",
    invertHorizontal: false,
    invertVertical: false,
  },
];

function cloneMouseDragGestures(list: MouseDragGesture[]): MouseDragGesture[] {
  return list.map((g) => ({
    id: g.id,
    enabled: g.enabled ?? true,
    button: g.button,
    modifiers: {
      ctrl: Boolean(g.modifiers?.ctrl),
      opt: Boolean(g.modifiers?.opt),
      shift: Boolean(g.modifiers?.shift),
      cmd: Boolean(g.modifiers?.cmd),
    },
    axes: g.axes === "horizontal" || g.axes === "vertical" ? g.axes : "both",
    invertHorizontal: Boolean(g.invertHorizontal),
    invertVertical: Boolean(g.invertVertical),
  }));
}

export const DEFAULT_CONFIG: EngineConfig = {
  masterEnabled: true,
  window: {
    enabled: true,
    snapEnabled: true,
    switcherEnabled: false,
    dockPreviewEnabled: false,
    shortcutsEnabled: true,
    shortcuts: cloneWindowShortcuts(DEFAULT_WINDOW_SHORTCUTS),
    moveEnabled: true,
    resizeEnabled: true,
    triggerMode: "drag",
    moveModifiers: { ctrl: true, cmd: true, opt: false, shift: false },
    resizeModifiers: { ctrl: true, cmd: true, opt: false, shift: true },
    focusOnAction: true,
    ignoreFullscreen: true,
    disableEnhancedUi: true,
    escToCancel: true,
    excludedApps: [],
  },
  mouse: {
    enabled: true,
    controlRightGestures: true,
    dragGestures: cloneMouseDragGestures(DEFAULT_MOUSE_DRAG_GESTURES),
    reverseVertical: true,
    reverseHorizontal: false,
    smoothScroll: true,
    smoothPreset: "balanced",
    scrollSpeed: 2.0,
    scrollDurationMs: 250,
    scrollAcceleration: 1.45,
    shiftHorizontalScroll: true,
    optionPreciseScroll: true,
    disablePointerAcceleration: false,
    pointerSpeed: 1.0,
    button4Action: "back",
    button5Action: "forward",
    middleButtonAction: "default",
    debounceEnabled: false,
    debounceMs: 40,
    excludedApps: [],
  },
  launcher: {
    enabled: true,
    leaderKey: "space",
    keepTapBehavior: true,
    holdDelayMs: 170,
    rolloverGraceMs: 130,
    typingCooldownMs: 240,
    repeatSpaceWithShift: true,
    allowSpaceMousePan: true,
    showHud: true,
    hudDelayMs: 220,
    bindings: cloneBindings(DEFAULT_LAUNCHER_BINDINGS),
    excludedApps: [],
  },
};

export const INITIAL_STATUS: EngineStatus = {
  accessibilityTrusted: false,
  inputMonitoringGranted: false,
  screenCaptureGranted: false,
  tapRunning: false,
  masterEnabled: true,
  windowActive: false,
  mouseActive: false,
  launcherActive: false,
  systemDragGestureEnabled: false,
  pointerAccelOverridden: false,
  windowActionsCount: 0,
  smoothScrollFrames: 0,
  debouncedClicks: 0,
  buttonRemapsCount: 0,
  launcherTriggersCount: 0,
  lastError: null,
};

export const INITIAL_HUD_STATE: LauncherHudState = {
  visible: false,
  leaderHeld: false,
  activeGroupPath: [],
  breadcrumb: [],
  lastTriggeredKey: null,
  lastTriggeredLabel: null,
  triggerSeq: 0,
};

export const activeSection = signal<NavSection>("overview");
export const config = signal<EngineConfig>(structuredCloneConfig(DEFAULT_CONFIG));
export const status = signal<EngineStatus>(INITIAL_STATUS);
export const hudState = signal<LauncherHudState>(INITIAL_HUD_STATE);
export const hudPreviewOpen = signal(false);
export const hudPreviewGroupPath = signal<string[]>([]);
export const targetIcons = signal<Record<string, string>>({});
export const runningApps = signal<RunningAppInfo[]>([]);

function structuredCloneConfig(src: EngineConfig): EngineConfig {
  return JSON.parse(JSON.stringify(src)) as EngineConfig;
}

function normalizeStatus(raw: Partial<EngineStatus> | null, fallback: EngineStatus): EngineStatus {
  if (!raw || typeof raw !== "object") return fallback;
  const accessibilityTrusted = Boolean(raw.accessibilityTrusted ?? fallback.accessibilityTrusted);
  const inputMonitoringGranted = Boolean(
    raw.inputMonitoringGranted ?? fallback.inputMonitoringGranted,
  );
  const tapRunning = Boolean(raw.tapRunning ?? fallback.tapRunning);
  const masterEnabled = Boolean(raw.masterEnabled ?? fallback.masterEnabled);
  const ready = masterEnabled && accessibilityTrusted && tapRunning;
  return {
    accessibilityTrusted,
    inputMonitoringGranted,
    screenCaptureGranted: raw.screenCaptureGranted === true,
    tapRunning,
    masterEnabled,
    windowActive: ready && Boolean(raw.windowActive),
    mouseActive: ready && Boolean(raw.mouseActive),
    launcherActive: ready && Boolean(raw.launcherActive),
    systemDragGestureEnabled: Boolean(
      raw.systemDragGestureEnabled ?? fallback.systemDragGestureEnabled,
    ),
    pointerAccelOverridden: Boolean(raw.pointerAccelOverridden ?? fallback.pointerAccelOverridden),
    windowActionsCount: Number(raw.windowActionsCount ?? fallback.windowActionsCount),
    smoothScrollFrames: Number(raw.smoothScrollFrames ?? fallback.smoothScrollFrames),
    debouncedClicks: Number(raw.debouncedClicks ?? fallback.debouncedClicks),
    buttonRemapsCount: Number(raw.buttonRemapsCount ?? fallback.buttonRemapsCount),
    launcherTriggersCount: Number(raw.launcherTriggersCount ?? fallback.launcherTriggersCount),
    lastError: raw.lastError ?? null,
  };
}

function normalizeHudState(
  raw: Partial<LauncherHudState> | null,
  fallback: LauncherHudState,
): LauncherHudState {
  if (!raw || typeof raw !== "object") return fallback;
  return {
    visible: Boolean(raw.visible ?? fallback.visible),
    leaderHeld: Boolean(raw.leaderHeld ?? fallback.leaderHeld),
    activeGroupPath: Array.isArray(raw.activeGroupPath) ? [...raw.activeGroupPath] : [],
    breadcrumb: Array.isArray(raw.breadcrumb) ? [...raw.breadcrumb] : [],
    lastTriggeredKey: raw.lastTriggeredKey ?? null,
    lastTriggeredLabel: raw.lastTriggeredLabel ?? null,
    triggerSeq: Number(raw.triggerSeq ?? fallback.triggerSeq),
  };
}

function stringArrayEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isUnmodifiedLegacyDefaultBindings(list: LauncherBinding[]): boolean {
  // Exact legacy v1 flat factory defaults (S Safari, F Finder, T Terminal, N Notes, D Downloads)
  if (list.length === 5) {
    const v1: readonly [string, string, LauncherActionType, string][] = [
      ["bind-s", "S", "app", "com.apple.Safari"],
      ["bind-f", "F", "app", "com.apple.finder"],
      ["bind-t", "T", "app", "com.apple.Terminal"],
      ["bind-n", "N", "app", "com.apple.Notes"],
      ["bind-d", "D", "folder", "~/Downloads"],
    ];
    const matchesV1 = v1.every(([id, key, actionType, target], idx) => {
      const b = list[idx];
      return (
        b.id === id &&
        b.key.toUpperCase() === key &&
        b.actionType === actionType &&
        b.target === target &&
        b.enabled &&
        (!b.children || b.children.length === 0)
      );
    });
    if (matchesV1) return true;
  }

  // Exact v2 4-item factory defaults before WeChat & Chrome were added
  if (list.length === 4) {
    const v2Ids = ["bind-s", "bind-f", "bind-t", "bind-n"];
    const v2Keys = ["S", "F", "T", "N"];
    const fGroup = list[1];
    const fChildIds = (fGroup?.children ?? []).map((c) => c.id);
    if (
      list.every((b, idx) => b.id === v2Ids[idx] && b.key.toUpperCase() === v2Keys[idx] && b.enabled) &&
      fGroup.actionType === "group" &&
      stringArrayEqual(fChildIds, ["bind-f-finder", "bind-f-downloads", "bind-f-apps", "bind-f-desktop"])
    ) {
      return true;
    }
  }

  return false;
}

function mergeConfig(raw: Partial<EngineConfig> | null): EngineConfig {
  if (!raw) return structuredCloneConfig(DEFAULT_CONFIG);
  const windowPrefs: Partial<WindowConfig> & { resizeMode?: string; resizeMouseButton?: string } =
    { ...raw.window };
  delete windowPrefs.resizeMode;
  delete windowPrefs.resizeMouseButton;
  const launcherPrefs: Partial<LauncherConfig> & { alreadyFrontAction?: string } = {
    ...raw.launcher,
  };
  delete launcherPrefs.alreadyFrontAction;
  const loadedBindings = Array.isArray(raw.launcher?.bindings)
    ? cloneBindings(raw.launcher.bindings)
    : cloneBindings(DEFAULT_LAUNCHER_BINDINGS);
  const bindings = isUnmodifiedLegacyDefaultBindings(loadedBindings)
    ? cloneBindings(DEFAULT_LAUNCHER_BINDINGS)
    : loadedBindings;

  const loadedDragGestures = Array.isArray(raw.mouse?.dragGestures)
    ? cloneMouseDragGestures(raw.mouse.dragGestures)
    : cloneMouseDragGestures(DEFAULT_MOUSE_DRAG_GESTURES).map((g) =>
        g.id === "gesture-ctrl-right"
          ? { ...g, enabled: raw.mouse?.controlRightGestures ?? true }
          : g,
      );

  return {
    masterEnabled: raw.masterEnabled ?? DEFAULT_CONFIG.masterEnabled,
    window: {
      ...DEFAULT_CONFIG.window,
      ...windowPrefs,
      switcherEnabled: windowPrefs.switcherEnabled === true,
      dockPreviewEnabled: windowPrefs.dockPreviewEnabled === true,
      shortcutsEnabled: raw.window?.shortcutsEnabled ?? DEFAULT_CONFIG.window.shortcutsEnabled,
      shortcuts: Array.isArray(raw.window?.shortcuts)
        ? cloneWindowShortcuts(raw.window.shortcuts)
        : cloneWindowShortcuts(DEFAULT_WINDOW_SHORTCUTS),
      moveModifiers: {
        ...DEFAULT_CONFIG.window.moveModifiers,
        ...(raw.window?.moveModifiers ?? {}),
      },
      resizeModifiers: {
        ...DEFAULT_CONFIG.window.resizeModifiers,
        ...(raw.window?.resizeModifiers ?? {}),
      },
      excludedApps: Array.isArray(raw.window?.excludedApps) ? [...raw.window.excludedApps] : [],
    },
    mouse: {
      ...DEFAULT_CONFIG.mouse,
      ...(raw.mouse ?? {}),
      controlRightGestures: loadedDragGestures.some((g) => g.enabled),
      dragGestures: loadedDragGestures,
      excludedApps: Array.isArray(raw.mouse?.excludedApps) ? [...raw.mouse.excludedApps] : [],
    },
    launcher: {
      ...DEFAULT_CONFIG.launcher,
      ...launcherPrefs,
      typingCooldownMs:
        raw.launcher?.typingCooldownMs === 115
          ? DEFAULT_CONFIG.launcher.typingCooldownMs
          : (raw.launcher?.typingCooldownMs ?? DEFAULT_CONFIG.launcher.typingCooldownMs),
      bindings,
      excludedApps: Array.isArray(raw.launcher?.excludedApps)
        ? [...raw.launcher.excludedApps]
        : [],
    },
  };
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function iconCacheKey(binding: Pick<LauncherBinding, "actionType" | "target">): string {
  return `${binding.actionType}:${binding.target.trim()}`;
}

export function getTargetIconUri(
  binding: Pick<LauncherBinding, "actionType" | "target">,
): string | null {
  if (binding.actionType === "group") return null;
  const key = iconCacheKey(binding);
  return targetIcons()[key] ?? null;
}

export function refreshTargetIcons(bindings?: LauncherBinding[]): void {
  const source = bindings ?? config().launcher.bindings;
  const existing = targetIcons();
  const pendingMap = new Map<string, { cacheKey: string; actionType: string; target: string }>();

  const collect = (list: LauncherBinding[]): void => {
    for (const item of list) {
      if (item.actionType === "group") {
        if (Array.isArray(item.children) && item.children.length > 0) {
          collect(item.children);
        }
        continue;
      }
      const trimmedTarget = item.target.trim();
      const cacheKey = `${item.actionType}:${trimmedTarget}`;
      if (!existing[cacheKey] && !pendingMap.has(cacheKey)) {
        pendingMap.set(cacheKey, {
          cacheKey,
          actionType: item.actionType,
          target: trimmedTarget,
        });
      }
    }
  };

  collect(source);
  if (pendingMap.size === 0) return;

  try {
    if (typeof BetterMacEngine.getTargetIconsJson !== "function") return;
    const raw = BetterMacEngine.getTargetIconsJson(JSON.stringify(Array.from(pendingMap.values())));
    const resolved = safeParseJson<Record<string, string>>(raw, {});
    const entries = Object.entries(resolved).filter(
      ([, uri]) => typeof uri === "string" && uri.startsWith("data:image/"),
    );
    if (entries.length > 0) {
      targetIcons.set({
        ...targetIcons(),
        ...Object.fromEntries(entries),
      });
    }
  } catch (err) {
    console.warn("BetterMac getTargetIconsJson failed:", err);
  }
}

function statusEqual(a: EngineStatus, b: EngineStatus): boolean {
  return (
    a.accessibilityTrusted === b.accessibilityTrusted &&
    a.inputMonitoringGranted === b.inputMonitoringGranted &&
    a.screenCaptureGranted === b.screenCaptureGranted &&
    a.tapRunning === b.tapRunning &&
    a.masterEnabled === b.masterEnabled &&
    a.windowActive === b.windowActive &&
    a.mouseActive === b.mouseActive &&
    a.launcherActive === b.launcherActive &&
    a.systemDragGestureEnabled === b.systemDragGestureEnabled &&
    a.pointerAccelOverridden === b.pointerAccelOverridden &&
    a.windowActionsCount === b.windowActionsCount &&
    a.smoothScrollFrames === b.smoothScrollFrames &&
    a.debouncedClicks === b.debouncedClicks &&
    a.buttonRemapsCount === b.buttonRemapsCount &&
    a.launcherTriggersCount === b.launcherTriggersCount &&
    a.lastError === b.lastError
  );
}

function setStatusIfChanged(next: EngineStatus): void {
  if (!statusEqual(status(), next)) {
    status.set(next);
  }
}

const engineReadySignal = computed(() => {
  const st = status();
  return st.accessibilityTrusted && st.tapRunning;
});

export function isEngineReady(): boolean {
  return engineReadySignal();
}

export function getModuleRuntimeState(
  module: "window" | "mouse" | "launcher",
): ModuleRuntimeState {
  const cfg = config();
  if (!cfg.masterEnabled || !cfg[module].enabled) {
    return "off";
  }
  const st = status();
  if (st.accessibilityTrusted && st.tapRunning) {
    return "active";
  }
  return "needsAuth";
}

export function pushConfigToNative(next: EngineConfig): void {
  const json = JSON.stringify(next);
  try {
    const statusJson = BetterMacEngine.applyConfigJson(json);
    setStatusIfChanged(
      normalizeStatus(safeParseJson<Partial<EngineStatus> | null>(statusJson, null), status()),
    );
  } catch (err) {
    console.warn("BetterMac applyConfig failed:", err);
  }
  Storage.setItem(STORAGE_KEY, json).catch((err) => {
    console.warn("BetterMac save storage failed:", err);
  });
}

export function commitConfig(updater: (prev: EngineConfig) => EngineConfig): void {
  const next = updater(config());
  config.set(next);
  pushConfigToNative(next);
}

export function setMasterEnabled(enabled: boolean): void {
  commitConfig((prev) => ({ ...prev, masterEnabled: enabled }));
}

export function updateWindowConfig(patch: Partial<WindowConfig>): void {
  commitConfig((prev) => {
    const nextWindow: WindowConfig = { ...prev.window, ...patch };
    if (
      patch.triggerMode === "hover" &&
      modifiersEqual(nextWindow.moveModifiers, nextWindow.resizeModifiers)
    ) {
      nextWindow.resizeModifiers = {
        ...nextWindow.moveModifiers,
        shift: !nextWindow.moveModifiers.shift,
      };
    }
    return { ...prev, window: nextWindow };
  });
}

export function upsertWindowShortcut(shortcut: WindowShortcut): void {
  commitConfig((prev) => {
    const list = prev.window.shortcuts;
    const idx = list.findIndex((s) => s.id === shortcut.id);
    const nextList =
      idx >= 0 ? list.map((s, i) => (i === idx ? shortcut : s)) : [...list, shortcut];
    return {
      ...prev,
      window: {
        ...prev.window,
        shortcuts: nextList,
      },
    };
  });
}

export function toggleWindowShortcut(id: string, enabled: boolean): void {
  commitConfig((prev) => ({
    ...prev,
    window: {
      ...prev.window,
      shortcuts: prev.window.shortcuts.map((s) => (s.id === id ? { ...s, enabled } : s)),
    },
  }));
}

export function removeWindowShortcut(id: string): void {
  commitConfig((prev) => ({
    ...prev,
    window: {
      ...prev.window,
      shortcuts: prev.window.shortcuts.filter((s) => s.id !== id),
    },
  }));
}

export function setShortcutRecording(recording: boolean): void {
  try {
    if (typeof BetterMacEngine.setShortcutRecording === "function") {
      BetterMacEngine.setShortcutRecording(recording);
    }
  } catch (err) {
    console.warn("BetterMac setShortcutRecording failed:", err);
  }
}

export function updateMouseConfig(patch: Partial<MouseConfig>): void {
  commitConfig((prev) => ({
    ...prev,
    mouse: { ...prev.mouse, ...patch },
  }));
}

export function upsertMouseDragGesture(gesture: MouseDragGesture): void {
  commitConfig((prev) => {
    const list = prev.mouse.dragGestures;
    const idx = list.findIndex((g) => g.id === gesture.id);
    const nextList =
      idx >= 0 ? list.map((g, i) => (i === idx ? gesture : g)) : [...list, gesture];
    return {
      ...prev,
      mouse: {
        ...prev.mouse,
        dragGestures: nextList,
        controlRightGestures: nextList.some((g) => g.enabled),
      },
    };
  });
}

export function toggleMouseDragGesture(id: string, enabled: boolean): void {
  commitConfig((prev) => {
    const nextList = prev.mouse.dragGestures.map((g) => (g.id === id ? { ...g, enabled } : g));
    return {
      ...prev,
      mouse: {
        ...prev.mouse,
        dragGestures: nextList,
        controlRightGestures: nextList.some((g) => g.enabled),
      },
    };
  });
}

export function removeMouseDragGesture(id: string): void {
  commitConfig((prev) => {
    const nextList = prev.mouse.dragGestures.filter((g) => g.id !== id);
    return {
      ...prev,
      mouse: {
        ...prev.mouse,
        dragGestures: nextList,
        controlRightGestures: nextList.some((g) => g.enabled),
      },
    };
  });
}

export function updateLauncherConfig(patch: Partial<LauncherConfig>): void {
  commitConfig((prev) => ({
    ...prev,
    launcher: { ...prev.launcher, ...patch },
  }));
  if (patch.bindings) {
    refreshTargetIcons(patch.bindings);
  }
}

function sanitizeBinding(binding: LauncherBinding): LauncherBinding | null {
  const normalizedKey = binding.key.trim().toUpperCase().slice(0, 1);
  if (!normalizedKey) return null;
  const trimmedTarget = binding.actionType === "group" ? "" : binding.target.trim();
  const clean: LauncherBinding = {
    id: binding.id,
    key: normalizedKey,
    label: binding.label.trim() || trimmedTarget || normalizedKey,
    actionType: binding.actionType,
    target: trimmedTarget,
    enabled: binding.enabled,
  };
  if (binding.actionType === "group") {
    clean.children = Array.isArray(binding.children) ? cloneBindings(binding.children) : [];
  }
  return clean;
}

function upsertInBindingList(list: LauncherBinding[], clean: LauncherBinding): LauncherBinding[] {
  const idx = list.findIndex((b) => b.id === clean.id);
  if (idx >= 0) {
    return list.map((b, i) => (i === idx ? clean : b));
  }
  return [...list.filter((b) => b.key.toUpperCase() !== clean.key), clean];
}

function mapGroupChildrenRecursive(
  list: LauncherBinding[],
  parentId: string,
  updater: (children: LauncherBinding[]) => LauncherBinding[],
): LauncherBinding[] {
  return list.map((item) => {
    if (item.id === parentId) {
      const currentChildren = Array.isArray(item.children) ? item.children : [];
      return {
        ...item,
        actionType: "group",
        target: "",
        children: updater(currentChildren),
      };
    }
    if (Array.isArray(item.children) && item.children.length > 0) {
      return {
        ...item,
        children: mapGroupChildrenRecursive(item.children, parentId, updater),
      };
    }
    return item;
  });
}

export function upsertLauncherBinding(binding: LauncherBinding): void {
  const clean = sanitizeBinding(binding);
  if (!clean) return;
  commitConfig((prev) => {
    const nextList = upsertInBindingList(prev.launcher.bindings, clean);
    return {
      ...prev,
      launcher: {
        ...prev.launcher,
        bindings: nextList,
      },
    };
  });
  refreshTargetIcons();
}

export function toggleLauncherBinding(id: string, enabled: boolean): void {
  commitConfig((prev) => ({
    ...prev,
    launcher: {
      ...prev.launcher,
      bindings: prev.launcher.bindings.map((b) => (b.id === id ? { ...b, enabled } : b)),
    },
  }));
}

export function removeLauncherBinding(id: string): void {
  commitConfig((prev) => ({
    ...prev,
    launcher: {
      ...prev.launcher,
      bindings: prev.launcher.bindings.filter((b) => b.id !== id),
    },
  }));
  if (hudPreviewGroupPath().includes(id)) {
    hudPreviewGroupPath.set([]);
  }
}

export function upsertLauncherChildBinding(parentId: string, child: LauncherBinding): void {
  const clean = sanitizeBinding(child);
  if (!clean) return;
  commitConfig((prev) => ({
    ...prev,
    launcher: {
      ...prev.launcher,
      bindings: mapGroupChildrenRecursive(prev.launcher.bindings, parentId, (children) =>
        upsertInBindingList(children, clean),
      ),
    },
  }));
  refreshTargetIcons();
}

export function toggleLauncherChildBinding(
  parentId: string,
  childId: string,
  enabled: boolean,
): void {
  commitConfig((prev) => ({
    ...prev,
    launcher: {
      ...prev.launcher,
      bindings: mapGroupChildrenRecursive(prev.launcher.bindings, parentId, (children) =>
        children.map((c) => (c.id === childId ? { ...c, enabled } : c)),
      ),
    },
  }));
}

export function removeLauncherChildBinding(parentId: string, childId: string): void {
  commitConfig((prev) => ({
    ...prev,
    launcher: {
      ...prev.launcher,
      bindings: mapGroupChildrenRecursive(prev.launcher.bindings, parentId, (children) =>
        children.filter((c) => c.id !== childId),
      ),
    },
  }));
  if (hudPreviewGroupPath().includes(childId)) {
    hudPreviewGroupPath.set(hudPreviewGroupPath().filter((id) => id !== childId));
  }
}

export function testLauncherBinding(binding: LauncherBinding): void {
  if (binding.actionType === "group") return;
  try {
    BetterMacEngine.triggerLauncherBindingJson(JSON.stringify(binding));
  } catch (err) {
    console.warn("BetterMac triggerLauncherBinding failed:", err);
  }
}

export function applySmoothPreset(preset: SmoothPreset): void {
  if (preset === "crisp") {
    updateMouseConfig({
      smoothPreset: preset,
      scrollSpeed: 1.75,
      scrollDurationMs: 160,
      scrollAcceleration: 1.25,
    });
  } else if (preset === "balanced") {
    updateMouseConfig({
      smoothPreset: preset,
      scrollSpeed: 2.0,
      scrollDurationMs: 250,
      scrollAcceleration: 1.45,
    });
  } else if (preset === "silky") {
    updateMouseConfig({
      smoothPreset: preset,
      scrollSpeed: 2.3,
      scrollDurationMs: 360,
      scrollAcceleration: 1.75,
    });
  } else {
    updateMouseConfig({ smoothPreset: "custom" });
  }
}

export function toggleExcludedApp(scope: "window" | "mouse" | "launcher", bundleId: string): void {
  commitConfig((prev) => {
    const list = prev[scope].excludedApps;
    const exists = list.includes(bundleId);
    const nextList = exists ? list.filter((id) => id !== bundleId) : [...list, bundleId];
    return {
      ...prev,
      [scope]: {
        ...prev[scope],
        excludedApps: nextList,
      },
    };
  });
}

export function resetAllConfig(): void {
  const fresh = structuredCloneConfig(DEFAULT_CONFIG);
  config.set(fresh);
  hudPreviewGroupPath.set([]);
  pushConfigToNative(fresh);
  refreshTargetIcons(fresh.launcher.bindings);
}

export function refreshStatus(): void {
  try {
    const raw = BetterMacEngine.getStatusJson();
    setStatusIfChanged(
      normalizeStatus(safeParseJson<Partial<EngineStatus> | null>(raw, null), status()),
    );
  } catch (err) {
    console.warn("BetterMac getStatus failed:", err);
  }
}

let lastPolledHudVersion = -1;

export function getLastPolledHudVersion(): number {
  return lastPolledHudVersion;
}

export function syncHudStateFromNative(version?: number): void {
  try {
    if (typeof version === "number") {
      lastPolledHudVersion = version;
    }
    const raw = BetterMacEngine.getHudStateJson();
    const cur = hudState();
    const next = normalizeHudState(safeParseJson<Partial<LauncherHudState> | null>(raw, null), cur);
    if (
      next.visible !== cur.visible ||
      next.leaderHeld !== cur.leaderHeld ||
      next.triggerSeq !== cur.triggerSeq ||
      !stringArrayEqual(next.activeGroupPath, cur.activeGroupPath) ||
      !stringArrayEqual(next.breadcrumb, cur.breadcrumb)
    ) {
      hudState.set(next);
    }
  } catch {
    // Ignore in headless / mock environments when unconfigured.
  }
}

export function pollHudState(): void {
  try {
    if (typeof BetterMacEngine.getHudVersion === "function") {
      const ver = BetterMacEngine.getHudVersion();
      if (ver === lastPolledHudVersion) {
        return;
      }
      syncHudStateFromNative(ver);
      return;
    }
    syncHudStateFromNative();
  } catch {
    // Ignore in headless / mock environments when unconfigured.
  }
}

export function refreshRunningApps(): void {
  try {
    const raw = BetterMacEngine.getRunningAppsJson();
    runningApps.set(safeParseJson<RunningAppInfo[]>(raw, []));
  } catch {
    runningApps.set([]);
  }
}

export async function pickApplication(): Promise<RunningAppInfo | null> {
  return JSON.parse(await BetterMacEngine.pickApplicationJson());
}

export function requestAccessibilityPermission(): void {
  try {
    BetterMacEngine.requestAccessibility();
    refreshStatus();
  } catch (err) {
    console.warn("BetterMac requestAccessibility failed:", err);
  }
}

export function openAccessibilitySettings(): void {
  try {
    BetterMacEngine.openAccessibilitySettings();
  } catch (err) {
    console.warn("BetterMac openAccessibilitySettings failed:", err);
  }
}

export function requestInputMonitoringPermission(): void {
  try {
    if (typeof BetterMacEngine.requestInputMonitoring === "function") {
      BetterMacEngine.requestInputMonitoring();
    }
    refreshStatus();
  } catch (err) {
    console.warn("BetterMac requestInputMonitoring failed:", err);
  }
}

export function requestScreenCapturePermission(): void {
  try {
    BetterMacEngine.requestScreenCapture();
    refreshStatus();
  } catch (err) {
    console.warn("BetterMac requestScreenCapture failed:", err);
  }
}

export function openInputMonitoringSettings(): void {
  try {
    if (typeof BetterMacEngine.openInputMonitoringSettings === "function") {
      BetterMacEngine.openInputMonitoringSettings();
    }
  } catch (err) {
    console.warn("BetterMac openInputMonitoringSettings failed:", err);
  }
}

export function disableSystemDragGesture(): void {
  try {
    BetterMacEngine.setSystemDragGesture(false);
    refreshStatus();
  } catch (err) {
    console.warn("BetterMac setSystemDragGesture failed:", err);
  }
}

export function setDockIconVisible(visible: boolean): void {
  try {
    if (typeof BetterMacEngine.setDockIconVisible === "function") {
      BetterMacEngine.setDockIconVisible(visible);
    }
  } catch (err) {
    console.warn("BetterMac setDockIconVisible failed:", err);
  }
}

let storeInitialized = false;

export async function initializeStore(): Promise<void> {
  if (storeInitialized) {
    refreshStatus();
    refreshTargetIcons();
    return;
  }
  storeInitialized = true;
  try {
    const saved = await Storage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = safeParseJson<Partial<EngineConfig> | null>(saved, null);
      const merged = mergeConfig(parsed);
      config.set(merged);
      const serialized = JSON.stringify(merged);
      if (serialized !== saved) {
        Storage.setItem(STORAGE_KEY, serialized).catch(() => {});
      }
      pushConfigToNative(merged);
    } else {
      pushConfigToNative(config());
    }
  } catch {
    pushConfigToNative(config());
  }
  refreshRunningApps();
  refreshTargetIcons();
}

export function modifiersEqual(a: ModifierMask, b: ModifierMask): boolean {
  return a.ctrl === b.ctrl && a.cmd === b.cmd && a.opt === b.opt && a.shift === b.shift;
}

export function formatModifiers(mask: ModifierMask, emptyLabel?: string): string {
  const parts: string[] = [];
  if (mask.ctrl) parts.push("⌃");
  if (mask.opt) parts.push("⌥");
  if (mask.shift) parts.push("⇧");
  if (mask.cmd) parts.push("⌘");
  return parts.length > 0 ? parts.join(" + ") : (emptyLabel ?? t("common.notSet"));
}

export function formatMouseGestureButton(button: MouseGestureButton): string {
  switch (button) {
    case "button4":
      return t("mouse.gestures.button4");
    case "button5":
      return t("mouse.gestures.button5");
    case "middle":
      return t("mouse.gestures.middle");
    case "right":
      return t("mouse.gestures.right");
  }
}

export function formatMouseGestureTrigger(
  modifiers: ModifierMask,
  button: MouseGestureButton,
): string {
  const parts: string[] = [];
  if (modifiers.ctrl) parts.push("⌃");
  if (modifiers.opt) parts.push("⌥");
  if (modifiers.shift) parts.push("⇧");
  if (modifiers.cmd) parts.push("⌘");
  parts.push(formatMouseGestureButton(button));
  return parts.join(" + ");
}

export function formatGestureAxes(axes: GestureAxes): string {
  switch (axes) {
    case "both":
      return t("mouse.gestures.axesBoth");
    case "horizontal":
      return t("mouse.gestures.axesHorizontal");
    case "vertical":
      return t("mouse.gestures.axesVertical");
  }
}

export function mouseGestureTriggerEqual(
  a: { modifiers: ModifierMask; button: MouseGestureButton },
  b: { modifiers: ModifierMask; button: MouseGestureButton },
): boolean {
  return a.button === b.button && modifiersEqual(a.modifiers, b.modifiers);
}

const SHORTCUT_KEY_DISPLAY: Record<string, string> = {
  Left: "←",
  Right: "→",
  Up: "↑",
  Down: "↓",
  Return: "↩",
  Space: "Space",
  Tab: "⇥",
  Backspace: "⌫",
  Slash: "/",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  LeftBracket: "[",
  RightBracket: "]",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Grave: "`",
};

export function formatShortcutKey(key: string): string {
  return SHORTCUT_KEY_DISPLAY[key] ?? key.toUpperCase();
}

export function formatWindowShortcut(modifiers: ModifierMask, key: string): string {
  const parts: string[] = [];
  if (modifiers.ctrl) parts.push("⌃");
  if (modifiers.opt) parts.push("⌥");
  if (modifiers.shift) parts.push("⇧");
  if (modifiers.cmd) parts.push("⌘");
  if (key) parts.push(formatShortcutKey(key));
  return parts.join("");
}

export function shortcutChordEqual(
  a: { modifiers: ModifierMask; key: string },
  b: { modifiers: ModifierMask; key: string },
): boolean {
  return (
    modifiersEqual(a.modifiers, b.modifiers) &&
    a.key.toLowerCase() === b.key.toLowerCase()
  );
}

export function formatLeaderKey(kind: LeaderKeyKind): string {
  switch (kind) {
    case "space":
      return t("launcher.leaderSpace");
    case "capsLock":
      return t("launcher.leaderCapsLock");
    case "rightOption":
      return t("launcher.leaderRightOption");
    case "rightCommand":
      return t("launcher.leaderRightCommand");
  }
}

export function getMouseButtonActionOptions(): { value: MouseButtonAction; label: string }[] {
  return [
    { value: "default", label: t("mouse.actionDefault") },
    { value: "back", label: t("mouse.actionBack") },
    { value: "forward", label: t("mouse.actionForward") },
    { value: "missionControl", label: t("mouse.actionMissionControl") },
    { value: "spaceLeft", label: t("mouse.actionSpaceLeft") },
    { value: "spaceRight", label: t("mouse.actionSpaceRight") },
    { value: "appExpose", label: t("mouse.actionAppExpose") },
    { value: "showDesktop", label: t("mouse.actionShowDesktop") },
    { value: "disabled", label: t("mouse.actionDisabled") },
  ];
}

export function getLauncherTypeLabels(): Record<LauncherActionType, string> {
  return {
    app: t("launcher.typeApp"),
    url: t("launcher.typeUrl"),
    folder: t("launcher.typeFolder"),
    command: t("launcher.typeCommand"),
    group: t("launcher.typeGroup"),
  };
}
