// One precedence, three surfaces: the HTTP route-permission checker, MCP's
// ambient `can`, and the panel's `ctx.can` (installed by requireAuth).
//
// The panel contract is mirrored locally because @kwivajs/auth must not depend
// on @kwivajs/panel; `canWithSession` there is exactly `can?.(ability, resource)`.

import { describe, expect, test } from "bun:test";

import {
  createLogger,
  runWithAuth,
  stashAuthScope,
  type AppContext,
  type AuthScope,
  type RequestContext,
  type User,
} from "@kwivajs/core";
import type { HttpContext, Middleware } from "@kwivajs/http";

import type { AuthAuthorizationConfig } from "../config";
import { requireAuth } from "../middleware/require-auth";
import { can } from "../policy/dispatch";
import { installPermissionChecker } from "../policy/permission-checker";
import { definePolicy } from "../policy/define-policy";
import { PolicyRegistry } from "../policy/registry";
import type { AuthInstance } from "../server/instance";
import { permissionView } from "./bridge";

const ADA: User = { id: "ada" };
const EDITOR: User = { id: "editor", role: "editor" };

const PostPolicy = definePolicy({
  view: () => true,
  delete: () => false,
});

const AUTHORIZATION: AuthAuthorizationConfig = {
  abilities: { "posts.publish": { resource: "post", actions: ["publish"] } },
  roles: { editor: { post: ["publish"] } },
};

const registry = new PolicyRegistry();
registry.register({ posts: PostPolicy });

function fakeApp(): AppContext {
  return {
    config: {},
    services: {},
    state: {},
    decorate: {},
    resolve: {},
    logger: createLogger({ level: "error" }),
  };
}

function fakeInstance(user: User): AuthInstance {
  return {
    handler: async () => new Response(null, { status: 204 }),
    api: {
      getSession: async () => ({
        user,
        session: {
          id: "session-1",
          userId: user.id,
          expiresAt: Date.now() + 60_000,
        },
      }),
    },
  };
}

function rolesOf(user: User): string[] {
  const role = user["role"];
  return typeof role === "string" && role !== "" ? role.split(",") : [];
}

/** The scope requireAuth would build for this user. */
function scopeFor(user: User): AuthScope {
  const roles = rolesOf(user);
  return {
    user,
    policies: registry,
    roles,
    permissions: permissionView(AUTHORIZATION, { roles }),
  };
}

/** HTTP: the route-permission seam installed on the app context. */
function httpCan(user: User, ability: string): boolean {
  const app = fakeApp();
  installPermissionChecker(app, registry);
  const ctx = { context: app } as unknown as RequestContext;
  stashAuthScope(ctx, scopeFor(user));
  return app.permissions?.can(ctx, ability) === true;
}

/** MCP: ambient `can` inside the request auth scope. */
function mcpCan(user: User, ability: string): boolean {
  return runWithAuth(scopeFor(user), () => can(ability));
}

/** Panel mirror of `canWithSession` from @kwivajs/panel. */
function canWithSession(
  check: ((ability: string, resource?: unknown) => boolean) | undefined,
  ability: string
): boolean {
  return check === undefined ? false : check(ability);
}

/** Panel: `ctx.can` as installed by requireAuth. */
async function panelCan(user: User, ability: string): Promise<boolean> {
  const middleware: Middleware = requireAuth({
    auth: fakeInstance(user),
    policies: registry,
    authorization: AUTHORIZATION,
  });
  let ctxCan: ((ability: string, resource?: unknown) => boolean) | undefined;
  const ctx = {
    request: new Request("http://localhost/"),
    context: fakeApp(),
  } as unknown as HttpContext;
  await middleware.step(ctx, (extended) => {
    ctxCan = extended?.can;
  });
  return canWithSession(ctxCan, ability);
}

const cases: Array<{ user: User; ability: string; expected: boolean }> = [
  { user: ADA, ability: "posts.view", expected: true },
  { user: ADA, ability: "posts.delete", expected: false },
  { user: EDITOR, ability: "posts.publish", expected: true },
  { user: EDITOR, ability: "posts.archive", expected: false },
  { user: ADA, ability: "comments.view", expected: false },
];

describe("HTTP / MCP / panel parity", () => {
  for (const row of cases) {
    test(`${row.ability} for ${row.user.id}`, async () => {
      expect(httpCan(row.user, row.ability)).toBe(row.expected);
      expect(mcpCan(row.user, row.ability)).toBe(row.expected);
      expect(await panelCan(row.user, row.ability)).toBe(row.expected);
    });
  }
});
