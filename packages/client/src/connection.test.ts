// WebSocket reconnect policy: direct `connectRoute` calls resolve the
// configured policy, and per-call overrides win field by field.

import { afterEach, describe, expect, test } from "bun:test";

import { initClient, resetClient } from "./client";
import { connectRoute, type ConnectRouteOptions } from "./hooks/connection";

const ROUTES = {
  "ChatController.feed": { method: "WS", path: "/chat/feed" },
};

/** Socket that drops abnormally right after it opens. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  static readonly OPEN = 1;

  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
    queueMicrotask(() => {
      this.onclose?.({ code: 1006 } as CloseEvent);
    });
  }

  close(): void {}

  send(): void {}
}

const fakeWebSocket = FakeSocket as unknown as typeof WebSocket;

function connect(
  overrides: Partial<ConnectRouteOptions> = {}
): ReturnType<typeof connectRoute> {
  return connectRoute("ChatController.feed", undefined, {
    baseUrl: "ws://localhost",
    routes: ROUTES,
    webSocket: fakeWebSocket,
    ...overrides,
  });
}

function tick(ms = 40): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("connectRoute reconnect policy", () => {
  afterEach(() => {
    resetClient();
    FakeSocket.instances = [];
  });

  test("the configured policy applies to direct calls", async () => {
    initClient({
      baseUrl: "http://localhost",
      routes: ROUTES,
      websocket: {
        url: "ws://localhost",
        reconnect: { delay: 0, maxAttempts: 2 },
      },
    });
    const socket = connect();
    await tick();
    expect(FakeSocket.instances).toHaveLength(2);
    socket.close();
  });

  test("per-call options win over the configured policy", async () => {
    initClient({
      baseUrl: "http://localhost",
      routes: ROUTES,
      websocket: {
        url: "ws://localhost",
        reconnect: { delay: 0, maxAttempts: 5 },
      },
    });
    const socket = connect({ reconnect: { maxAttempts: 1 } });
    await tick();
    expect(FakeSocket.instances).toHaveLength(1);
    socket.close();
  });

  test("a configured disabled policy stops direct retries", async () => {
    initClient({
      baseUrl: "http://localhost",
      routes: ROUTES,
      websocket: {
        url: "ws://localhost",
        reconnect: { enabled: false },
      },
    });
    // Per-call delay/maxAttempts must not resurrect a disabled policy.
    const socket = connect({ reconnect: { delay: 0, maxAttempts: 2 } });
    await tick();
    expect(FakeSocket.instances).toHaveLength(1);
    socket.close();
  });
});
