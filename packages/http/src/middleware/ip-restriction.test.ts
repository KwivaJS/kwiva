import { describe, expect, test } from "bun:test";

import { ipRestriction, type IpRestrictionOptions } from "./ip-restriction";
import type { HttpContext } from "../pipeline/context";

function ctxFor(ip: string): HttpContext {
  return { ip } as unknown as HttpContext;
}

async function run(
  ip: string,
  options: IpRestrictionOptions
): Promise<{ result: unknown; continued: boolean }> {
  let continued = false;
  const result = await ipRestriction(options).step(ctxFor(ip), () => {
    continued = true;
    return "continued";
  });
  return { result, continued };
}

describe("ipRestriction", () => {
  test("allows an address inside the allowlist CIDR", async () => {
    const { continued } = await run("10.1.2.3", { allow: ["10.0.0.0/8"] });
    expect(continued).toBe(true);
  });

  test("rejects an address outside the allowlist", async () => {
    const { result, continued } = await run("192.168.1.5", {
      allow: ["10.0.0.0/8"],
    });
    expect(continued).toBe(false);
    expect((result as Response).status).toBe(403);
  });

  test("deny wins over allow", async () => {
    const { result, continued } = await run("10.1.2.3", {
      allow: ["10.0.0.0/8"],
      deny: ["10.1.0.0/16"],
    });
    expect(continued).toBe(false);
    expect((result as Response).status).toBe(403);
  });

  test("deny-only blocks a match and passes everything else", async () => {
    const blocked = await run("10.1.2.3", { deny: ["10.1.0.0/16"] });
    expect(blocked.continued).toBe(false);
    const passed = await run("10.2.0.1", { deny: ["10.1.0.0/16"] });
    expect(passed.continued).toBe(true);
  });

  test("restricts nothing without lists", async () => {
    const { continued } = await run("203.0.113.9", {});
    expect(continued).toBe(true);
  });

  test("matches a plain address entry", async () => {
    const { continued } = await run("203.0.113.9", {
      allow: ["203.0.113.9"],
    });
    expect(continued).toBe(true);
    const blocked = await run("203.0.113.10", { allow: ["203.0.113.9"] });
    expect(blocked.continued).toBe(false);
  });

  test("matches IPv6 CIDRs", async () => {
    const { continued } = await run("2001:db8::1", {
      allow: ["2001:db8::/32"],
    });
    expect(continued).toBe(true);
    const blocked = await run("2001:db9::1", { allow: ["2001:db8::/32"] });
    expect(blocked.continued).toBe(false);
  });

  test("fails closed for an unparseable address under an allowlist", async () => {
    const { result } = await run("unknown", { allow: ["10.0.0.0/8"] });
    expect((result as Response).status).toBe(403);
  });
});
