// Pluralization through the native `Intl.PluralRules` engine.

import type { PluralForms } from "../lang";
import { normalizeLocale } from "../runtime";

const rulesCache = new Map<string, Intl.PluralRules>();

/** Cached `Intl.PluralRules` for a locale. */
export function pluralRules(locale: string): Intl.PluralRules {
  const key = normalizeLocale(locale);
  const cached = rulesCache.get(key);
  if (cached !== undefined) return cached;
  const rules = new Intl.PluralRules(key);
  rulesCache.set(key, rules);
  return rules;
}

/** The CLDR plural category for `count` in `locale`. */
export function pluralCategory(
  locale: string,
  count: number
): Intl.LDMLPluralRule {
  return pluralRules(locale).select(count);
}

/** Pick the plural variant for `count`, falling back to `other`. */
export function selectPlural(
  forms: PluralForms,
  locale: string,
  count: number
): string {
  const category = pluralCategory(locale, count);
  return forms[category] ?? forms.other ?? "";
}
