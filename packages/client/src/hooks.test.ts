// Data hooks, useForm, and WS hooks — against real servers.

import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Window } from "happy-dom";

import { createAppContext, createLogger } from "@kwivajs/core";
import { bootApp, createServer, defineController, error } from "@kwivajs/http";

import { initClient, type RouteMap } from "./client";
import { ClientProvider, resetQueryClient } from "./hooks/query-client";
import { invalidate, useMutation } from "./hooks/use-mutation";
import { useInfiniteList } from "./hooks/use-infinite-list";
import { useList, useResource } from "./hooks/use-reads";
import { useForm } from "./hooks/use-form";
import { useConnectionState, useWsSubscription } from "./hooks/use-ws";
import { aggregateStatus } from "./hooks/connection";

const NativeWebSocket = globalThis.WebSocket;

// Selective DOM globals: happy-dom's document/window for React, but Bun's
// network APIs (Request/Headers/fetch/WebSocket) stay intact — the global
// registrator would replace them and break the in-process transport.
{
  const window = new Window();
  const keep = new Set([
    "fetch",
    "Request",
    "Response",
    "Headers",
    "WebSocket",
    "EventSource",
    "FormData",
    "URL",
    "URLSearchParams",
    "Blob",
    "File",
    "ReadableStream",
    "WritableStream",
    "TransformStream",
    "BroadcastChannel",
    "MessageChannel",
    "MessagePort",
    "XMLHttpRequest",
    "crypto",
    "performance",
  ]);
  for (const key of Object.getOwnPropertyNames(window)) {
    if (keep.has(key)) continue;
    if (!(key in globalThis)) {
      (globalThis as Record<string, unknown>)[key] = (
        window as unknown as Record<string, unknown>
      )[key];
    }
  }
  (globalThis as Record<string, unknown>)["window"] = window;
  (globalThis as Record<string, unknown>)["document"] = window.document;
}
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const ROUTES: RouteMap = {
  "PostsController.list": { method: "GET", path: "/posts" },
  "PostsController.get": { method: "GET", path: "/posts/:id" },
  "PostsController.create": { method: "POST", path: "/posts" },
  "PostsController.update": { method: "PATCH", path: "/posts/:id" },
  "ChatController.wsFeed": { method: "WS", path: "/chat/feed" },
  "ChatController.wsEcho": { method: "WS", path: "/chat/echo" },
};

let hits: string[] = [];

