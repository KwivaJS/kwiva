// Staged response headers for the Kwiva request context.

/** Response headers staged on a ctx (applied by `applyHeaders`). */
const headerBag = new WeakMap<object, Map<string, string[]>>();

/** Headers that may legitimately repeat rather than overwrite. */
const MULTI_VALUE = new Set(["set-cookie", "vary"]);

export function headersOfCtx(ctx: object): Map<string, string[]> {
  let bag = headerBag.get(ctx);
  if (bag === undefined) {
    bag = new Map();
    headerBag.set(ctx, bag);
  }
  return bag;
}

export function stageHeader(
  bag: Map<string, string[]>,
  name: string,
  value: string
): void {
  const key = name.toLowerCase();
  if (MULTI_VALUE.has(key)) {
    bag.set(key, [...(bag.get(key) ?? []), value]);
    return;
  }
  bag.set(key, [value]);
}

/** Merge staged headers onto a Response (identity when none were staged). */
export function applyHeaders<T extends Response>(ctx: object, response: T): T {
  const bag = headerBag.get(ctx);
  if (bag === undefined || bag.size === 0) return response;
  // Responses we create are mutable; avoid cloning the whole response just to
  // set a header. Immutable responses (e.g. from fetch) need the clone path.
  try {
    for (const [name, values] of bag) {
      if (values.length === 1) response.headers.set(name, values[0] as string);
      else {
        for (const value of values) response.headers.append(name, value);
      }
    }
    return response;
  } catch {
    const headers = new Headers(response.headers);
    for (const [name, values] of bag) {
      if (values.length === 1) headers.set(name, values[0] as string);
      else {
        for (const value of values) headers.append(name, value);
      }
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    }) as T;
  }
}

/** True when the ctx has staged response headers. */
export function hasHeaders(ctx: object): boolean {
  const bag = headerBag.get(ctx);
  return bag !== undefined && bag.size > 0;
}

/**
 * Staged headers as a `Headers` instance (for WebSocket upgrades, which send
 * their handshake response headers through Bun). Undefined when none staged.
 */
export function stagedHeaders(ctx: object): Headers | undefined {
  const bag = headerBag.get(ctx);
  if (bag === undefined || bag.size === 0) return undefined;
  const headers = new Headers();
  for (const [name, values] of bag) {
    if (values.length === 1) headers.set(name, values[0] as string);
    else for (const value of values) headers.append(name, value);
  }
  return headers;
}
