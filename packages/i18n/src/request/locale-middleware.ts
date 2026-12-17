// Locale middleware.
//
// Structurally typed `{ step(ctx, next) }`, matching the @kwivajs/http middleware
// shape without importing it: the i18n package stays independent of the HTTP
// package, and the app wires it into the pipeline.

import { validateLocaleConfig, type LocaleConfig } from "../config";
import { getI18n, runWithLocale } from "../runtime";
import {
  localeFromRequest,
  type LocaleRequestLike,
} from "./locale-from-request";

/** Structural context the middleware reads and decorates. */
export interface LocaleMiddlewareContext {
  request?: LocaleRequestLike;
  /** Set by `step`; downstream code may read it directly. */
  locale?: string;
}

/** Minimal middleware shape: `step(ctx, next)` like @kwivajs/http. */
export interface LocaleMiddleware {
  step<T>(ctx: LocaleMiddlewareContext, next: () => T): T;
}

/**
 * Resolve the request locale, run the rest of the request inside
 * `runWithLocale`, and call `next`. `config` defaults to the initialized
 * runtime config.
 */
export function localeMiddleware(config?: LocaleConfig): LocaleMiddleware {
  const fixed = config === undefined ? undefined : validateLocaleConfig(config);
  return {
    step(ctx, next) {
      const locale =
        ctx.locale ?? localeFromRequest(ctx.request, fixed ?? getI18n().config);
      ctx.locale = locale;
      return runWithLocale(locale, next);
    },
  };
}
