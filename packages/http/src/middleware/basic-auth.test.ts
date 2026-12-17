import { describe, expect, test } from "bun:test";

import { basicAuth, type BasicAuthOptions } from "./basic-auth";
import type { HttpContext } from "../pipeline/context";

function authorization(user: string, pass: string): string {
  return `Basic ${btoa(`${user}:${pass}`)}`;
}

function fakeCtx(header?: string): HttpContext {
  const headers: Record<string, string> = {};
  if (header !== undefined) headers["authorization"] = header;
  const request = new Request("http://localhost/", { headers });
  return { request, headers } as unknown as HttpContext;
}

async function run(
  options: BasicAuthOptions,
  header?: string
): Promise<{ result: unknown; continued: boolean }> {
  let continued = false;
  const result = await basicAuth(options).step(fakeCtx(header), () => {
    continued = true;
    return "continued";
  });
  return { result, continued };
}

const USERS = { alice: "secret", bob: "hunter2" };

describe("basicAuth", () => {
  test("accepts valid credentials from the users map", async () => {
    const { result, continued } = await run(
      { users: USERS },
      authorization("alice", "secret")
    );
    expect(continued).toBe(true);
    expect(result).toBe("continued");
  });

  test("rejects a wrong password with a challenge", async () => {
    const { result, continued } = await run(
      { users: USERS },
      authorization("alice", "wrong")
    );
    expect(continued).toBe(false);
    const response = result as Response;
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'Basic realm="Restricted"'
    );
  });

  test("does not accept another user's password", async () => {
    const { continued } = await run(
      { users: USERS },
      authorization("bob", "secret")
    );
    expect(continued).toBe(false);
  });

  test("rejects an unknown user", async () => {
    const { continued } = await run(
      { users: USERS },
      authorization("carol", "secret")
    );
    expect(continued).toBe(false);
  });

  test("rejects a missing header", async () => {
    const { result } = await run({ users: USERS });
    expect((result as Response).status).toBe(401);
  });

  test("rejects a malformed or non-basic header", async () => {
    expect((await run({ users: USERS }, "Basic !!!")).continued).toBe(false);
    expect((await run({ users: USERS }, "Bearer token")).continued).toBe(false);
    expect((await run({ users: USERS }, "Basic")).continued).toBe(false);
  });

  test("supports a synchronous verifier", async () => {
    const seen: Array<[string, string]> = [];
    const { continued } = await run(
      {
        verify: (user, pass) => {
          seen.push([user, pass]);
          return user === "dana" && pass === "pw";
        },
      },
      authorization("dana", "pw")
    );
    expect(continued).toBe(true);
    expect(seen).toEqual([["dana", "pw"]]);
  });

  test("supports an async verifier and a custom realm", async () => {
    const ok = await run(
      { realm: "Admin", verify: async (user) => user === "root" },
      authorization("root", "anything")
    );
    expect(ok.continued).toBe(true);
    const denied = await run(
      { realm: "Admin", verify: async () => false },
      authorization("root", "anything")
    );
    const response = denied.result as Response;
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'Basic realm="Admin"'
    );
  });

  test("decodes UTF-8 credentials", async () => {
    const encoded = btoa(
      String.fromCharCode(...new TextEncoder().encode("älice:päss"))
    );
    let seen: [string, string] | undefined;
    await run(
      {
        verify: (user, pass) => {
          seen = [user, pass];
          return true;
        },
      },
      `Basic ${encoded}`
    );
    expect(seen).toEqual(["älice", "päss"]);
  });
});
