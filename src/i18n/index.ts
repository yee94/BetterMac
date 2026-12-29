import { computed, effect, locale, localeSettings, signal, Storage } from "nsh";
import { setLocale, t } from "nsh/i18n";
import { BetterMacEngine } from "bettermac-native";
import type { GlassSelectOption } from "../ui/GlassSelect";
import {
  getLocaleDescriptor,
  isLanguagePreference,
  type LanguagePreference,
  resolveSystemLocale,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "./registry";

export { t };
export {
  displayBindingLabel,
  displayShortcutLabel,
} from "./defaults";
export {
  FALLBACK_LOCALE,
  getLocaleDescriptor,
  isLanguagePreference,
  isSupportedLocale,
  type LanguagePreference,
  type LocaleDescriptor,
  matchLocaleTag,
  resolveLocaleTag,
  resolveSystemLocale,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "./registry";

export const LOCALE_STORAGE_KEY = "bettermac.locale.v1";

export interface NativeLocalizedStrings {
  pickerTitle: string;
  pickerButton: string;
  pickerFilterApps: string;
  invalidAppError: string;
  unsupportedAppPathPrefix: string;
  macOSOnlyError: string;
  waitingAccessibilityError: string;
  eventTapFailedError: string;
  previewMinimized: string;
  previewUntitledWindow: string;
  previewCloseWindow: string;
  previewMinimizeWindow: string;
}

const preferenceSignal = signal<LanguagePreference>("system");
let i18nInitialized = false;
let preferenceRevision = 0;
let lastSyncedNativeJson: string | null = null;

export function languagePreference(): LanguagePreference {
  return preferenceSignal();
}

export const resolvedLocale = computed<SupportedLocale>(() => {
  const pref = preferenceSignal();
  if (pref !== "system") return pref;
  return resolveSystemLocale(localeSettings().languages, locale());
});

export const updaterLocale = computed<string>(
  () => getLocaleDescriptor(resolvedLocale()).updaterLocale,
);

export function buildNativeLocalizedStrings(): NativeLocalizedStrings {
  return {
    pickerTitle: t("native.pickerTitle"),
    pickerButton: t("native.pickerButton"),
    pickerFilterApps: t("native.pickerFilterApps"),
    invalidAppError: t("native.invalidAppError"),
    unsupportedAppPathPrefix: t("native.unsupportedAppPathPrefix"),
    macOSOnlyError: t("native.macOSOnlyError"),
    waitingAccessibilityError: t("native.waitingAccessibilityError"),
    eventTapFailedError: t("native.eventTapFailedError"),
    previewMinimized: t("native.previewMinimized"),
    previewUntitledWindow: t("native.previewUntitledWindow"),
    previewCloseWindow: t("native.previewCloseWindow"),
    previewMinimizeWindow: t("native.previewMinimizeWindow"),
  };
}

export function syncNativeLocalizedStrings(): void {
  try {
    const engine = BetterMacEngine as { setLocalizedStringsJson?: (json: string) => void };
    if (typeof engine.setLocalizedStringsJson !== "function") return;
    const json = JSON.stringify(buildNativeLocalizedStrings());
    if (json === lastSyncedNativeJson) return;
    lastSyncedNativeJson = json;
    engine.setLocalizedStringsJson(json);
  } catch {
    // Safe no-op in headless or mocked environments.
  }
}

export function startNativeLocalizationSync(): void {
  effect(() => {
    resolvedLocale();
    syncNativeLocalizedStrings();
  });
}

export function setLanguagePreference(pref: LanguagePreference): void {
  if (!isLanguagePreference(pref)) return;
  preferenceRevision += 1;
  preferenceSignal.set(pref);
  setLocale(pref === "system" ? null : pref);
  Storage.setItem(LOCALE_STORAGE_KEY, pref).catch((err) => {
    console.warn("BetterMac save locale failed:", err);
  });
  syncNativeLocalizedStrings();
}

export async function initializeI18n(): Promise<void> {
  if (i18nInitialized) {
    syncNativeLocalizedStrings();
    return;
  }
  i18nInitialized = true;
  const revisionAtStart = preferenceRevision;
  try {
    const saved = await Storage.getItem(LOCALE_STORAGE_KEY);
    if (preferenceRevision !== revisionAtStart) {
      return;
    }
    if (saved && isLanguagePreference(saved)) {
      preferenceSignal.set(saved);
      setLocale(saved === "system" ? null : saved);
    } else {
      preferenceSignal.set("system");
      setLocale(null);
    }
  } catch {
    if (preferenceRevision === revisionAtStart) {
      preferenceSignal.set("system");
      setLocale(null);
    }
  }
  syncNativeLocalizedStrings();
}

export function getLanguageOptions(): GlassSelectOption<LanguagePreference>[] {
  return [
    { value: "system", label: t("general.languageSystem") },
    ...SUPPORTED_LOCALES.map((entry) => ({
      value: entry.code as LanguagePreference,
      label: entry.nativeName,
    })),
  ];
}
