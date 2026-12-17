// Proxy route rule: forward the request upstream and relay the response.
//
// The target is a URL (absolute, or root-relative to the request origin).
// A `**` in its path is replaced by the request pathname; otherwise the
// request pathname is appended to the target path. The request query string
// wins over the target's own. End-to-end headers (including cookie and
// authorization) are forwarded; hop-by-hop headers are dropped on both legs.

import type { HttpContext } from "../../pipeline/context";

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

/** Resolve a proxy target against the incoming request URL. */
export function proxyTarget(target: string, requestUrl: URL): URL {
  const resolved = new URL(target, requestUrl);
  const pathname = requestUrl.pathname;
  if (resolved.pathname.includes("**")) {
    resolved.pathname = resolved.pathname.replace(
      "**",
      pathname.replace(/^\//, "")
    );
  } else if (resolved.pathname.endsWith("/")) {
    resolved.pathname = `${resolved.pathname}${pathname.replace(/^\//, "")}`;
  } else {
    resolved.pathname = `${resolved.pathname}${pathname}`;
  }
  if (requestUrl.search !== "") resolved.search = requestUrl.search;
  return resolved;
}

function forwardedRequestHeaders(request: Request): Headers {
  const headers = new Headers();
  request.headers.forEach((value, name) => {
    const key = name.toLowerCase();
    if (HOP_BY_HOP.has(key) || key === "host" || key === "content-length") {
      return;
    }
    headers.set(key, value);
  });
  return headers;
}

function relayedResponseHeaders(source: Headers): Headers {
  const headers = new Headers();
  source.forEach((value, name) => {
    const key = name.toLowerCase();
    // The runtime re-encodes the body, so upstream framing is stale.
    if (
      HOP_BY_HOP.has(key) ||
      key === "content-encoding" ||
      key === "content-length"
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

/** Fetch the upstream target and relay status, headers and body. */
export async function proxyRequest(
  ctx: HttpContext,
  target: string
): Promise<Response> {
  const request = ctx.request;
  const url = proxyTarget(target, new URL(request.url));
  const init: RequestInit = {
    method: request.method,
    headers: forwardedRequestHeaders(request),
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }
  const upstream = await fetch(url, init);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: relayedResponseHeaders(upstream.headers),
  });
}
