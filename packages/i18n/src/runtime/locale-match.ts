// Locale matching and fallback chains.

import { canonicalLocaleTag, type LocaleConfig } from "../config";

/** Normalize a locale tag for case-insensitive comparison. */
export function normalizeLocale(locale: string): string {
  return locale.trim().replace(/_/g, "-").toLowerCase();
}

/** Locales accepted for matching: configured `supported` plus `default`. */
export function supportedLocales(config: LocaleConfig): string[] {
  const locales =
    config.supported === undefined
      ? []
      : config.supported.map(canonicalLocaleTag);
  const wanted = normalizeLocale(canonicalLocaleTag(config.default));
  if (!locales.some((locale) => normalizeLocale(locale) === wanted)) {
    locales.push(canonicalLocaleTag(config.default));
  }
  return locales;
}

/**
 * Match a requested tag against the supported list: exact tag first, then the
 * same base language (`fr-CA` → `fr`), then a supported regional variant
 * (`fr` → `fr-CA`). `*` matches the default locale.
 */
export function matchLocale(
  candidate: string | undefined,
  config: LocaleConfig
): string | undefined {
  if (candidate === undefined) return undefined;
  const wanted = normalizeLocale(candidate);
  if (wanted === "") return undefined;
  if (wanted === "*") return canonicalLocaleTag(config.default);
  const supported = supportedLocales(config);
  const exact = supported.find((locale) => normalizeLocale(locale) === wanted);
  if (exact !== undefined) return exact;
  const base = wanted.split("-")[0] ?? wanted;
  const sameLanguage = supported.find(
    (locale) => normalizeLocale(locale).split("-")[0] === base
  );
  if (sameLanguage !== undefined) return sameLanguage;
  return supported.find((locale) =>
    wanted.startsWith(`${normalizeLocale(locale)}-`)
  );
}

/** Ordered lookup chain: requested → fallback → default (deduplicated). */
export function localeChain(locale: string, config: LocaleConfig): string[] {
  const chain: string[] = [];
  for (const candidate of [locale, config.fallback, config.default]) {
    if (candidate === undefined || candidate === "") continue;
    const canonical = canonicalLocaleTag(candidate);
    if (!chain.includes(canonical)) chain.push(canonical);
  }
  return chain;
}
