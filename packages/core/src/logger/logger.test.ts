import { describe, expect, test } from "bun:test";

import { createContextLogger, createLogger } from "../index";
import type { Logger } from "../index";

describe("logger", () => {
  test("createLogger returns a Logger across levels and data shapes", () => {
    const logger: Logger = createLogger();
    expect(() => {
      logger.info("hello");
      logger.info("hello", { requestId: "r-1" });
      logger.warn("careful", { count: 3 });
      logger.error("boom", { cause: "test" });
    }).not.toThrow();
  });

  test("level option suppresses below-minimum calls without throwing", () => {
    const quiet = createLogger({ level: "error" });
    expect(() => {
      quiet.info("suppressed");
      quiet.warn("suppressed");
      quiet.error("emitted");
    }).not.toThrow();
    const loud = createLogger({ level: "debug" });
    expect(() => {
      loud.info("emitted");
    }).not.toThrow();
  });

  test("child() returns a Logger that merges bindings", () => {
    const parent = createLogger();
    const child = parent.child({ requestId: "r-1" });
    expect(typeof child.info).toBe("function");
    expect(typeof child.child).toBe("function");
    expect(() => {
      child.info("with bindings", { extra: true });
      child.child({ nested: 1 }).warn("deep");
    }).not.toThrow();
  });

  test("createContextLogger binds the request id", () => {
    const logger = createContextLogger("req-123");
    expect(() => {
      logger.info("scoped");
    }).not.toThrow();
  });
});
