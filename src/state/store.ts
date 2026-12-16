import { signal, Storage } from "nsh";
import { BetterMacEngine } from "bettermac-native";

export interface ModifierMask {
  ctrl: boolean;
  cmd: boolean;
  opt: boolean;
  shift: boolean;
}

export type WindowTriggerMode = "drag" | "hover";
export type ResizeAnchorMode = "quadrants" | "bottomRight";
export type ResizeMouseButton = "right" | "middle";

export interface WindowConfig {
  enabled: boolean;
  moveEnabled: boolean;
  resizeEnabled: boolean;
  triggerMode: WindowTriggerMode;
  moveModifiers: ModifierMask;
  resizeModifiers: ModifierMask;
  resizeMouseButton: ResizeMouseButton;
  resizeMode: ResizeAnchorMode;
  focusOnAction: boolean;
  ignoreFullscreen: boolean;
  disableEnhancedUi: boolean;
  escToCancel: boolean;
  excludedApps: string[];
}

export type SmoothPreset = "crisp" | "balanced" | "silky" | "custom";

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
export type AlreadyFrontAction = "hide" | "keepFocus";
export type LauncherActionType = "app" | "url" | "folder" | "command";

export interface LauncherBinding {
  id: string;
  key: string;
  label: string;
  actionType: LauncherActionType;
  target: string;
  enabled: boolean;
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
  alreadyFrontAction: AlreadyFrontAction;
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
  lastTriggeredKey: string | null;
  lastTriggeredLabel: string | null;
  triggerSeq: number;
}

export interface RunningAppInfo {
  name: string;
  bundleId: string;
}

export type NavSection = "overview" | "window" | "mouse" | "launcher" | "general";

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
    label: "访达",
    actionType: "app",
    target: "com.apple.finder",
    enabled: true,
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
    id: "bind-n",
    key: "N",
    label: "备忘录",
    actionType: "app",
    target: "com.apple.Notes",
    enabled: true,
  },
  {
    id: "bind-d",
    key: "D",
    label: "下载目录",
    actionType: "folder",
    target: "~/Downloads",
    enabled: true,
  },
];

export const DEFAULT_CONFIG: EngineConfig = {
  masterEnabled: true,
  window: {
    enabled: true,
    moveEnabled: true,
    resizeEnabled: true,
    triggerMode: "drag",
    moveModifiers: { ctrl: true, cmd: true, opt: false, shift: false },
    resizeModifiers: { ctrl: true, cmd: true, opt: false, shift: false },
    resizeMouseButton: "right",
    resizeMode: "quadrants",
    focusOnAction: true,
    ignoreFullscreen: true,
    disableEnhancedUi: true,
    escToCancel: true,
    excludedApps: [],
  },
  mouse: {
    enabled: true,
    reverseVertical: true,
    reverseHorizontal: false,
    smoothScroll: true,
    smoothPreset: "balanced",
    scrollSpeed: 1.35,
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
    typingCooldownMs: 115,
    repeatSpaceWithShift: true,
    allowSpaceMousePan: true,
    alreadyFrontAction: "hide",
    showHud: true,
    hudDelayMs: 220,
    bindings: DEFAULT_LAUNCHER_BINDINGS.map((b) => ({ ...b })),
    excludedApps: [],
  },
};

export const INITIAL_STATUS: EngineStatus = {
  accessibilityTrusted: false,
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
  lastTriggeredKey: null,
  lastTriggeredLabel: null,
  triggerSeq: 0,
};

export const activeSection = signal<NavSection>("overview");
export const config = signal<EngineConfig>(structuredCloneConfig(DEFAULT_CONFIG));
export const status = signal<EngineStatus>(INITIAL_STATUS);
export const hudState = signal<LauncherHudState>(INITIAL_HUD_STATE);
export const hudPreviewOpen = signal(false);
export const runningApps = signal<RunningAppInfo[]>([]);
export const installedApps = signal<RunningAppInfo[]>([]);

function structuredCloneConfig(src: EngineConfig): EngineConfig {
  return JSON.parse(JSON.stringify(src)) as EngineConfig;
}

