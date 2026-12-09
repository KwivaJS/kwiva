// Single home for validating and applying `src/config/*.ts` sections.
// Both the CLI dev path and withApp use this function, so the two boot paths
// can no longer silently apply different sets of sections.

import { validateAuthConfig } from "@kwiva/auth";
import { validateClientConfig } from "@kwiva/client";
import { initCache, initKv, type ConfigDefinition } from "@kwiva/core";
import { validateSearchConfig } from "@kwiva/data";
import {
  installEventBus,
  setEventsConfig,
  validateEventsConfig,
} from "@kwiva/events";
import { validateServerConfig } from "@kwiva/http";
import { validateJobsConfig } from "@kwiva/jobs";
import {
  createTransportFromConfig,
  setMailConfig,
  setTransport,
  validateMailConfig,
} from "@kwiva/mail";
import { validateMcpConfig } from "@kwiva/mcp";
import { initStorage, validateStorageConfig } from "@kwiva/storage";
import { validateWorkflowsConfig } from "@kwiva/workflows";

/** Validate every known section and apply the process-wide ones. */
export function applyConfigSections(config: ConfigDefinition): void {
  const auth = config["auth"];
  if (auth !== undefined) validateAuthConfig(auth);
  const jobs = config["jobs"];
  if (jobs !== undefined) validateJobsConfig(jobs);
  const server = config["server"];
  if (server !== undefined) validateServerConfig(server);
  const client = config["client"];
  if (client !== undefined) validateClientConfig(client);
  const mail = config["mail"];
  if (mail !== undefined) {
    setMailConfig(validateMailConfig(mail));
    // Config-driven selection: registered providers (or a built-in) win over
    // whatever transport a previous test or app installed.
    const configured = createTransportFromConfig();
    if (configured !== undefined) setTransport(configured);
  }
  const events = config["events"];
  if (events !== undefined) setEventsConfig(validateEventsConfig(events));
  installEventBus();
  const cache = config["cache"];
  if (cache !== undefined) initCache(cache);
  const kv = config["kv"];
  if (kv !== undefined) initKv(kv);
  const storage = config["storage"];
  if (storage !== undefined) {
    initStorage(
      validateStorageConfig(
        storage as Parameters<typeof validateStorageConfig>[0]
      )
    );
  }
  const search = config["search"];
  if (search !== undefined) validateSearchConfig(search);
  const workflows = config["workflows"];
  if (workflows !== undefined) validateWorkflowsConfig(workflows);
  const mcp = config["mcp"];
  if (mcp !== undefined) {
    validateMcpConfig(mcp as Parameters<typeof validateMcpConfig>[0]);
  }
  const openapi = config["openapi"];
  if (openapi !== undefined) validateOpenApiConfig(openapi);
}

/** Lightweight `src/config/openapi.ts` shape check; passthrough otherwise. */
function validateOpenApiConfig(openapi: unknown): void {
  if (openapi === true || openapi === false) return;
  if (typeof openapi !== "object" || openapi === null) {
    throw new TypeError("openapi config section must be an object or boolean");
  }
  const record = openapi as Record<string, unknown>;
  if (
    record["enabled"] !== undefined &&
    typeof record["enabled"] !== "boolean"
  ) {
    throw new TypeError("openapi.enabled must be a boolean");
  }
}
