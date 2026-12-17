// @kwivajs/i18n — ambient locale scope and runtime state.
export { ambientLocale, runWithLocale } from "./locale-als";
export {
  localeChain,
  matchLocale,
  normalizeLocale,
  supportedLocales,
} from "./locale-match";
export {
  currentLocale,
  getI18n,
  initI18n,
  resetI18n,
  resolveActiveLocale,
  setLocale,
} from "./runtime";
export type { I18nState, InitI18nOptions, MissingTranslation } from "./runtime";
