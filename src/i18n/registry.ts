export type SupportedLocale = "en" | "zh" | "ja" | "ko" | "fr";

export type LanguagePreference = "system" | SupportedLocale;

export interface LocaleDescriptor {
  readonly code: SupportedLocale;
  readonly nativeName: string;
  readonly updaterLocale: string;
  readonly matchPrefixes: readonly string[];
}

export const FALLBACK_LOCALE: SupportedLocale = "en";

export const SUPPORTED_LOCALES: readonly LocaleDescriptor[] = [
  {
    code: "en",
    nativeName: "English",
    updaterLocale: "en-US",
    matchPrefixes: ["en"],
  },
  {
    code: "zh",
    nativeName: "简体中文",
    updaterLocale: "zh-CN",
    matchPrefixes: ["zh"],
  },
  {
    code: "ja",
    nativeName: "日本語",
    updaterLocale: "ja-JP",
    matchPrefixes: ["ja"],
  },
  {
    code: "ko",
    nativeName: "한국어",
    updaterLocale: "ko-KR",
    matchPrefixes: ["ko"],
  },
  {
    code: "fr",
    nativeName: "Français",
    updaterLocale: "fr-FR",
    matchPrefixes: ["fr"],
  },
];

const DESCRIPTOR_BY_CODE: Readonly<Record<SupportedLocale, LocaleDescriptor>> = Object.fromEntries(
  SUPPORTED_LOCALES.map((entry) => [entry.code, entry]),
) as Record<SupportedLocale, LocaleDescriptor>;

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DESCRIPTOR_BY_CODE, value);
}

export function isLanguagePreference(value: unknown): value is LanguagePreference {
  return value === "system" || isSupportedLocale(value);
}

export function getLocaleDescriptor(code: SupportedLocale): LocaleDescriptor {
  return DESCRIPTOR_BY_CODE[code] ?? DESCRIPTOR_BY_CODE[FALLBACK_LOCALE];
}

export function matchLocaleTag(tag: string | null | undefined): SupportedLocale | null {
  if (!tag) return null;
  const normalized = tag.trim().replaceAll("_", "-").toLowerCase();
  if (!normalized) return null;

  for (const descriptor of SUPPORTED_LOCALES) {
    for (const prefix of descriptor.matchPrefixes) {
      if (normalized === prefix || normalized.startsWith(`${prefix}-`)) {
        return descriptor.code;
      }
    }
  }
  return null;
}

export const resolveLocaleTag = matchLocaleTag;

export function resolveSystemLocale(
  languages: readonly string[],
  currentLocale?: string,
  fallback: SupportedLocale = FALLBACK_LOCALE,
): SupportedLocale {
  for (const tag of languages) {
    const matched = matchLocaleTag(tag);
    if (matched) return matched;
  }
  const matchedCurrent = matchLocaleTag(currentLocale);
  if (matchedCurrent) return matchedCurrent;
  return fallback;
}
