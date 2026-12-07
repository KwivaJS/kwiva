import { expect, test } from "bun:test";
import { KwivaError } from "@kwiva/core";

import {
  defaultWorkflowsConfig,
  validateWorkflowsConfig,
} from "./workflows-config";

test("validateWorkflowsConfig fills defaults", () => {
  expect(validateWorkflowsConfig({})).toEqual(defaultWorkflowsConfig);
  const config = validateWorkflowsConfig({
    backend: "postgres",
    postgres: { url: "postgres://localhost/db" },
    worker: { concurrency: 4 },
  });
  expect(config.backend).toBe("postgres");
  expect(config.postgres.url).toBe("postgres://localhost/db");
  expect(config.worker.concurrency).toBe(4);
  expect(config.worker.leaseDurationMs).toBe(30_000);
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
});
