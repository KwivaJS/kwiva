// REST pagination — `?page=&perPage=` → `limit`/`offset` (clamped 1..100).

export function parsePagination(
  query: Record<string, string | string[] | undefined>
): { limit: number; offset: number } | undefined {
  const page = query["page"];
  const perPage = query["perPage"];
  if (page === undefined && perPage === undefined) return undefined;
  const pageNum = Math.max(
    1,
    Number(Array.isArray(page) ? page[0] : page) || 1
  );
  const size = Math.max(
    1,
    Math.min(100, Number(Array.isArray(perPage) ? perPage[0] : perPage) || 20)
  );
  return { limit: size, offset: (pageNum - 1) * size };
}
