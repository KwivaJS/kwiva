// Runtime facade.
//
// `initI18n` loads catalogs and installs one process-wide state; `getI18n`
// reads it, `resetI18n` clears it. The active locale comes from, in order:
// the AsyncLocalStorage scope (`runWithLocale`), the `setLocale` override,
// then the configured default.

import { validateLocaleConfig, type LocaleConfig } from "../config";
import { loadCatalogs, type Catalogs } from "../lang";
import { ambientLocale } from "./locale-als";

/** Why a key could not be translated. */
export interface MissingTranslation {
  key: string;
  /** Locale requested for the lookup. */
  locale: string;
}

/** Options for `initI18n`. */
export interface InitI18nOptions {
  /** App root used to load catalogs (default: current directory). */
  root?: string;
  /** Catalog directory override, or an already-loaded catalog map. */
  catalogs?: string | Catalogs;
  /** Log missing keys once each (default false). */
  debug?: boolean;
  /** Called once per missing key. */
  onMissing?: (missing: MissingTranslation) => void;
}

/** The initialized i18n state. */
export interface I18nState {
  config: LocaleConfig;
  catalogs: Catalogs;
  debug: boolean;
  onMissing?: (missing: MissingTranslation) => void;
  /** Keys already reported, so a missing key warns once. */
  readonly reported: Set<string>;
}

let state: I18nState | undefined;
let defaultLocale: string | undefined;

/** Load catalogs and install the process-wide i18n state. */
export async function initI18n(
  config: LocaleConfig,
  options: InitI18nOptions = {}
): Promise<I18nState> {
  const validated = validateLocaleConfig(config);
  const catalogs =
    typeof options.catalogs === "object"
      ? options.catalogs
      : await loadCatalogs(options.root ?? ".", {
          catalogs: options.catalogs ?? validated.catalogs,
        });
  state = {
    config: validated,
    catalogs,
    debug: options.debug ?? false,
    onMissing: options.onMissing,
    reported: new Set(),
  };
  defaultLocale = undefined;
  return state;
}

/** The installed state; throws when `initI18n` has not run. */
export function getI18n(): I18nState {
  if (state === undefined) {
    throw new Error("i18n is not initialized; call initI18n(config) first");
  }
  return state;
}

/** Clear the installed state (tests and app shutdown). */
export function resetI18n(): void {
  state = undefined;
  defaultLocale = undefined;
}

/** Set the process-wide locale used when no ALS scope is active. */
export function setLocale(locale: string): void {
  defaultLocale = locale;
}

/** ALS locale, then the `setLocale` override, then the configured default. */
export function currentLocale(): string {
  const ambient = ambientLocale();
  if (ambient !== undefined) return ambient;
  const config = getI18n().config;
  return defaultLocale ?? config.default;
}

/** The locale for a call: explicit argument, ambient scope, or default. */
export function resolveActiveLocale(locale?: string): string {
  return locale ?? currentLocale();
}
