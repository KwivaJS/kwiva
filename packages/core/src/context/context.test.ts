// `createContext` keeps the public `response: Response` field without
// allocating it on every request (R-07/H-1).

import { describe, expect, test } from "bun:test";

import { createLogger } from "../logger/logger";
import { createAppContext, createContext } from "./context";

const app = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

describe("createContext", () => {
  test("response is a lazily-created, stable Response", () => {
    const ctx = createContext(new Request("http://localhost/"), app);
    const response = ctx.response;
    expect(response).toBeInstanceOf(Response);
    expect(ctx.response).toBe(response);
  });
});
