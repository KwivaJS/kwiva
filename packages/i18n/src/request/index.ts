// @kwivajs/i18n — request locale resolution and middleware.
export { parseAcceptLanguage } from "./accept-language";
export type { LanguageRange } from "./accept-language";
export { localeFromRequest } from "./locale-from-request";
export type { HeadersLike, LocaleRequestLike } from "./locale-from-request";
export { localeMiddleware } from "./locale-middleware";
export type {
  LocaleMiddleware,
  LocaleMiddlewareContext,
} from "./locale-middleware";
