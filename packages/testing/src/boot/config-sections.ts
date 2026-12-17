// Single home for validating and applying `src/config/*.ts` sections.
// Both the CLI dev path and withApp use this function, so the two boot paths
// can no longer silently apply different sets of sections.

import { validateAuditConfig } from "@kwivajs/audit";
import { validateAuthConfig } from "@kwivajs/auth";
import { validateClientConfig } from "@kwivajs/client";
import { initCache, initKv, type ConfigDefinition } from "@kwivajs/core";
import { validateSearchConfig } from "@kwivajs/data";
import {
  installEventBus,
  setEventsConfig,
  validateEventsConfig,
} from "@kwivajs/events";
import { validateHealthConfig, validateServerConfig } from "@kwivajs/http";
import { validateJobsConfig } from "@kwivajs/jobs";
import {
  createTransportFromConfig,
  setMailConfig,
  setTransport,
  validateMailConfig,
} from "@kwivajs/mail";
import { validateMcpConfig } from "@kwivajs/mcp";
import { validatePanelConfig } from "@kwivajs/panel/server";
import {
  initStorage,
  validateStorageConfig,
  withServerAssets,
} from "@kwivajs/storage";
import { validatePagesConfig } from "@kwivajs/ui/server";
import { validateWorkflowsConfig } from "@kwivajs/workflows";

/** Validate every known section and apply the process-wide ones. */
export function applyConfigSections(config: ConfigDefinition): void {
  const auth = config["auth"];
  if (auth !== undefined) validateAuthConfig(auth);
  const audit = config["audit"];
  if (audit !== undefined) validateAuditConfig(audit);
  const jobs = config["jobs"];
  if (jobs !== undefined) validateJobsConfig(jobs);
  const server = config["server"];
  if (server !== undefined) validateServerConfig(server);
  const health = config["health"];
  if (health !== undefined) validateHealthConfig(health);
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
        withServerAssets(
          storage as Parameters<typeof withServerAssets>[0]
        ) as Parameters<typeof validateStorageConfig>[0]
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
  const panel = config["panel"];
  if (panel !== undefined) validatePanelConfig(panel);
  const pages = config["pages"];
  if (pages !== undefined) validatePagesConfig(pages);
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
