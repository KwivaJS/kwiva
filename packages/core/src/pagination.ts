// Pagination — the shared `?page=&perPage=` → `{ limit, offset }` primitive.
//
// Single home for the REST pagination contract so every route family clamps
// page size the same way. Consumed by the data/http REST layer in R2.

export interface Pagination {
  limit: number;
  offset: number;
}

/** Page size used when only `page` is supplied. */
export const DEFAULT_PER_PAGE = 20;

/** Upper clamp applied to `perPage`. */
export const MAX_PER_PAGE = 100;

/**
 * Parse `page`/`perPage` from a query record. Returns `undefined` when
 * neither is present; otherwise a clamped `{ limit, offset }` (page ≥ 1,
 * size 1..MAX_PER_PAGE).
 */
export function parsePagination(
  query: Record<string, string | string[] | undefined>
): Pagination | undefined {
  const page = query["page"];
  const perPage = query["perPage"];
  if (page === undefined && perPage === undefined) return undefined;
  const pageNum = Math.max(
    1,
    Number(Array.isArray(page) ? page[0] : page) || 1
  );
  const size = Math.max(
    1,
    Math.min(
      MAX_PER_PAGE,
      Number(Array.isArray(perPage) ? perPage[0] : perPage) || DEFAULT_PER_PAGE
    )
  );
  return { limit: size, offset: (pageNum - 1) * size };
}