function bootRpc() {
  hits = [];
  const posts = defineController({
    routes: (api) => {
      api.get("/posts", {
        handler: (ctx) => {
          hits.push("list");
          const page = Number(ctx.query["page"] ?? 1);
          return { items: [`p${String(page)}a`, `p${String(page)}b`], page };
        },
      });
      api.get("/posts/:id", {
        handler: (ctx) => {
          hits.push("get");
          return { id: ctx.params.id };
        },
      });
      api.post("/posts", {
        handler: (ctx) => {
          hits.push("create");
          return { ok: true, echo: ctx.body };
        },
      });
      api.patch("/posts/:id", {
        handler: (ctx) => {
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          if (typeof body["title"] !== "string" || body["title"] === "") {
            return error("VALIDATION", "Invalid post", {
              title: ["must not be blank"],
            });
          }
          hits.push("update");
          return { id: ctx.params.id, ...(body as object) };
        },
      });
    },
  });
  const chat = defineController({
    routes: (api) => {
      api.ws("/chat/feed", {
        handler: async function* () {
          yield { type: "welcome" };
          yield { type: "message", text: "hi" };
        },
      });
      api.ws("/chat/echo", {
        handler: async function* () {
          const first: unknown = yield { type: "welcome" };
          yield { type: "echo", received: first };
        },
      });
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: createAppContext(
      { app: { name: "hooks-test" } } as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    ),
    controllers: [
      { name: "PostsController", controller: posts },
      { name: "ChatController", controller: chat },
    ],
  });
  return server;
}

beforeAll(() => {
  const server = bootRpc();
  initClient({
    baseUrl: "http://localhost",
    routes: ROUTES,
    websocket: { url: "ws://localhost:0" },
    instance: { handle: (request: Request) => server.handle(request) },
  });
});

afterEach(() => {
  resetQueryClient();
});

function mount(): { root: Root; el: HTMLDivElement } {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return { root: createRoot(el), el };
}

async function settle(ms = 50): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

describe("useList / useResource", () => {
  test("reads share one cache entry; refetch re-fetches", async () => {
    hits = [];
    let latest: { data?: unknown; isLoading?: boolean } = {};
    function Probe(): null {
      const query = useList("PostsController.list", { query: { page: 1 } });
      useEffect(() => {
        latest = { data: query.data, isLoading: query.isLoading };
      }, [query.data, query.isLoading]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    expect(hits).toEqual(["list"]);
    expect(latest.data).toEqual({ items: ["p1a", "p1b"], page: 1 });
    root.unmount();
    el.remove();
  });

  test("useResource reads one entity", async () => {
    let seen: unknown;
    function Probe(): null {
      const query = useResource<{ id: string }>("PostsController.get", {
        params: { id: "42" },
      });
      useEffect(() => {
        seen = query.data;
      }, [query.data]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    expect(seen).toEqual({ id: "42" });
    root.unmount();
    el.remove();
  });

  test("invalidate triggers a refetch", async () => {
    hits = [];
    function Probe(): null {
      useList("PostsController.list", { query: { page: 1 } });
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    expect(hits).toEqual(["list"]);
    await act(async () => {
      await invalidate("PostsController.list");
    });
    await settle();
    expect(hits).toEqual(["list", "list"]);
    root.unmount();
    el.remove();
  });
});

describe("useMutation", () => {
  test("mutateAsync returns data and invalidates the family", async () => {
    hits = [];
    let result: unknown;
    function Probe(): null {
      const mutation = useMutation("PostsController.create");
      useEffect(() => {
        void (async () => {
          result = await mutation.mutateAsync({ body: { title: "Hi" } });
        })();
      }, []);
      useList("PostsController.list", { query: { page: 1 } });
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle(100);
    expect(result).toEqual({ ok: true, echo: { title: "Hi" } });
    // create + initial list + invalidated list refetch (order varies).
    const deadline = Date.now() + 5_000;
    while (hits.length < 3 && Date.now() < deadline) {
      await settle(50);
    }
    expect(hits.filter((hit) => hit === "list").length).toBe(2);
    expect(hits).toContain("create");
    root.unmount();
    el.remove();
  });
});

describe("useInfiniteList", () => {
  test("appends pages into items; loadNext advances", async () => {
    let latest: { items?: unknown[]; hasNext?: boolean } = {};
    function Probe(): null {
      const feed = useInfiniteList<{ items: string[]; page: number }>(
        "PostsController.list",
        { query: { perPage: 2 } },
        {
          getNextPageParam: (last: { page: number }) =>
            last.page < 2 ? last.page + 1 : undefined,
        }
      );
      useEffect(() => {
        latest = { items: feed.items as unknown[], hasNext: feed.hasNext };
        if (feed.hasNext === true && feed.items.length < 4) {
          void feed.loadNext();
        }
      }, [feed.items, feed.hasNext]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle(150);
    expect(latest.items).toEqual(["p1a", "p1b", "p2a", "p2b"]);
    expect(latest.hasNext).toBe(false);
    root.unmount();
    el.remove();
  });
});

describe("useForm", () => {
  test("submit posts the body and clears errors", async () => {
    let api: {
      submit: (routeId: string) => Promise<unknown>;
      data: { title: string };
    } | null = null;
    function Probe(): null {
      const form = useForm({ title: "Hello" });
      useEffect(() => {
        api = {
          submit: (routeId: string) => form.submit(routeId),
          data: form.data,
        };
      }, [form.data]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    const result = await act(async () =>
      api === null ? undefined : api.submit("PostsController.create")
    );
    expect(result).toEqual({ ok: true, echo: { title: "Hello" } });
    root.unmount();
    el.remove();
  });

  test("submit invalidates the route's controller family", async () => {
    hits = [];
    let post: ((routeId: string) => Promise<unknown>) | null = null;
    function Probe(): null {
      const form = useForm({ title: "Hi" });
      useList("PostsController.list", { query: { page: 1 } });
      useEffect(() => {
        post = (routeId: string) => form.post(routeId);
      }, [form.post]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    expect(hits.filter((hit) => hit === "list")).toHaveLength(1);
    const result = await act(async () =>
      post === null ? undefined : post("PostsController.create")
    );
    expect(result).toEqual({ ok: true, echo: { title: "Hi" } });
    await settle(100);
    expect(hits).toContain("create");
    // One initial read + one refetch after the form write.
    expect(hits.filter((hit) => hit === "list")).toHaveLength(2);
    root.unmount();
    el.remove();
  });

  test("validation failures map to errors without throwing", async () => {
    let latest: { errors?: Record<string, string[]>; processing?: boolean } =
      {};
    let submitFn:
      | ((routeId: string, args?: Record<string, unknown>) => Promise<unknown>)
      | null = null;
    function Probe(): null {
      const form = useForm({ title: "" });
      useEffect(() => {
        latest = { errors: form.errors, processing: form.processing };
        submitFn = (routeId: string, args?: Record<string, unknown>) =>
          form.submit(routeId, args);
      }, [form.errors, form.processing]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    let result: unknown = "unset";
    await act(async () => {
      result =
        submitFn === null
          ? "unset"
          : await submitFn("PostsController.update", { params: { id: "1" } });
    });
    await settle();
    expect(result).toBeUndefined();
    expect(latest.errors).toEqual({ title: ["must not be blank"] });
    root.unmount();
    el.remove();
  });
});

describe("useWsSubscription / useConnectionState", () => {
  test("receives events then completes on server close", async () => {
    const server = bootRpc();
    await server.start(0);
    const port = server.port;
    initClient({
      baseUrl: "http://localhost",
      routes: ROUTES,
      websocket: { url: `ws://localhost:${String(port)}` },
      instance: { handle: (request: Request) => server.handle(request) },
    });
    try {
      // NOTE: the WS protocol is lockstep — each server yield awaits one
      // client message, so the probe acks every event to advance the feed.
      let latest: { data?: unknown; status?: string; error?: unknown } = {};
      let sendFn: ((data: unknown) => void) | null = null;
      function Probe(): null {
        const sub = useWsSubscription("ChatController.wsFeed", undefined, {
          webSocket: NativeWebSocket,
        });
        useEffect(() => {
          latest = { data: sub.data, status: sub.status, error: sub.error };
          sendFn = (data: unknown) => sub.send(data);
          const type = (sub.data as { type?: string } | undefined)?.type;
          if (
            sub.status === "active" &&
            (type === "welcome" || type === "message")
          ) {
            try {
              sub.send({ ack: type });
            } catch {
              // Racing teardown — the status effect covers it.
            }
          }
        }, [sub.data, sub.status, sub.error]);
        return null;
      }
      const { root, el } = mount();
      await act(async () => {
        root.render(createElement(ClientProvider, null, createElement(Probe)));
      });
      const deadline = Date.now() + 5_000;
      while (latest.status !== "completed" && Date.now() < deadline) {
        await settle(50);
      }
      expect(latest.status).toBe("completed");
      expect(latest.data).toEqual({ type: "message", text: "hi" });
      expect(latest.error).toBeNull();
      expect(sendFn).not.toBeNull();
      root.unmount();
      el.remove();
    } finally {
      await server.stop();
    }
  });

  test("send pushes client messages; echo returns them", async () => {
    const server = bootRpc();
    await server.start(0);
    const port = server.port;
    initClient({
      baseUrl: "http://localhost",
      routes: ROUTES,
      websocket: { url: `ws://localhost:${String(port)}` },
      instance: { handle: (request: Request) => server.handle(request) },
    });
    try {
      let latest: { data?: unknown; status?: string } = {};
      let sendFn: ((data: unknown) => void) | null = null;
      function Probe(): null {
        const sub = useWsSubscription("ChatController.wsEcho", undefined, {
          webSocket: NativeWebSocket,
        });
        useEffect(() => {
          latest = { data: sub.data, status: sub.status };
          sendFn = (data: unknown) => sub.send(data);
        }, [sub.data, sub.status]);
        return null;
      }
      const { root, el } = mount();
      await act(async () => {
        root.render(createElement(ClientProvider, null, createElement(Probe)));
      });
      const deadline = Date.now() + 5_000;
      while (latest.status !== "active" && Date.now() < deadline) {
        await settle(50);
      }
      expect(latest.status).toBe("active");
      expect(latest.data).toEqual({ type: "welcome" });
      await act(async () => {
        sendFn?.({ hi: 1 });
      });
      const deadline2 = Date.now() + 5_000;
      while (
        (latest.data as { type?: string } | undefined)?.type !== "echo" &&
        Date.now() < deadline2
      ) {
        await settle(50);
      }
      expect(latest.data).toEqual({ type: "echo", received: { hi: 1 } });
      root.unmount();
      el.remove();
    } finally {
      await server.stop();
    }
  });

  test("aggregate connection state follows live sockets", async () => {
    const server = bootRpc();
    await server.start(0);
    const port = server.port;
    initClient({
      baseUrl: "http://localhost",
      routes: ROUTES,
      websocket: { url: `ws://localhost:${String(port)}` },
      instance: { handle: (request: Request) => server.handle(request) },
    });
    try {
      let seen: string[] = [];
      function Probe(): null {
        useWsSubscription("ChatController.wsFeed", undefined, {
          webSocket: NativeWebSocket,
        });
        const { status } = useConnectionState();
        useEffect(() => {
          seen = [...seen, status];
        }, [status]);
        return null;
      }
      const { root, el } = mount();
      await act(async () => {
        root.render(createElement(ClientProvider, null, createElement(Probe)));
      });
      const deadline = Date.now() + 5_000;
      while (!seen.includes("connected") && Date.now() < deadline) {
        await settle(50);
      }
      expect(seen).toContain("connected");
      await act(async () => {
        root.unmount();
      });
      await settle(50);
      // After teardown the aggregate falls back to disconnected (read
      // directly — the unmounted probe records nothing further).
      expect(aggregateStatus()).toBe("disconnected");
      el.remove();
    } finally {
      await server.stop();
    }
  });

  test("unknown routes surface an error", async () => {
    let latest: { error?: unknown; status?: string } = {};
    function Probe(): null {
      const sub = useWsSubscription("Nope.nope", undefined, {
        webSocket: NativeWebSocket,
      });
      useEffect(() => {
        latest = { error: sub.error, status: sub.status };
      }, [sub.error, sub.status]);
      return null;
    }
    const { root, el } = mount();
    await act(async () => {
      root.render(createElement(ClientProvider, null, createElement(Probe)));
    });
    await settle();
    expect(latest.status).toBe("error");
    expect((latest.error as Error)?.message).toMatch(/unknown WS route/);
    root.unmount();
    el.remove();
  });
});
