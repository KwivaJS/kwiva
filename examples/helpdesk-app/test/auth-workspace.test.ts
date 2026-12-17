// Real Better Auth integration: sign up over the mounted BA handler, resolve
// the session, ensure the app profile bridge, and create a workspace.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { User } from "#/modules/workspace/models/user";
import { bootServer, request, teardown } from "./harness";
import type { BootedRoot } from "@kwivajs/testing/boot";

let app: BootedRoot;

function cookieOf(response: Response): string {
  const headers =
    (
      response.headers as unknown as { getSetCookie?: () => string[] }
    ).getSetCookie?.() ?? [];
  return headers
    .filter((header) => header.startsWith("kwiva_session="))
    .map((header) => header.split(";")[0] ?? "")
    .join("; ");
}

async function signUp(): Promise<{ cookie: string; userId: string }> {
  const response = await request(app, "/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `ba-${crypto.randomUUID()}@example.com`,
      password: "password123",
      name: "BA Probe",
    }),
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user?: { id?: string } };
  const userId = body.user?.id;
  expect(typeof userId).toBe("string");
  return { cookie: cookieOf(response), userId: userId ?? "" };
}

beforeAll(async () => {
  app = await bootServer();
}, 30_000);

afterAll(async () => {
  await teardown(app);
});

describe("Better Auth + app bridge", () => {
  test("sign-up resolves a session and creates one workspace", async () => {
    const { cookie, userId } = await signUp();
    expect(cookie).toContain("kwiva_session=");

    const session = await request(app, "/api/auth/get-session", {
      headers: { cookie },
    });
    expect(session.status).toBe(200);
    const resolved = (await session.json()) as { user?: { id?: string } };
    expect(resolved.user?.id).toBe(userId);

    const created = await request(app, "/api/desk/workspaces", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        name: "Probe Workspace",
        slug: `probe-${crypto.randomUUID().slice(0, 8)}`,
      }),
    });
    expect(created.status).toBe(201);
    const workspace = (await created.json()) as { id?: string };
    expect(typeof workspace.id).toBe("string");

    // LoadSessionMiddleware ran ProfileService with the BA user id.
    const profile = await User.find(userId);
    expect(profile).not.toBeNull();
    expect(profile?.id).toBe(userId);
  });
});
