// Single home for validating and applying `src/config/*.ts` sections.
// Both the CLI dev path and withApp use this function, so the two boot paths
// can no longer silently apply different sets of sections.

import { validateAuthConfig } from "@kwiva/auth";
import { validateClientConfig } from "@kwiva/client";
import { initCache, initKv, type ConfigDefinition } from "@kwiva/core";
import { setEventsConfig, validateEventsConfig } from "@kwiva/events";
import { validateJobsConfig } from "@kwiva/jobs";
import {
  createTransportFromConfig,
  setMailConfig,
  setTransport,
  validateMailConfig,
} from "@kwiva/mail";
import { validateMcpConfig } from "@kwiva/mcp";
import { validateSearchConfig } from "@kwiva/search";
import { initStorage, validateStorageConfig } from "@kwiva/storage";

/** Validate every known section and apply the process-wide ones. */
export function applyConfigSections(config: ConfigDefinition): void {
  const auth = config["auth"];
  if (auth !== undefined) validateAuthConfig(auth);
  const jobs = config["jobs"];
  if (jobs !== undefined) validateJobsConfig(jobs);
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
  const mcp = config["mcp"];
  if (mcp !== undefined) {
    validateMcpConfig(mcp as Parameters<typeof validateMcpConfig>[0]);
  }
}
