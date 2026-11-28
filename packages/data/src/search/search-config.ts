// Search configuration + validation (ADR-0020 D4). Config is a plain section
// (no defineX factory — coding-standard rule 6); validation returns a typed
// `SearchConfig` or throws a developer-facing KwivaError.
//
// Implementation moved here from @kwiva/search: Postgres FTS is owned by the
// only SQL-writing package. @kwiva/search re-exports this surface unchanged.

import { KwivaError, SEARCH_LANGUAGE_PATTERN } from "@kwiva/core";

/** Declarative search engine configuration. */
export interface SearchConfig {
  /** The only v1 engine (ADR-0020 D1). */
  engine: "postgres";
  /** Default Postgres regconfig for queries; default "english". */
  language?: string;
}

/** Additive config-section shape (core `ConfigDefinition` has an index signature). */
export interface SearchConfigSection {
  search?: SearchConfig;
}

/** Validate an unknown config value as a `SearchConfig`. */
export function validateSearchConfig(input: unknown): SearchConfig {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new KwivaError(
      "VALIDATION",
      'search config must be an object with { engine: "postgres" }'
    );
  }
  const value = input as Record<string, unknown>;
  if (value["engine"] !== "postgres") {
    throw new KwivaError(
      "VALIDATION",
      'search.engine must be "postgres" (the only v1 search engine)'
    );
  }
  const language = value["language"];
  if (language !== undefined) {
    if (
      typeof language !== "string" ||
      !SEARCH_LANGUAGE_PATTERN.test(language)
    ) {
      throw new KwivaError(
        "VALIDATION",
        'search.language must be a plain Postgres regconfig identifier (e.g. "english")'
      );
    }
    return { engine: "postgres", language };
  }
  return { engine: "postgres" };
}
