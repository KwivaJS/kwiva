// Route-level precomputation (R-06): input sections are split at mount, while
// live callbacks/refs stay on the compiled pass.

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";
import * as v from "valibot";

import { defineController } from "../controller/define-controller";
import { compilePass } from "./before-handle";

const appCtx = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

describe("compilePass", () => {
  test("splits input sections once and keeps refs live", () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/validated", {
          input: v.object({ query: v.object({ name: v.string() }) }) as never,
          handler: () => "ok",
        });
      },
    });
    const route = controller.routes[0]!;
    const compiled = compilePass(route, appCtx, undefined);
    expect(compiled.parts?.query).toBeDefined();
    expect(compiled.parts?.body).toBeUndefined();
    expect(compiled.hooks).toBe(route.beforeHandle);
  });

  test("rejects a malformed input schema at compile time", () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/bad", { input: 42 as never, handler: () => "ok" });
      },
    });
    expect(() => compilePass(controller.routes[0]!, appCtx, undefined)).toThrow(
      /object schema/
    );
  });
});
