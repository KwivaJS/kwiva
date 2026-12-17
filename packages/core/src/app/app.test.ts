// Application runtime: boot/lifecycle, in-process requests, instance
// isolation, boot-failure disposal, aggregated close, provider visibility,
// per-request provider scope.

import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { currentScope } from "../context/scope";
import { createApp } from "./app";
import { defineProvider } from "./providers/define-provider";
import { ProviderVisibilityError } from "./providers/graph";
import { providerOverride } from "./providers/runtime";

function makeRoot(): string {
  return mkdtempSync(join(tmpdir(), "kwiva-app-"));
}

function write(root: string, relative: string, content: string): void {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

describe("createApp", () => {
  test("boots config and context, then serves in-process requests", async () => {
    const root = makeRoot();
    try {
      write(root, "src/config/app.ts", 'export default { name: "fixture" };\n');
      const seen: Array<Request | undefined> = [];
      const app = createApp(
        { name: "fixture", state: { declared: true } },
        {
          root,
          env: { APP_PORT: "4000" },
          fetch: (request) => {
            seen.push(currentScope()?.request);
            return new Response(`ok ${request.url}`);
          },
        }
      );

      expect(app.state).toBe("Created");
      await app.boot();
      expect(app.state).toBe("Ready");
      expect(app.config["app"]).toMatchObject({ name: "fixture", port: 4000 });
      expect(app.appCtx.state["declared"]).toBe(true);

      const response = await app.request("/health");
      expect(await response.text()).toBe("ok http://localhost/health");
      expect(seen[0]).toBeInstanceOf(Request);
      expect(currentScope()).toBeUndefined();

      const report = await app.close();
      expect(report.state).toBe("Closed");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("two app instances are isolated with different providers and overrides", async () => {
    const root = makeRoot();
    try {
      const Shared = defineProvider({
        name: "Shared",
        use: () => ({ tag: "real" }),
      });
      const one = createApp(
        { name: "one", providers: [Shared] },
        {
          root,
          overrides: [providerOverride(Shared, { tag: "one" })],
        }
      );
      const two = createApp({ name: "two", providers: [Shared] }, { root });

      await one.boot();
      await two.boot();
      expect(one.providers.resolve(Shared)).toEqual({ tag: "one" });
      expect(two.providers.resolve(Shared)).toEqual({ tag: "real" });
      // A singleton created by one app is not known to the other.
      expect(one.providers.size).toBe(0);

      await one.close();
      await two.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a boot failure lands in Failed and disposes acquired resources", async () => {
    const root = makeRoot();
    try {
      const events: string[] = [];
      const app = createApp(
        { name: "failing" },
        {
          root,
          phases: [
            {
              name: "acquire",
              run: () => {
                events.push("acquire");
                return () => {
                  events.push("dispose");
                };
              },
            },
            {
              name: "broken",
              run: () => {
                throw new Error("boom");
              },
            },
          ],
        }
      );

      await expect(app.boot()).rejects.toThrow("boom");
      expect(app.state).toBe("Failed");
      expect(events).toEqual(["acquire", "dispose"]);

      const report = await app.close();
      expect(report.state).toBe("Closed");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("close aggregates errors from every disposer and is idempotent", async () => {
    const root = makeRoot();
    try {
      const app = createApp(
        { name: "closing" },
        {
          root,
          disposers: [
            () => {
              throw new Error("first");
            },
            () => {
              throw new Error("second");
            },
          ],
        }
      );
      await app.boot();

      const report = await app.close();
      expect(report.state).toBe("Closed");
      expect(report.errors.map((error) => (error as Error).message)).toEqual([
        "second",
        "first",
      ]);
      expect(await app.close()).toBe(report);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a module visibility violation aborts boot", async () => {
    const root = makeRoot();
    try {
      const Db = defineProvider({ name: "Db", use: () => ({}) });
      const Internal = defineProvider({ name: "Internal", use: () => ({}) });
      const Leaky = defineProvider({
        name: "Leaky",
        inject: { internal: Internal },
        use: () => ({}),
      });
      const app = createApp(
        { name: "visibility" },
        {
          root,
          providerModules: [
            { name: "data", providers: [Db, Internal], exports: [Db] },
            { name: "billing", providers: [Leaky] },
          ],
        }
      );

      await expect(app.boot()).rejects.toBeInstanceOf(ProviderVisibilityError);
      expect(app.state).toBe("Failed");
      await app.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("request-scoped providers live for one request and are disposed", async () => {
    const root = makeRoot();
    try {
      let builds = 0;
      const disposed: number[] = [];
      const PerRequest = defineProvider({
        name: "PerRequest",
        lifetime: "request",
        use: () => ({ id: (builds += 1) }),
        dispose: (value) => {
          disposed.push(value.id);
        },
      });
      const seen: number[] = [];
      const app = createApp(
        { name: "scope", providers: [PerRequest] },
        {
          root,
          fetch: (_request, scope) => {
            const first = scope.resolve(PerRequest);
            expect(scope.resolve(PerRequest)).toBe(first);
            seen.push(first.id);
            return new Response("ok");
          },
        }
      );
      await app.boot();

      await app.request("/first");
      await app.request("/second");

      expect(seen).toEqual([1, 2]);
      expect(disposed).toEqual([1, 2]);
      await app.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("request() requires a live app; the default handler answers 404", async () => {
    const root = makeRoot();
    try {
      const app = createApp({ name: "plain" }, { root });
      await expect(app.request("/")).rejects.toThrow(/booted app/);

      await app.boot();
      const response = await app.request("/missing");
      expect(response.status).toBe(404);

      await app.close();
      await expect(app.request("/")).rejects.toThrow(/booted app/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
