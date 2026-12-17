// Ranked in-memory search used by the command palette and global search.

export interface SearchEntry {
  readonly title: string;
  readonly href: string;
  readonly kind?: string;
  readonly keywords?: readonly string[];
}

export interface SearchHit extends SearchEntry {
  readonly score: number;
}

export function searchPanel(
  entries: readonly SearchEntry[],
  term: string,
  limit = 8
): SearchHit[] {
  const needle = term.trim().toLowerCase();
  if (needle.length === 0) return [];
  return entries
    .map((entry) => {
      const haystack = [
        entry.title,
        entry.kind ?? "",
        ...(entry.keywords ?? []),
      ]
        .join(" ")
        .toLowerCase();
      const score = haystack.includes(needle)
        ? haystack.startsWith(needle)
          ? 2
          : 1
        : 0;
      return { ...entry, score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, limit);
}
