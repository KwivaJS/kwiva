// @kwivajs/http — server/http-cache domain: response caching, ETags, SWR, dedupe.
export {
  DEFAULT_CACHE_MAX_AGE,
  cacheControlFor,
  resolveCacheRule,
  varyFor,
} from "./options";
export type { CacheRule, ResolvedCacheRule } from "./options";
export { inflightKey, responseCacheKey, routeTag, shortHash } from "./key";
export {
  cachedHandler,
  invalidateRoute,
  resetResponseCache,
} from "./response-cache";
export type { CacheableHandler, CachedHandlerOptions } from "./response-cache";
export { cached } from "./cached";
export type { CachedFunctionOptions } from "./cached";
export {
  isCacheableEntry,
  isNotModified,
  responseFromStored,
  toStoredResponse,
  weakEtag,
} from "./stored-response";
export type { StoredResponse } from "./stored-response";
