// Dev proxy (W7-11, PAR-057): forward dev-server requests to another origin.
//
// The dev server can run the API (or a legacy app) elsewhere: this factory
// rewrites the request origin to the target, keeps path/query/method/body,
// forwards filtered headers, and streams the upstream response back.

/** Connection-scoped headers never forwarded across a proxy hop. */
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Options for `createDevProxy`. */
export interface DevProxyOptions {
  /** Upstream origin, e.g. `http://localhost:5173`. */
  readonly target: string;
  /** Fetch implementation (tests inject a fake). */
  readonly fetch?: (request: Request) => Promise<Response>;
}

/** A fetch-compatible proxy handler for the dev server. */
export type DevProxy = (request: Request) => Promise<Response>;

/** Keep the incoming path/query; replace only the origin with the target. */
function rewriteUrl(request: Request, target: string): URL {
  const url = new URL(request.url);
  const upstream = new URL(target);
  url.protocol = upstream.protocol;
  url.host = upstream.host;
  return url;
}

function forwardedHeaders(source: Headers): Headers {
  const headers = new Headers();
  source.forEach((value, name) => {
    const key = name.toLowerCase();
    if (HOP_BY_HOP.has(key) || key === "host" || key === "content-length") {
      return;
    }
    headers.append(key, value);
  });
  return headers;
}

function relayedHeaders(source: Headers): Headers {
  const headers = new Headers();
  source.forEach((value, name) => {
    const key = name.toLowerCase();
    // The runtime re-encodes the body, so upstream framing is stale.
    if (
      HOP_BY_HOP.has(key) ||
      key === "content-length" ||
      key === "content-encoding"
    ) {
      return;
    }
    headers.append(key, value);
  });
  // `forEach` folds repeated Set-Cookie into one value; keep them separate.
  const cookies = source.getSetCookie?.() ?? [];
  if (cookies.length > 0) {
    headers.delete("set-cookie");
    for (const cookie of cookies) headers.append("set-cookie", cookie);
  }
  return headers;
}

/** Outgoing request init: method, filtered headers, buffered body. */
async function proxyInit(request: Request): Promise<RequestInit> {
  const method = request.method.toUpperCase();
  const init: RequestInit = {
    method,
    headers: forwardedHeaders(request.headers),
    redirect: "manual",
  };
  if (method !== "GET" && method !== "HEAD" && request.body !== null) {
    init.body = await request.arrayBuffer();
  }
  return init;
}

/**
 * Create a proxy handler: rewrite the origin, fetch upstream with the same
 * path/query/method/body, and relay the streamed response.
 */
export function createDevProxy(options: DevProxyOptions): DevProxy {
  const fetchImpl = options.fetch ?? fetch;
  return async (request) => {
    const url = rewriteUrl(request, options.target);
    const upstream = await fetchImpl(
      new Request(url, await proxyInit(request))
    );
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: relayedHeaders(upstream.headers),
    });
  };
}
