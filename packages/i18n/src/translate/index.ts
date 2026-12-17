// @kwivajs/i18n — message lookup, interpolation and pluralization.
export {
  choice,
  hasTranslation,
  trans,
  translate,
  translator,
  __,
} from "./translate";
export type { Translator } from "./translate";
export { interpolate } from "./interpolate";
export type { TransParams } from "./interpolate";
export { pluralCategory, pluralRules, selectPlural } from "./plural";