function mergeConfig(raw: Partial<EngineConfig> | null): EngineConfig {
  if (!raw) return structuredCloneConfig(DEFAULT_CONFIG);
  return {
    masterEnabled: raw.masterEnabled ?? DEFAULT_CONFIG.masterEnabled,
    window: {
      ...DEFAULT_CONFIG.window,
      ...(raw.window ?? {}),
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
      excludedApps: Array.isArray(raw.mouse?.excludedApps) ? [...raw.mouse.excludedApps] : [],
    },
    launcher: {
      ...DEFAULT_CONFIG.launcher,
      ...(raw.launcher ?? {}),
      bindings: Array.isArray(raw.launcher?.bindings)
        ? raw.launcher.bindings.map((b) => ({ ...b }))
        : DEFAULT_LAUNCHER_BINDINGS.map((b) => ({ ...b })),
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

export function pushConfigToNative(next: EngineConfig): void {
  const json = JSON.stringify(next);
  try {
    const statusJson = BetterMacEngine.applyConfigJson(json);
    status.set(safeParseJson<EngineStatus>(statusJson, status()));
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

export function updateMouseConfig(patch: Partial<MouseConfig>): void {
  commitConfig((prev) => ({
    ...prev,
    mouse: { ...prev.mouse, ...patch },
  }));
}

export function updateLauncherConfig(patch: Partial<LauncherConfig>): void {
  commitConfig((prev) => ({
    ...prev,
    launcher: { ...prev.launcher, ...patch },
  }));
}

export function upsertLauncherBinding(binding: LauncherBinding): void {
  const normalizedKey = binding.key.trim().toUpperCase().slice(0, 1);
  if (!normalizedKey) return;
  const clean: LauncherBinding = {
    ...binding,
    key: normalizedKey,
    label: binding.label.trim() || binding.target.trim() || normalizedKey,
    target: binding.target.trim(),
  };
  commitConfig((prev) => {
    const list = prev.launcher.bindings;
    const idx = list.findIndex((b) => b.id === clean.id);
    const nextList =
      idx >= 0
        ? list.map((b, i) => (i === idx ? clean : b))
        : [...list.filter((b) => b.key.toUpperCase() !== normalizedKey), clean];
    return {
      ...prev,
      launcher: {
        ...prev.launcher,
        bindings: nextList,
      },
    };
  });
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
}

export function testLauncherBinding(binding: LauncherBinding): void {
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
      scrollSpeed: 1.15,
      scrollDurationMs: 160,
      scrollAcceleration: 1.25,
    });
  } else if (preset === "balanced") {
    updateMouseConfig({
      smoothPreset: preset,
      scrollSpeed: 1.35,
      scrollDurationMs: 250,
      scrollAcceleration: 1.45,
    });
  } else if (preset === "silky") {
    updateMouseConfig({
      smoothPreset: preset,
      scrollSpeed: 1.55,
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
  pushConfigToNative(fresh);
}

export function refreshStatus(): void {
  try {
    const raw = BetterMacEngine.getStatusJson();
    status.set(safeParseJson<EngineStatus>(raw, status()));
  } catch (err) {
    console.warn("BetterMac getStatus failed:", err);
  }
}

export function pollHudState(): void {
  try {
    const raw = BetterMacEngine.getHudStateJson();
    const next = safeParseJson<LauncherHudState>(raw, hudState());
    const cur = hudState();
    if (
      next.visible !== cur.visible ||
      next.leaderHeld !== cur.leaderHeld ||
      next.triggerSeq !== cur.triggerSeq
    ) {
      hudState.set(next);
    }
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

export function refreshInstalledApps(): void {
  try {
    const raw = BetterMacEngine.getInstalledAppsJson();
    installedApps.set(safeParseJson<RunningAppInfo[]>(raw, []));
  } catch {
    installedApps.set([]);
  }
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

export function disableSystemDragGesture(): void {
  try {
    BetterMacEngine.setSystemDragGesture(false);
    refreshStatus();
  } catch (err) {
    console.warn("BetterMac setSystemDragGesture failed:", err);
  }
}

let storeInitialized = false;

export async function initializeStore(): Promise<void> {
  if (storeInitialized) {
    refreshStatus();
    return;
  }
  storeInitialized = true;
  try {
    const saved = await Storage.getItem(STORAGE_KEY);
    if (saved) {
      const merged = mergeConfig(safeParseJson<Partial<EngineConfig> | null>(saved, null));
      config.set(merged);
      pushConfigToNative(merged);
    } else {
      pushConfigToNative(config());
    }
  } catch {
    pushConfigToNative(config());
  }
  refreshRunningApps();
}

export function modifiersEqual(a: ModifierMask, b: ModifierMask): boolean {
  return a.ctrl === b.ctrl && a.cmd === b.cmd && a.opt === b.opt && a.shift === b.shift;
}

export function formatModifiers(mask: ModifierMask): string {
  const parts: string[] = [];
  if (mask.ctrl) parts.push("⌃");
  if (mask.opt) parts.push("⌥");
  if (mask.shift) parts.push("⇧");
  if (mask.cmd) parts.push("⌘");
  return parts.length > 0 ? parts.join(" + ") : "未设置";
}

export function formatLeaderKey(kind: LeaderKeyKind): string {
  switch (kind) {
    case "space":
      return "Space 空格";
    case "capsLock":
      return "Caps Lock";
    case "rightOption":
      return "右 Option ⌥";
    case "rightCommand":
      return "右 Command ⌘";
  }
}

export const BUTTON_ACTION_OPTIONS: { value: MouseButtonAction; label: string }[] = [
  { value: "default", label: "系统默认" },
  { value: "back", label: "通用后退 (⌘[)" },
  { value: "forward", label: "通用前进 (⌘])" },
  { value: "missionControl", label: "调度中心" },
  { value: "spaceLeft", label: "左侧桌面空间" },
  { value: "spaceRight", label: "右侧桌面空间" },
  { value: "appExpose", label: "应用窗口 Exposé" },
  { value: "showDesktop", label: "显示桌面" },
  { value: "disabled", label: "禁用此按键" },
];

export const ACTION_TYPE_LABELS: Record<LauncherActionType, string> = {
  app: "应用",
  url: "网页",
  folder: "目录",
  command: "命令",
};
