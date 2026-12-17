import { describe, expect, test } from "bun:test";

import { csp, cspNonceFor, type CspOptions } from "./csp";
import type { HttpContext } from "../pipeline/context";

function fakeCtx(): {
  ctx: HttpContext;
  staged: Record<string, string>;
} {
  const staged: Record<string, string> = {};
  const ctx = {
    request: new Request("http://localhost/"),
    header(name: string, value: string) {
      staged[name] = value;
    },
  } as unknown as HttpContext;
  return { ctx, staged };
}

async function run(options: CspOptions): Promise<{
  ctx: HttpContext;
  policy: string;
}> {
  const { ctx, staged } = fakeCtx();
  await csp(options).step(ctx, () => undefined);
  return { ctx, policy: staged["Content-Security-Policy"] ?? "" };
}

describe("csp", () => {
  test("serializes directives", async () => {
    const { policy } = await run({
      directives: {
        defaultSrc: "'self'",
        scriptSrc: ["'self'", "https://cdn.example"],
        imgSrc: ["'self'", "data:"],
        upgradeInsecureRequests: true,
        objectSrc: false,
      },
    });
    expect(policy).toBe(
      "default-src 'self'; script-src 'self' https://cdn.example; " +
        "img-src 'self' data:; upgrade-insecure-requests"
    );
  });

  test("generates and stores a nonce when nonce is true", async () => {
    const { ctx, policy } = await run({
      directives: { defaultSrc: "'self'", scriptSrc: "'self'" },
      nonce: true,
    });
    const nonce = cspNonceFor(ctx);
    expect(nonce).toBeDefined();
    expect(policy).toContain(`script-src 'self' 'nonce-${nonce}'`);
  });

  test("adds script-src when the nonce has no directive to join", async () => {
    const { ctx, policy } = await run({
      directives: { defaultSrc: "'self'" },
      nonce: "fixed",
    });
    expect(policy).toBe("default-src 'self'; script-src 'nonce-fixed'");
    expect(cspNonceFor(ctx)).toBe("fixed");
  });

  test("resolves a nonce function per request", async () => {
    const { ctx, policy } = await run({
      directives: { scriptSrc: "'self'" },
      nonce: (requestCtx) => `n-${requestCtx.request.url.length}`,
    });
    const expected = `n-${ctx.request.url.length}`;
    expect(policy).toContain(`'nonce-${expected}'`);
    expect(cspNonceFor(ctx)).toBe(expected);
  });

  test("leaves the nonce map empty without a nonce option", async () => {
    const { ctx, policy } = await run({ directives: { defaultSrc: "'self'" } });
    expect(policy).toBe("default-src 'self'");
    expect(cspNonceFor(ctx)).toBeUndefined();
  });
});
