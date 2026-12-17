// `cached(fn)` — memoize any async/sync function through the core `Cache`.
//
// The function twin of `cachedHandler`: same rule vocabulary (TTL, SWR, tags,
// tenant scope), but the cached value is the function's return value instead
// of an HTTP response, and the key comes from the call arguments unless the
// caller supplies one.

import { getCache } from "@kwivajs/core";

import { shortHash } from "./key";
import { resolveCacheRule, type CacheRule } from "./options";

/** Options for `cached()`: a cache rule plus the key strategy. */
export interface CachedFunctionOptions extends CacheRule {
  /** Fixed key, or one derived from the call arguments. */
  key?: string | ((...args: unknown[]) => string);
}

/** Arguments are hashed into the key; they must be JSON-serializable. */
function argumentKey(name: string, args: unknown[]): string {
  return `${name}:${shortHash(JSON.stringify(args))}`;
}

/**
 * Wrap `fn` so repeated calls share one cached value.
 *
 * The key defaults to `fn.name + hash(arguments)`; pass `key` to fix it or
 * derive it yourself. Values are stored through `Cache.wrap`, so concurrent
 * misses of one key are deduped and SWR refreshes in the background.
 */
export function cached<A extends unknown[], R>(
  fn: (...args: A) => R | Promise<R>,
  options: CachedFunctionOptions = {}
): (...args: A) => Promise<R> {
  const rule = resolveCacheRule(options);
  const name = fn.name === "" ? "cached" : fn.name;
  return async (...args: A): Promise<R> => {
    const key =
      typeof options.key === "function"
        ? options.key(...args)
        : (options.key ?? argumentKey(name, args));
    const value = await getCache().wrap(key, () => fn(...args), {
      ...(rule.maxAge > 0 ? { ttl: rule.maxAge * 1000 } : {}),
      ...(rule.tags.length > 0 ? { tags: rule.tags } : {}),
      ...(rule.swr ? { swr: true } : {}),
    });
    return value as R;
  };
}
