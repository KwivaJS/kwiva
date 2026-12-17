// Request locale resolution.
//
// Structural on purpose: the resolver only needs headers and a URL, so it
// accepts a real `Request`, a `RequestContext`, or a plain test object. The
// configured order (`resolve`) decides which source wins.

import {
  canonicalLocaleTag,
  DEFAULT_COOKIE_NAME,
  DEFAULT_QUERY_NAME,
  DEFAULT_RESOLVE_ORDER,
  type LocaleConfig,
  type LocaleResolver,
} from "../config";
import { matchLocale } from "../runtime";
import { parseAcceptLanguage } from "./accept-language";

/** Structural request shape the locale resolver needs. */
export interface LocaleRequestLike {
  headers?: HeadersLike;
  url?: string;
}

/** Anything that can answer `get(name)` or expose a header record. */
export type HeadersLike =
  | Headers
  | Record<string, string | string[] | undefined>
  | { get(name: string): string | null | undefined };

/**
 * Resolve the request locale: walk `config.resolve` (header → cookie → query
 * by default), match each candidate against `supported`, then fall back to
 * `fallback` and finally `default`.
 */
export function localeFromRequest(
  request: LocaleRequestLike | undefined,
  config: LocaleConfig
): string {
  for (const source of config.resolve ?? DEFAULT_RESOLVE_ORDER) {
    for (const candidate of candidatesFor(source, request, config)) {
      const matched = matchLocale(candidate, config);
      if (matched !== undefined) return matched;
    }
  }
  return (
    matchLocale(config.fallback, config) ?? canonicalLocaleTag(config.default)
  );
}

function candidatesFor(
  source: LocaleResolver,
  request: LocaleRequestLike | undefined,
  config: LocaleConfig
): string[] {
  if (request === undefined) return [];
  if (source === "header") {
    const header = headerValue(request, "accept-language");
    return parseAcceptLanguage(header).map((range) => range.tag);
  }
  if (source === "cookie") {
    const value = cookieValue(
      headerValue(request, "cookie"),
      config.cookie ?? DEFAULT_COOKIE_NAME
    );
    return value === undefined ? [] : [value];
  }
  const value = queryValue(request.url, config.query ?? DEFAULT_QUERY_NAME);
  return value === undefined ? [] : [value];
}

function headerValue(
  request: LocaleRequestLike,
  name: string
): string | undefined {
  const headers = request.headers;
  if (headers === undefined) return undefined;
  if (typeof (headers as { get?: unknown }).get === "function") {
    const value = (
      headers as { get(name: string): string | null | undefined }
    ).get(name);
    return value ?? undefined;
  }
  for (const [key, value] of Object.entries(
    headers as Record<string, string | string[] | undefined>
  )) {
    if (key.toLowerCase() !== name) continue;
    return Array.isArray(value) ? value.join(", ") : value;
  }
  return undefined;
}

function cookieValue(
  header: string | undefined,
  name: string
): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== name) continue;
    return decode(part.slice(index + 1).trim());
  }
  return undefined;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function queryValue(url: string | undefined, name: string): string | undefined {
  if (url === undefined) return undefined;
  try {
    return new URL(url, "http://localhost").searchParams.get(name) ?? undefined;
  } catch {
    return undefined;
  }
}
