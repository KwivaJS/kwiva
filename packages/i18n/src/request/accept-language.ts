// A small `Accept-Language` parser (RFC 9110 §12.5.4).

/** One `Accept-Language` range, ordered by quality. */
export interface LanguageRange {
  tag: string;
  quality: number;
}

/**
 * Parse an `Accept-Language` header into tags ordered by descending q-value
 * (ties keep header order). Returns [] for an absent header.
 */
export function parseAcceptLanguage(
  header: string | null | undefined
): LanguageRange[] {
  if (header === null || header === undefined || header.trim() === "")
    return [];
  const ranges: Array<LanguageRange & { index: number }> = [];
  header.split(",").forEach((part, index) => {
    const [tagPart, ...parameters] = part.split(";");
    const tag = tagPart?.trim() ?? "";
    if (tag === "") return;
    const quality = qualityOf(parameters);
    if (quality > 0) ranges.push({ tag, quality, index });
  });
  ranges.sort((a, b) => b.quality - a.quality || a.index - b.index);
  return ranges.map(({ tag, quality }) => ({ tag, quality }));
}

function qualityOf(parameters: string[]): number {
  let quality = 1;
  for (const parameter of parameters) {
    const [name, value] = parameter.split("=");
    if (name?.trim().toLowerCase() !== "q") continue;
    const parsed = Number(value);
    quality = Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0;
  }
  return quality;
}
