// Provider definitions: defaults, inject map, lifetime, identity helpers.

import { describe, expect, test } from "bun:test";

import {
  defineProvider,
  defineService,
  isProviderDefinition,
  providerName,
} from "./define-provider";

describe("defineProvider", () => {
  test("defaults to singleton with no inject", () => {
    const Clock = defineProvider({
      name: "Clock",
      use: () => ({ now: () => 0 }),
    });
    expect(Clock.kind).toBe("provider");
    expect(Clock.lifetime).toBe("singleton");
    expect(Clock.inject).toEqual({});
    expect(Clock.name).toBe("Clock");
    expect(providerName(Clock)).toBe("Clock");
    expect(isProviderDefinition(Clock)).toBe(true);
  });

  test("carries the explicit inject map by token", () => {
    const Db = defineProvider({
      name: "Db",
      use: () => ({ query: () => "row" }),
    });
    const Repo = defineProvider({
      name: "Repo",
      inject: { db: Db },
      use: ({ db }) => ({ find: () => db.query() }),
    });
    expect(Object.keys(Repo.inject)).toEqual(["db"]);
    expect(Repo.inject["db"]).toBe(Db);
    expect(Repo.use({ db: { query: () => "row" } }).find()).toBe("row");
  });

  test("keeps an explicit lifetime", () => {
    expect(defineProvider({ lifetime: "request", use: () => 1 }).lifetime).toBe(
      "request"
    );
    expect(
      defineProvider({ lifetime: "transient", use: () => 1 }).lifetime
    ).toBe("transient");
  });

  test("definitions are frozen", () => {
    const Provider = defineProvider({ use: () => 1 });
    expect(Object.isFrozen(Provider)).toBe(true);
    expect(Object.isFrozen(Provider.inject)).toBe(true);
  });

  test("providerName falls back for anonymous definitions", () => {
    expect(providerName(defineProvider({ use: () => 1 }))).toBe("<anonymous>");
  });
});

describe("defineService", () => {
  test("is a singleton provider by default", () => {
    const Service = defineService({ name: "PostService", use: () => ({}) });
    expect(Service.lifetime).toBe("singleton");
    expect(isProviderDefinition(Service)).toBe(true);
  });

  test("honours an explicit lifetime", () => {
    const Service = defineService({ lifetime: "request", use: () => ({}) });
    expect(Service.lifetime).toBe("request");
  });
});

describe("isProviderDefinition", () => {
  test("rejects non-definitions", () => {
    expect(isProviderDefinition(undefined)).toBe(false);
    expect(isProviderDefinition(null)).toBe(false);
    expect(isProviderDefinition({})).toBe(false);
    expect(isProviderDefinition({ kind: "module" })).toBe(false);
  });
});
