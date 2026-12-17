// Instance-scoped clients: each owns its transport, route map, config, and
// proxy cache; the singleton facade only follows `initClient`.

import { describe, expect, test } from "bun:test";

import {
  callRoute,
  createClient,
  initClient,
  resetClient,
  type RouteMap,
  type ServerHandle,
} from "./client";
import type { ClientErrorShape } from "./config";

const ROUTES: RouteMap = {
  "EchoController.get": { method: "GET", path: "/echo/:id" },
};

interface EchoClient {
  EchoController: {
    get(args: {
      params: { id: string };
    }): Promise<{ label: string; path: string }>;
  };
}

function asEcho(value: unknown): EchoClient {
  return value as EchoClient;
}

function echoHandle(label: string): ServerHandle {
  return {
    handle: async (request: Request) =>
      Response.json({ label, path: new URL(request.url).pathname }),
  };
}

function failingHandle(): ServerHandle {
  return {
    handle: async () =>
      Response.json(
        { error: { code: "NOT_FOUND", message: "gone" } },
        { status: 404 }
      ),
  };
}

describe("createClient", () => {
  test("two clients keep separate transport and config", async () => {
    const a = asEcho(
      createClient({
        baseUrl: "http://a",
        routes: ROUTES,
        instance: echoHandle("a"),
      })
    );
    const b = asEcho(
      createClient({
        baseUrl: "http://b",
        routes: ROUTES,
        instance: echoHandle("b"),
      })
    );

    expect(await a.EchoController.get({ params: { id: "1" } })).toEqual({
      label: "a",
      path: "/echo/1",
    });
    expect(await b.EchoController.get({ params: { id: "2" } })).toEqual({
      label: "b",
      path: "/echo/2",
    });

    // Reconfiguring the singleton (or another client) leaves instances alone.
    initClient({
      baseUrl: "http://c",
      routes: ROUTES,
      instance: echoHandle("c"),
    });
    try {
      expect(await a.EchoController.get({ params: { id: "1" } })).toEqual({
        label: "a",
        path: "/echo/1",
      });
    } finally {
      resetClient();
    }
  });

  test("instances keep their own route map and error observers", async () => {
    const seenA: ClientErrorShape[] = [];
    const seenB: ClientErrorShape[] = [];
    const a = asEcho(
      createClient({
        baseUrl: "http://a",
        routes: ROUTES,
        instance: echoHandle("a"),
        onError: (failure) => seenA.push(failure),
      })
    );
    const b = asEcho(
      createClient({
        baseUrl: "http://b",
        routes: ROUTES,
        instance: failingHandle(),
        onError: (failure) => seenB.push(failure),
      })
    );

    await a.EchoController.get({ params: { id: "1" } });
    const failure = (await b.EchoController.get({ params: { id: "1" } }).catch(
      (error: unknown) => error
    )) as ClientErrorShape;

    expect(failure.code).toBe("NOT_FOUND");
    expect(seenA).toEqual([]);
    expect(seenB).toHaveLength(1);
  });

  test("the singleton facade still follows initClient", async () => {
    initClient({
      baseUrl: "http://x",
      routes: ROUTES,
      instance: echoHandle("x"),
    });
    try {
      expect(
        await callRoute("EchoController.get", { params: { id: "9" } })
      ).toEqual({ label: "x", path: "/echo/9" });
    } finally {
      resetClient();
    }
  });
});
