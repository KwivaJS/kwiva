import { expect, test } from "bun:test";
import { KwivaError } from "@kwivajs/core";

import {
  defaultWorkflowsConfig,
  validateWorkflowsConfig,
} from "./workflows-config";

test("validateWorkflowsConfig fills defaults", () => {
  const config = validateWorkflowsConfig({
    backend: "postgres",
    postgres: { url: "postgres://localhost/db" },
    worker: { concurrency: 4 },
  });
  expect(config.backend).toBe("postgres");
  if (config.backend !== "postgres") throw new Error("unreachable");
  expect(config.postgres.url).toBe("postgres://localhost/db");
  expect(config.worker.concurrency).toBe(4);
  expect(config.worker.leaseDurationMs).toBe(30_000);
});

test("validateWorkflowsConfig accepts the embedded PGLite backend", () => {
  const config = validateWorkflowsConfig({
    backend: "pglite",
    pglite: { schema: "wf", runMigrations: false },
  });
  expect(config.backend).toBe("pglite");
  if (config.backend !== "pglite") throw new Error("unreachable");
  expect(config.pglite.schema).toBe("wf");
  expect(config.pglite.runMigrations).toBe(false);
  expect(config.worker.concurrency).toBe(10);
  expect("url" in config).toBe(false);
});

test("validateWorkflowsConfig requires a Postgres URL", () => {
  expect(() => validateWorkflowsConfig({})).toThrow(KwivaError);
  expect(() => validateWorkflowsConfig({ postgres: { url: "" } })).toThrow(
    KwivaError
  );
});

test("validateWorkflowsConfig rejects invalid sections", () => {
  expect(() => validateWorkflowsConfig({ backend: "sqlite" })).toThrow(
    KwivaError
  );
  expect(() => validateWorkflowsConfig({ postgres: { url: 42 } })).toThrow(
    KwivaError
  );
  expect(() => validateWorkflowsConfig({ worker: { concurrency: 0 } })).toThrow(
    KwivaError
  );
  expect(() =>
    validateWorkflowsConfig({ backend: "pglite", pglite: { schema: 7 } })
  ).toThrow(KwivaError);
});

test("validateWorkflowsConfig rejects non-integer concurrency", () => {
  expect(() =>
    validateWorkflowsConfig({
      postgres: { url: "postgres://localhost/db" },
      worker: { concurrency: 1.5 },
    })
  ).toThrow(KwivaError);
});

test("validateWorkflowsConfig rejects a non-boolean runMigrations", () => {
  expect(() =>
    validateWorkflowsConfig({
      postgres: { url: "postgres://localhost/db", runMigrations: "yes" },
    })
  ).toThrow(KwivaError);
});

test("defaultWorkflowsConfig is frozen", () => {
  expect(Object.isFrozen(defaultWorkflowsConfig)).toBe(true);
  expect(Object.isFrozen(defaultWorkflowsConfig.postgres)).toBe(true);
  expect(Object.isFrozen(defaultWorkflowsConfig.worker)).toBe(true);
});
