// loadService — typed service lookup by factory identity (ambient or explicit).

import { describe, expect, test } from "bun:test";

import { createAppContext } from "../context/context";
import { runWithContext } from "../context/context-als";
import { KwivaError } from "../errors/errors";
import { createLogger } from "../logger/logger";
import {
  bindServiceName,
  defineService,
  instantiateServices,
  loadService,
  maybeLoadService,
  serviceNameOf,
} from "./define-service";

function appWith(services: Record<string, unknown>) {
  return createAppContext(
    {},
    services,
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

const Greeter = bindServiceName(
  defineService(() => ({ greet: (name: string) => `hi ${name}` })),
  "Greeter"
);

describe("service name binding", () => {
  test("instantiateServices binds each factory to its const name", () => {
    const app = appWith({});
    const Bound = defineService(() => ({ ok: true }));
    const services = instantiateServices({ Bound }, app);
    expect(serviceNameOf(Bound)).toBe("Bound");
    expect(services["Bound"]).toBeDefined();
  });
});

describe("loadService", () => {
  test("resolves the typed service API from an explicit app context", () => {
    const api = { greet: (name: string) => `hello ${name}` };
    expect(loadService(Greeter, appWith({ Greeter: api })).greet("ada")).toBe(
      "hello ada"
    );
  });

  test("accepts a request-shaped source", () => {
    const api = { greet: () => "from request" };
    expect(
      loadService(Greeter, { context: appWith({ Greeter: api }) }).greet("x")
    ).toBe("from request");
  });

  test("resolves from the ambient context scope without a source", async () => {
    const api = { greet: () => "ambient" };
    await runWithContext(appWith({ Greeter: api }), async () => {
      expect(loadService(Greeter).greet("x")).toBe("ambient");
    });
  });

  test("throws a KwivaError when no source and no ambient scope", () => {
    expect(() => loadService(Greeter)).toThrow(KwivaError);
    expect(() => loadService(Greeter)).toThrow(/no context/i);
  });

  test("throws a KwivaError when the service is not registered", () => {
    expect(() => loadService(Greeter, appWith({}))).toThrow(KwivaError);
    expect(() => loadService(Greeter, appWith({}))).toThrow(/Greeter/);
  });
});

describe("maybeLoadService", () => {
  test("returns the service when registered", () => {
    const api = { greet: () => "ok" };
    expect(maybeLoadService(Greeter, appWith({ Greeter: api }))).toBe(api);
  });

  test("returns undefined without a source or scope", () => {
    expect(maybeLoadService(Greeter)).toBeUndefined();
  });

  test("returns undefined for an unregistered service", () => {
    expect(maybeLoadService(Greeter, appWith({}))).toBeUndefined();
  });
});
