import { describe, expect, test } from "bun:test";

import { secureHeaders } from "./secure-headers";
import type { HttpContext } from "../pipeline/context";

interface FakeCtx {
  ctx: HttpContext;
  staged: Record<string, string>;
}

function fakeCtx(): FakeCtx {
  const staged: Record<string, string> = {};
  const ctx = {
    request: new Request("http://localhost/"),
    header(name: string, value: string) {
      staged[name] = value;
    },
  } as unknown as HttpContext;
  return { ctx, staged };
}

async function run(
  middleware: ReturnType<typeof secureHeaders>,
  { ctx }: FakeCtx
): Promise<void> {
  await middleware.step(ctx, () => undefined);
}

describe("secureHeaders", () => {
  test("sets the production defaults", async () => {
    const fake = fakeCtx();
    await run(secureHeaders(), fake);
    expect(fake.staged).toEqual({
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
  });

  test("overrides and disables individual headers", async () => {
    const fake = fakeCtx();
    await run(
      secureHeaders({
        hsts: "max-age=60",
        frameOptions: "SAMEORIGIN",
        permissionsPolicy: false,
      }),
      fake
    );
    expect(fake.staged["Strict-Transport-Security"]).toBe("max-age=60");
    expect(fake.staged["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(fake.staged["Permissions-Policy"]).toBeUndefined();
    expect(fake.staged["X-Content-Type-Options"]).toBe("nosniff");
  });

  test("can disable every header", async () => {
    const fake = fakeCtx();
    await run(
      secureHeaders({
        hsts: false,
        contentTypeOptions: false,
        frameOptions: false,
        referrerPolicy: false,
        permissionsPolicy: false,
      }),
      fake
    );
    expect(fake.staged).toEqual({});
  });
});
