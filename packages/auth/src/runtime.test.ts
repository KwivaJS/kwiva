import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwiva/core";

import { definePolicy } from "./policy";
import { createAuthRuntime } from "./runtime";

const PostsPolicy = definePolicy({ read: () => true, update: () => false });

describe("createAuthRuntime", () => {
  test("owns seams, installs permissions, and disposes registrations", () => {
    const runtime = createAuthRuntime({
      secret: "test-secret-32-chars-minimum-here!",
      policies: { posts: PostsPolicy },
      trustProxy: false,
    });
    expect(runtime.controllerOptions.secret).toBe(
      "test-secret-32-chars-minimum-here!"
    );
    expect(runtime.controllerOptions.trustProxy).toBe(false);
    expect(runtime.users).toBeDefined();
    expect(runtime.store).toBeDefined();

    const app = createAppContext(
      { app: { name: "auth-runtime" } } as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    );
    runtime.install(app);
    expect(app.permissions?.can({} as never, "posts.read")).toBe(true);
    expect(app.permissions?.can({} as never, "posts.update")).toBe(false);
    runtime.dispose();
  });
});
