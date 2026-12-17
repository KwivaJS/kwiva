// Client address derivation, split out of `context.ts` to keep that file
// inside the size budget. Proxy headers are honoured only when the server
// config trusts proxies; `trustedProxies` (CIDR list) takes precedence over
// the legacy `trustProxy` boolean.

import proxyAddr from "proxy-addr";

import { getServerConfig } from "../server/options";

/** Minimal Bun server surface for deriving the client address. */
export interface RequestIpSource {
  requestIP(request: Request): { address: string } | null;
}

/** Compiled proxy-addr trust predicate, cached per trust-list contents. */
let trustCache:
  { key: string; trust: ReturnType<typeof proxyAddr.compile> } | undefined;

/** Client address (proxy-aware when trustProxy/trustedProxies is set). */
export function clientIpOf(
  request: Request,
  server?: RequestIpSource | null
): string {
  const address = server?.requestIP(request)?.address;
  const config = getServerConfig();
  const trusted = config.trustedProxies;
  if (trusted !== undefined && trusted.length > 0 && address !== undefined) {
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => (headers[key] = value));
    try {
      const peer = {
        headers,
        socket: { remoteAddress: address },
      } as unknown as Parameters<typeof proxyAddr>[0];
      const key = trusted.join(",");
      if (trustCache?.key !== key)
        trustCache = { key, trust: proxyAddr.compile(trusted) };
      const proxied = proxyAddr(peer, trustCache.trust);
      if (proxied !== "") return proxied;
    } catch {
      // Invalid trust entries fall back to the legacy derivation.
    }
  }
  const trustProxy = config.trustProxy === true;
  // Fast path: the socket address is authoritative unless proxies are trusted.
  if (!trustProxy && address !== undefined) return address;
  const forwarded = request.headers.get("x-forwarded-for");
  const real = request.headers.get("x-real-ip");
  if (trustProxy) {
    if (forwarded !== null && forwarded !== "")
      return forwarded.split(",")[0]!.trim();
    if (real !== null && real !== "") return real;
    return address ?? "unknown";
  }
  // No socket address (in-process handle / edge): headers are the only source.
  if (forwarded !== null && forwarded !== "")
    return forwarded.split(",")[0]!.trim();
  return real !== null && real !== "" ? real : "unknown";
}
