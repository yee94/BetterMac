import { t } from "nsh/i18n";
import { SUPPORTED_LOCALES } from "./registry";

type DefaultLabelKey =
  | "defaults.bindingFinderGroup"
  | "defaults.bindingFinder"
  | "defaults.bindingDownloads"
  | "defaults.bindingApplications"
  | "defaults.bindingDesktop"
  | "defaults.bindingTerminal"
  | "defaults.bindingWeChat"
  | "defaults.bindingNotes"
  | "defaults.shortcutLeftHalf"
  | "defaults.shortcutRightHalf"
  | "defaults.shortcutTopHalf"
  | "defaults.shortcutBottomHalf"
  | "defaults.shortcutMaximize"
  | "defaults.shortcutCenter";

interface DefaultLabelEntry {
  readonly key: DefaultLabelKey;
  readonly legacyLabel: string;
}

const DEFAULT_BINDING_LABELS: Readonly<Record<string, DefaultLabelEntry>> = {
  "bind-f": { key: "defaults.bindingFinderGroup", legacyLabel: "访达与目录" },
  "bind-f-finder": { key: "defaults.bindingFinder", legacyLabel: "访达" },
  "bind-f-downloads": { key: "defaults.bindingDownloads", legacyLabel: "下载目录" },
  "bind-f-apps": { key: "defaults.bindingApplications", legacyLabel: "应用程序" },
  "bind-f-desktop": { key: "defaults.bindingDesktop", legacyLabel: "桌面" },
  "bind-t": { key: "defaults.bindingTerminal", legacyLabel: "终端" },
  "bind-w": { key: "defaults.bindingWeChat", legacyLabel: "微信" },
  "bind-n": { key: "defaults.bindingNotes", legacyLabel: "备忘录" },
};

const DEFAULT_SHORTCUT_LABELS: Readonly<Record<string, DefaultLabelEntry>> = {
  "win-left": { key: "defaults.shortcutLeftHalf", legacyLabel: "左半屏" },
  "win-right": { key: "defaults.shortcutRightHalf", legacyLabel: "右半屏" },
  "win-top": { key: "defaults.shortcutTopHalf", legacyLabel: "上半屏" },
  "win-bottom": { key: "defaults.shortcutBottomHalf", legacyLabel: "下半屏" },
  "win-full": { key: "defaults.shortcutMaximize", legacyLabel: "铺满屏幕" },
  "win-center": { key: "defaults.shortcutCenter", legacyLabel: "居中" },
  "shortcut-left-half": { key: "defaults.shortcutLeftHalf", legacyLabel: "左半屏" },
  "shortcut-right-half": { key: "defaults.shortcutRightHalf", legacyLabel: "右半屏" },
  "shortcut-top-half": { key: "defaults.shortcutTopHalf", legacyLabel: "上半屏" },
  "shortcut-bottom-half": { key: "defaults.shortcutBottomHalf", legacyLabel: "下半屏" },
  "shortcut-maximize": { key: "defaults.shortcutMaximize", legacyLabel: "铺满屏幕" },
  "shortcut-center": { key: "defaults.shortcutCenter", legacyLabel: "居中" },
};

function matchesFactoryDefault(label: string, entry: DefaultLabelEntry): boolean {
  const trimmed = label.trim();
  if (!trimmed || trimmed === entry.legacyLabel) return true;
  return SUPPORTED_LOCALES.some((loc) => t(entry.key, { locale: loc.code }) === trimmed);
}

export function displayBindingLabel(binding: { id: string; label: string }): string {
  const entry = DEFAULT_BINDING_LABELS[binding.id];
  if (!entry) return binding.label;
  return matchesFactoryDefault(binding.label, entry) ? t(entry.key) : binding.label;
}

export function displayShortcutLabel(shortcut: { id: string; label: string }): string {
  const entry = DEFAULT_SHORTCUT_LABELS[shortcut.id];
  if (!entry) return shortcut.label;
  return matchesFactoryDefault(shortcut.label, entry) ? t(entry.key) : shortcut.label;
}
