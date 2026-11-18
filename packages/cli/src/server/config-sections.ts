// Config sections — one boot seam: load `src/config/*.ts`, validate the
// sections owned by each package, and apply the process-wide ones
// (mail transport default, events driver).

import { validateAuthConfig } from "@kwiva/auth";
import { validateClientConfig } from "@kwiva/client";
import { loadConfig, type ConfigDefinition } from "@kwiva/core";
import { setEventsConfig, validateEventsConfig } from "@kwiva/events";
import { validateJobsConfig } from "@kwiva/jobs";
import { setMailConfig, validateMailConfig } from "@kwiva/mail";
import { validateMcpConfig } from "@kwiva/mcp";
import { validateSearchConfig } from "@kwiva/search";
import { initCache, initKv } from "@kwiva/core";
import { initStorage, validateStorageConfig } from "@kwiva/storage";

function env(): Record<string, string | undefined> {
  return process.env as Record<string, string | undefined>;
}

/** Validate every known section and apply the process-wide ones. */
export function applyConfigSections(config: ConfigDefinition): void {
  const auth = config["auth"];
  if (auth !== undefined) validateAuthConfig(auth);
  const jobs = config["jobs"];
  if (jobs !== undefined) validateJobsConfig(jobs);
  const client = config["client"];
  if (client !== undefined) validateClientConfig(client);
  const mail = config["mail"];
  if (mail !== undefined) setMailConfig(validateMailConfig(mail));
  const events = config["events"];
  if (events !== undefined) setEventsConfig(validateEventsConfig(events));
  const cache = config["cache"];
  if (cache !== undefined) initCache(cache);
  const kv = config["kv"];
  if (kv !== undefined) initKv(kv);
  const storage = config["storage"];
  if (storage !== undefined)
    initStorage(
      validateStorageConfig(
        storage as Parameters<typeof validateStorageConfig>[0]
      )
    );
  const search = config["search"];
  if (search !== undefined) validateSearchConfig(search);
  const mcp = config["mcp"];
  if (mcp !== undefined)
    validateMcpConfig(mcp as Parameters<typeof validateMcpConfig>[0]);
}

/** Load and apply the app config (single home for section wiring). */
export async function loadAppConfig(root: string): Promise<ConfigDefinition> {
  const config = await loadConfig("src/config", root, env());
  applyConfigSections(config);
  return config;
}
