// Message lookup.
//
// Resolution walks the fallback chain (requested → fallback → default) and
// renders the first catalog entry it finds. Missing keys return the key
// itself; `debug`/`onMissing` report each missing key once.

import type { CatalogEntry } from "../lang";
import { canonicalLocaleTag } from "../config";
import {
  currentLocale,
  getI18n,
  localeChain,
  type I18nState,
} from "../runtime";
import { interpolate, type TransParams } from "./interpolate";
import { selectPlural } from "./plural";

/** A translate function bound to one locale (or the ambient locale). */
export type Translator = (key: string, params?: TransParams) => string;

/**
 * Translate `key` for `locale` (default: the ambient locale).
 * Resolution: requested locale → configured fallback → configured default →
 * the key itself.
 */
export function translate(
  key: string,
  params?: TransParams,
  locale?: string
): string {
  const i18n = getI18n();
  const active = locale ?? currentLocale();
  for (const candidate of localeChain(active, i18n.config)) {
    const entry = i18n.catalogs[candidate]?.[key];
    if (entry === undefined) continue;
    return renderEntry(entry, active, params);
  }
  reportMissing(i18n, key, active);
  return key;
}

/** Translate with interpolation: `__("messages.welcome", { name })`. */
export function __(key: string, params?: TransParams): string {
  return translate(key, params);
}

/** Alias of `__` for call sites that prefer a word. */
export const trans: Translator = __;

/** Translate a plural message, always selecting by `count`. */
export function choice(
  key: string,
  count: number,
  params?: TransParams
): string {
  return translate(key, { ...params, count });
}

/** True when `key` exists in `locale`, or in the active fallback chain. */
export function hasTranslation(key: string, locale?: string): boolean {
  const i18n = getI18n();
  if (locale !== undefined) {
    return i18n.catalogs[canonicalLocaleTag(locale)]?.[key] !== undefined;
  }
  return localeChain(currentLocale(), i18n.config).some(
    (candidate) => i18n.catalogs[candidate]?.[key] !== undefined
  );
}

/** A translate function bound to `locale` (ambient when omitted). */
export function translator(locale?: string): Translator {
  return (key, params) => translate(key, params, locale);
}

function renderEntry(
  entry: CatalogEntry,
  locale: string,
  params?: TransParams
): string {
  if (typeof entry === "string") return interpolate(entry, params);
  const count = numericCount(params?.["count"]);
  return interpolate(selectPlural(entry, locale, count), params);
}

function numericCount(value: TransParams[string]): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function reportMissing(i18n: I18nState, key: string, locale: string): void {
  if (!i18n.debug && i18n.onMissing === undefined) return;
  if (i18n.reported.has(key)) return;
  i18n.reported.add(key);
  if (i18n.debug) {
    console.warn(`[i18n] missing translation "${key}" for locale "${locale}"`);
  }
  i18n.onMissing?.({ key, locale });
}
