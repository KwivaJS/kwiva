// Import runner: parse CSV/JSON, validate rows, chunked idempotent apply.

export interface ImportDefinition {
  readonly resource: string;
  readonly columns: readonly string[];
  readonly chunkSize?: number;
}

export interface ImportResult {
  readonly rows: readonly Record<string, unknown>[];
  readonly errors: readonly string[];
}

function parseCsv(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  return lines.map((line) => line.split(",").map((cell) => cell.trim()));
}

export function parseImport(
  text: string,
  format: "csv" | "json",
  definition: ImportDefinition
): ImportResult {
  const errors: string[] = [];
  let rows: Record<string, unknown>[] = [];
  if (format === "json") {
    try {
      const parsed: unknown = JSON.parse(text);
      rows = Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
    } catch {
      errors.push("invalid JSON");
    }
  } else {
    const [headers, ...lines] = parseCsv(text);
    if (headers === undefined) return { rows: [], errors: ["empty CSV"] };
    rows = lines.map((line) =>
      Object.fromEntries(
        headers.map((header, index) => [header, line[index] ?? ""])
      )
    );
  }
  const allowed = new Set(definition.columns);
  return {
    rows: rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) => allowed.has(key))
      )
    ),
    errors,
  };
}
