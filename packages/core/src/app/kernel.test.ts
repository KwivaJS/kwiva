// createKernel — one composition entry point (Wave 2 seam).

import { describe, expect, test } from "bun:test";
import { dirname, join } from "node:path";

import { defineService, serviceNameOf } from "./define-service";
import { createKernel } from "./kernel";

const ROOT = join(dirname(import.meta.dir), "tests", "fixtures", "kernel-app");

describe("createKernel", () => {
  test("loads config, applies sections, instantiates services and disposes in reverse", async () => {
    const applied: string[] = [];
    const disposed: string[] = [];
    const kernel = await createKernel({
      root: ROOT,
      app: {
        name: "fixture",
        state: { declared: true },
        decorate: { decorated: true },
        resolve: [["resolved", () => 42]],
      },
      applyConfigSections: (config) => {
        applied.push(String(config["app"]?.["name"] ?? ""));
      },
      disposers: [
        () => {
          disposed.push("first");
        },
        () => {
          disposed.push("second");
        },
      ],
    });

    expect(applied).toEqual(["kernel-fixture"]);
    expect(kernel.config["app"]).toMatchObject({ name: "kernel-fixture" });
    expect(kernel.appCtx.state["declared"]).toBe(true);
    expect(kernel.appCtx.decorate["decorated"]).toBe(true);
    expect(kernel.appCtx.resolve["resolved"]).toBeTypeOf("function");
    expect(
      kernel.registry.services.some((unit) => unit.name === "GreetingService")
    ).toBe(true);
    const service = kernel.services["GreetingService"] as {
      greet(name: string): string;
    };
    expect(service.greet("ada")).toBe("hello ada");
    expect(kernel.appCtx.services["GreetingService"]).toBe(service);

    await kernel.dispose();
    expect(disposed).toEqual(["second", "first"]);
  });

  test("a named factory overrides a discovered service at boot (ADR-0138)", async () => {
    const Override = defineService(() => ({
      greet: (name: string) => `override ${name}`,
    }));
    const kernel = await createKernel({
      root: ROOT,
      services: { GreetingService: Override },
    });
    try {
      const service = kernel.services["GreetingService"] as {
        greet(name: string): string;
      };
      expect(service.greet("ada")).toBe("override ada");
      expect(kernel.appCtx.services["GreetingService"]).toBe(service);
      expect(serviceNameOf(Override)).toBe("GreetingService");
    } finally {
      await kernel.dispose();
    }
  });
});
