// `auth.authorization.policies` is applied, app-scoped, and disposable.

import { describe, expect, test } from "bun:test";

import {
  createLogger,
  stashAuthScope,
  type AppContext,
  type RequestContext,
  type User,
} from "@kwivajs/core";
import type { HttpContext } from "@kwivajs/http";

import { requireAuth } from "./middleware/require-auth";
import { definePolicy } from "./policy/define-policy";
import { policyRegistryOf } from "./policy/registry";
import { createAuthRuntime } from "./runtime";
import type { AuthInstance } from "./server/instance";

const ADA: User = { id: "ada" };

const PostPolicy = definePolicy({
  view: () => true,
  delete: () => false,
});

const CommentPolicy = definePolicy({ view: () => true });

function fakeApp(config: Record<string, unknown> = {}): AppContext {
  return {
    config,
    services: {},
    state: {},
    decorate: {},
    resolve: {},
    logger: createLogger({ level: "error" }),
  };
}

function fakeInstance(user: User = ADA): AuthInstance {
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

function signedInContext(app: AppContext): RequestContext {
  const ctx = { context: app } as unknown as RequestContext;
  stashAuthScope(ctx, { user: ADA });
  return ctx;
}

describe("authorization.policies from config", () => {
  test("createAuthRuntime installs the config registry on the app", () => {
    const app = fakeApp();
    const runtime = createAuthRuntime({
      config: { authorization: { policies: { posts: PostPolicy } } },
      instance: fakeInstance(),
    });
    runtime.install(app);
    try {
      expect(policyRegistryOf(app)?.resolve("posts")).toBe(PostPolicy);
      const ctx = signedInContext(app);
      expect(app.permissions?.can(ctx, "posts.view")).toBe(true);
      expect(app.permissions?.can(ctx, "posts.delete")).toBe(false);
    } finally {
      runtime.dispose();
    }
  });

  test("runtime policies and config policies compose", () => {
    const app = fakeApp();
    const runtime = createAuthRuntime({
      config: { authorization: { policies: { posts: PostPolicy } } },
      policies: { comments: CommentPolicy },
      instance: fakeInstance(),
    });
    runtime.install(app);
    try {
      const ctx = signedInContext(app);
      expect(app.permissions?.can(ctx, "posts.view")).toBe(true);
      expect(app.permissions?.can(ctx, "comments.view")).toBe(true);
    } finally {
      runtime.dispose();
    }
  });

  test("registries are app-scoped, not process-global", () => {
    const appA = fakeApp();
    const appB = fakeApp();
    const runtimeA = createAuthRuntime({
      config: { authorization: { policies: { posts: PostPolicy } } },
      instance: fakeInstance(),
    });
    const runtimeB = createAuthRuntime({
      config: { authorization: { policies: { comments: CommentPolicy } } },
      instance: fakeInstance(),
    });
    runtimeA.install(appA);
    runtimeB.install(appB);
    try {
      expect(policyRegistryOf(appA)).not.toBe(policyRegistryOf(appB));
      expect(policyRegistryOf(appA)?.resolve("posts")).toBe(PostPolicy);
      expect(policyRegistryOf(appA)?.resolve("comments")).toBeUndefined();
      expect(policyRegistryOf(appB)?.resolve("comments")).toBe(CommentPolicy);
      expect(policyRegistryOf(appB)?.resolve("posts")).toBeUndefined();
    } finally {
      runtimeA.dispose();
      runtimeB.dispose();
    }
  });

  test("dispose releases the app-scoped registry", () => {
    const app = fakeApp();
    const runtime = createAuthRuntime({
      config: { authorization: { policies: { posts: PostPolicy } } },
      instance: fakeInstance(),
    });
    runtime.install(app);
    runtime.dispose();
    expect(policyRegistryOf(app)).toBeUndefined();
  });

  test("requireAuth applies authorization.policies from the config section", async () => {
    const app = fakeApp({
      auth: { authorization: { policies: { posts: PostPolicy } } },
    });
    app.state["auth"] = fakeInstance();
    let ctxCan: ((ability: string, resource?: unknown) => boolean) | undefined;
    const ctx = {
      request: new Request("http://localhost/"),
      context: app,
    } as unknown as HttpContext;
    await requireAuth().step(ctx, (extended) => {
      ctxCan = extended?.can;
    });
    expect(ctxCan?.("posts.view")).toBe(true);
    expect(ctxCan?.("posts.delete")).toBe(false);
  });
});
