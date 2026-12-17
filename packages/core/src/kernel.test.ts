// @kwivajs/core/kernel subpath entry re-exports the Wave 2 app runtime.

import { describe, expect, test } from "bun:test";

import { createApp as directCreateApp } from "./app/app";
import {
  createApp,
  createProviderRuntime,
  defineProvider,
  providerOverride,
  runWithScope,
} from "./kernel";

describe("@kwivajs/core/kernel entry", () => {
  test("re-exports the app runtime", () => {
    expect(createApp).toBe(directCreateApp);
    expect(typeof createProviderRuntime).toBe("function");
    expect(typeof defineProvider).toBe("function");
    expect(typeof providerOverride).toBe("function");
    expect(typeof runWithScope).toBe("function");
  });
});
