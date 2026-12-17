// IP-restriction middleware: allow/deny lists of addresses or CIDR ranges,
// matched with ipaddr.js. Deny wins over allow, an allow list makes the
// middleware allowlist-only, and an unparseable client address only passes
// when no allow list is configured.

import ipaddr from "ipaddr.js";

import { defineMiddleware, type Middleware } from "./define-middleware";

export interface IpRestrictionOptions {
  /** Addresses or CIDR ranges to allow (allowlist when present). */
  allow?: string[];
  /** Addresses or CIDR ranges to reject (wins over allow). */
  deny?: string[];
}

type ParsedAddress = ReturnType<typeof ipaddr.parse>;

/** The IPv6-only helpers used to normalize IPv4-mapped addresses. */
interface MappedAddress {
  isIPv4MappedAddress(): boolean;
  toIPv4Address(): ParsedAddress;
}

function normalize(parsed: ParsedAddress): ParsedAddress {
  const candidate = parsed as ParsedAddress & Partial<MappedAddress>;
  if (candidate.isIPv4MappedAddress?.() === true) {
    return candidate.toIPv4Address?.() ?? parsed;
  }
  return parsed;
}

function parseAddress(value: string): ParsedAddress | undefined {
  try {
    return normalize(ipaddr.parse(value));
  } catch {
    return undefined;
  }
}

function contains(address: ParsedAddress, range: string): boolean {
  try {
    if (range.includes("/")) {
      const [network, bits] = ipaddr.parseCIDR(range);
      return address.match(normalize(network), bits);
    }
    const target = parseAddress(range);
    return target !== undefined && address.toString() === target.toString();
  } catch {
    return false;
  }
}

function forbidden(): Response {
  return new Response("Forbidden", {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

/** Define an IP allow/deny middleware. */
export function ipRestriction(options: IpRestrictionOptions = {}): Middleware {
  const { allow, deny } = options;
  return defineMiddleware((ctx, next) => {
    const address = parseAddress(ctx.ip);
    const denied =
      address !== undefined &&
      deny !== undefined &&
      deny.some((range) => contains(address, range));
    if (denied) return forbidden();
    if (allow === undefined) return next();
    const allowed =
      address !== undefined && allow.some((range) => contains(address, range));
    return allowed ? next() : forbidden();
  });
}
