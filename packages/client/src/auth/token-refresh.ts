// Token refresh transport — retry once after a 401 (M4, R2b Wave 3).
//
// Wrap any fetch adapter; the first unauthorized response triggers exactly
// one refresh, then the original request is retried with the new bearer
// token. Concurrent 401s share one in-flight refresh so the endpoint is not
// stampeded. Non-401 responses (and a failed refresh) pass through untouched.

/** Minimal fetch signature (Bun's `typeof fetch` adds `preconnect`). */
export type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export interface TokenRefreshOptions {
  /** Obtain a fresh access token (null/undefined = no retry). */
  readonly refresh: () =>
    Promise<string | null | undefined> | string | null | undefined;
  /** Inner fetch (default `globalThis.fetch`). */
  readonly fetch?: FetchLike;
  /** Header carrying the token (default `authorization`). */
  readonly header?: string;
  /** Statuses that trigger a refresh (default `[401]`). */
  readonly statuses?: ReadonlyArray<number>;
  /** Format the header value (default `Bearer <token>`). */
  readonly format?: (token: string) => string;
}

/** Build a fetch adapter that refreshes and retries once on 401. */
export function createTokenRefreshFetch(
  options: TokenRefreshOptions
): FetchLike {
  const inner: FetchLike =
    options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const header = options.header ?? "authorization";
  const statuses = new Set(options.statuses ?? [401]);
  const format = options.format ?? ((token: string) => `Bearer ${token}`);
  let pending: Promise<string | null | undefined> | undefined;
  // A retried request that is still unauthorized must pass through instead of
  // starting a second refresh (and potentially looping forever).
  const retried = new WeakSet<Request>();

  const refreshOnce = (): Promise<string | null | undefined> => {
    if (pending === undefined) {
      pending = Promise.resolve()
        .then(options.refresh)
        .finally(() => {
          pending = undefined;
        });
    }
    return pending;
  };

  return async (input, init) => {
    const request = new Request(input, init);
    const response = await inner(request.clone());
    if (!statuses.has(response.status) || retried.has(request)) return response;
    let token: string | null | undefined;
    try {
      token = await refreshOnce();
    } catch {
      // A failed refresh must not replace the 401 it was reacting to.
      return response;
    }
    if (token === null || token === undefined || token === "") return response;
    const headers = new Headers(request.headers);
    headers.set(header, format(token));
    const retry = new Request(request, {
      headers,
      ...(request.signal !== undefined ? { signal: request.signal } : {}),
    });
    retried.add(request);
    retried.add(retry);
    return inner(retry);
  };
}
