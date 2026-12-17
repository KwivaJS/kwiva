// Cache keys — method + path + allowlisted query/headers, tenant in-flight.

import { describe, expect, test } from "bun:test";
import { runWithTenant } from "@kwivajs/core";

import { inflightKey, responseCacheKey, shortHash } from "./key";
import { resolveCacheRule } from "./options";

const rule = resolveCacheRule({ allowQuery: ["page", "tag"] });

describe("responseCacheKey", () => {
  test("ignores the query when none is allowlisted", () => {
    const plain = resolveCacheRule({});
    const a = responseCacheKey(new Request("http://localhost/list?a=1"), plain);
    const b = responseCacheKey(new Request("http://localhost/list?b=2"), plain);
    expect(a).toBe(b);
    expect(a).toBe("http:GET:/list");
  });

  test("keeps allowlisted params grouped by name, values in request order", () => {
    const key = responseCacheKey(
      new Request("http://localhost/list?tag=b&page=2&tag=a&utm=x"),
      rule
    );
    expect(key).toBe("http:GET:/list:page=2&tag=b&tag=a");
  });

  test("methods never share a key", () => {
    const get = responseCacheKey(new Request("http://localhost/x"), rule);
    const head = responseCacheKey(
      new Request("http://localhost/x", { method: "HEAD" }),
      rule
    );
    expect(get).not.toBe(head);
  });

  test("allowlisted credentials are hashed into the key", () => {
    const open = resolveCacheRule({});
    const keyed = resolveCacheRule({ allowAuthorization: true });
    const request = (token: string) =>
      new Request("http://localhost/me", {
        headers: { authorization: `Bearer ${token}` },
      });
    expect(responseCacheKey(request("a"), open)).toBe(
      responseCacheKey(request("b"), open)
    );
    expect(responseCacheKey(request("a"), keyed)).not.toBe(
      responseCacheKey(request("b"), keyed)
    );
    expect(responseCacheKey(request("a"), keyed)).toContain(
      shortHash("Bearer a")
    );
  });

  test("varies headers participate in the key", () => {
    const varied = resolveCacheKeyWithVary();
    const key = responseCacheKey(
      new Request("http://localhost/x", {
        headers: { "accept-language": "fr" },
      }),
      varied
    );
    expect(key).toContain("accept-language=");
  });
});

function resolveCacheKeyWithVary() {
  return resolveCacheRule({ varies: ["accept-language"] });
}

describe("inflightKey", () => {
  test("carries the ambient tenant so tenants never share a promise", () => {
    const plain = inflightKey("http:GET:/x");
    const tenant = runWithTenant({ tenantId: "acme" }, () =>
      inflightKey("http:GET:/x")
    );
    expect(tenant).not.toBe(plain);
    expect(tenant.endsWith("http:GET:/x")).toBe(true);
  });
});
