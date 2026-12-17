// Namespaced history snapshots — popstate restores without a network call.
//
// The snapshot lives at `history.state.__kwiva` so app state (or another
// framework's entries) in the same history entry is preserved. Snapshots are
// written only for committed visits; malformed or foreign entries fall back
// to a normal (replacing) fetch.

/** Snapshot stored on a committed history entry. */
export interface RouteSnapshot {
  readonly version: 1;
  readonly url: string;
  readonly routeId?: string;
  readonly pattern?: string;
  readonly params?: Record<string, string>;
  readonly search?: Record<string, unknown>;
  readonly data?: unknown;
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  /** Layout chain paths (root → deepest) resolved by the server. */
  readonly layouts?: readonly string[];
  /** Monotonic history position, used to revert blocked back/forward. */
  readonly index?: number;
  readonly head?: Record<string, unknown>;
  readonly scrollY?: number;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function stringMap(value: unknown): Record<string, string> | undefined {
  const source = record(value);
  if (source === undefined) return undefined;
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(source)) {
    if (typeof item === "string") out[key] = item;
  }
  return out;
}

/** Validate foreign `history.state` into a usable Kwiva snapshot. */
export function readSnapshot(state: unknown): RouteSnapshot | undefined {
  const source = record(state);
  const raw = source?.["__kwiva"];
  if (raw === undefined) return undefined;
  const candidate = record(raw);
  if (candidate === undefined || candidate["version"] !== 1) return undefined;
  if (typeof candidate["url"] !== "string") return undefined;
  return {
    version: 1,
    url: candidate["url"],
    ...(typeof candidate["routeId"] === "string"
      ? { routeId: candidate["routeId"] }
      : {}),
    ...(typeof candidate["pattern"] === "string"
      ? { pattern: candidate["pattern"] }
      : {}),
    ...(stringMap(candidate["params"]) !== undefined
      ? { params: stringMap(candidate["params"]) }
      : {}),
    ...(record(candidate["search"]) !== undefined
      ? { search: record(candidate["search"]) }
      : {}),
    ...("data" in candidate ? { data: candidate["data"] } : {}),
    ...(record(candidate["layoutData"]) !== undefined
      ? {
          layoutData: record(candidate["layoutData"]) as Record<
            string,
            Record<string, unknown>
          >,
        }
      : {}),
    ...(Array.isArray(candidate["layouts"]) &&
    candidate["layouts"].every((entry) => typeof entry === "string")
      ? { layouts: candidate["layouts"] as string[] }
      : {}),
    ...(typeof candidate["index"] === "number"
      ? { index: candidate["index"] }
      : {}),
    ...(record(candidate["head"]) !== undefined
      ? { head: record(candidate["head"]) as Record<string, unknown> }
      : {}),
    ...(typeof candidate["scrollY"] === "number"
      ? { scrollY: candidate["scrollY"] }
      : {}),
  };
}

/** Merge a snapshot into the current history entry (no navigation). */
export function writeSnapshot(
  history: Pick<History, "state" | "replaceState">,
  snapshot: RouteSnapshot
): void {
  const current = record(history.state) ?? {};
  history.replaceState({ ...current, __kwiva: snapshot }, "", snapshot.url);
}
