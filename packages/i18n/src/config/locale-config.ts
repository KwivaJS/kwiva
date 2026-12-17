// Locale config section (`src/config/locale.ts`, ADR-0013).
//
// The section is app-owned: `validateLocaleConfig` turns the unknown value
// handed to the owning package at boot into the normalized shape the runtime
// and the request resolver consume.

/** Where a request locale may come from, in priority order. */
export type LocaleResolver = "header" | "cookie" | "query";

/** Default request resolution order. */
export const DEFAULT_RESOLVE_ORDER: readonly LocaleResolver[] = [
  "header",
  "cookie",
  "query",
];

/** Default cookie name read by the cookie resolver. */
export const DEFAULT_COOKIE_NAME = "locale";

/** Default query parameter read by the query resolver. */
export const DEFAULT_QUERY_NAME = "locale";

/** The `locale` config section. */
export interface LocaleConfig {
  /** Locale used when nothing else matches. */
  default: string;
  /** Locales the app ships. */
  supported?: string[];
  /** Locale tried before `default` when a translation is missing. */
  fallback?: string;
  /** Catalog directory relative to the app root (default `src/lang`). */
  catalogs?: string;
  /** Request resolution order (default header → cookie → query). */
  resolve?: LocaleResolver[];
  /** Cookie name read by the cookie resolver (default `locale`). */
  cookie?: string;
  /** Query parameter read by the query resolver (default `locale`). */
  query?: string;
}

const RESOLVERS: ReadonlySet<string> = new Set(["header", "cookie", "query"]);

/**
 * Validate a `locale` config section and return its normalized shape.
 * Throws `TypeError` on a malformed value so boot fails loudly.
 */
export function validateLocaleConfig(section: unknown): LocaleConfig {
  if (
    typeof section !== "object" ||
    section === null ||
    Array.isArray(section)
  ) {
    throw new TypeError("locale config must be an object");
  }
  const input = section as Record<string, unknown>;
  const config: LocaleConfig = {
    default: requiredLocale(input["default"], "locale.default"),
  };
  const supported = optionalLocales(input["supported"], "locale.supported");
  if (supported !== undefined) config.supported = supported;
  const fallback = optionalLocale(input["fallback"], "locale.fallback");
  if (fallback !== undefined) config.fallback = fallback;
  const catalogs = optionalString(input["catalogs"], "locale.catalogs");
  if (catalogs !== undefined) config.catalogs = catalogs;
  const resolve = optionalResolvers(input["resolve"], "locale.resolve");
  if (resolve !== undefined) config.resolve = resolve;
  const cookie = optionalString(input["cookie"], "locale.cookie");
  if (cookie !== undefined) config.cookie = cookie;
  const query = optionalString(input["query"], "locale.query");
  if (query !== undefined) config.query = query;
  return config;
}

function requiredLocale(value: unknown, path: string): string {
  const locale = optionalLocale(value, path);
  if (locale === undefined) {
    throw new TypeError(`${path} is required`);
  }
  return locale;
}

/** Canonical BCP 47 tag (`pt_br` → `pt-BR`); invalid tags are only normalized. */
export function canonicalLocaleTag(tag: string): string {
  const normalized = tag.trim().replace(/_/g, "-");
  try {
    const [canonical] = Intl.getCanonicalLocales(normalized);
    return canonical ?? normalized;
  } catch {
    return normalized;
  }
}

/** True when `Intl` accepts the tag. */
export function isValidLocaleTag(tag: string): boolean {
  try {
    Intl.getCanonicalLocales(tag.trim().replace(/_/g, "-"));
    return true;
  } catch {
    return false;
  }
}

function optionalLocale(value: unknown, path: string): string | undefined {
  const text = optionalString(value, path);
  if (text === undefined) return undefined;
  if (!isValidLocaleTag(text)) {
    throw new TypeError(
      `${path} must be a locale tag like "en" or "pt-BR", received "${text}"`
    );
  }
  return canonicalLocaleTag(text);
}

function optionalLocales(value: unknown, path: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new TypeError(`${path} must be an array of locale tags`);
  }
  const locales: string[] = [];
  value.forEach((entry, index) => {
    const locale = requiredLocale(entry, `${path}[${index}]`);
    if (!locales.includes(locale)) locales.push(locale);
  });
  return locales;
}

function optionalResolvers(
  value: unknown,
  path: string
): LocaleResolver[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new TypeError(`${path} must be an array of resolvers`);
  }
  const resolvers: LocaleResolver[] = [];
  value.forEach((entry, index) => {
    if (typeof entry !== "string" || !RESOLVERS.has(entry)) {
      throw new TypeError(
        `${path}[${index}] must be one of "header", "cookie" or "query"`
      );
    }
    const resolver = entry as LocaleResolver;
    if (!resolvers.includes(resolver)) resolvers.push(resolver);
  });
  return resolvers;
}

function optionalString(value: unknown, path: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${path} must be a non-empty string`);
  }
  return value.trim();
}
