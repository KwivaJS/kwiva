// Panel boot integration for the shared boot seam (ADR-0024, Panel plan §7).

import { discoverAppKind, loadConfig, type AppDefinition } from "@kwivajs/core";
import { emitPanelPages, buildPanelManifest } from "@kwivajs/panel/build";
import type { PanelConfig } from "@kwivajs/panel";
import {
  buildPanelContext,
  createPanelController,
  createPanelStores,
  panelInternalUnits,
  panelModelsFor,
  panelRestAccess,
  setPanelContext,
  validatePanelConfig,
  type PanelStores,
} from "@kwivajs/panel/server";
import type { Controller, RestAccessContributor } from "@kwivajs/http";

export interface PanelPreparation {
  readonly app: AppDefinition;
  readonly config?: PanelConfig;
  /** Auto-REST access contribution (field policy, row scope, row auth). */
  readonly restAccess?: RestAccessContributor;
  /** Persistence stores over the mounted internal models. */
  readonly stores?: PanelStores;
}

function append<T>(current: T[] | undefined, extra: readonly T[]): T[] {
  return [...(current ?? []), ...extra] as T[];
}

/** Generate Panel pages and merge internal units before kernel assembly. */
export async function preparePanelApp(
  app: AppDefinition,
  root: string,
  env: Record<string, string | undefined>
): Promise<PanelPreparation> {
  const config = await loadConfig("src/config", root, env);
  const section = config["panel"];
  if (section === undefined) return { app };
  const panel = validatePanelConfig(section);
  if (!panel.enabled) return { app, config: panel };

  const units = await discoverAppKind(root, "panel");
  const models = await discoverAppKind(root, "models");
  const manifest = buildPanelManifest(units, models, panel);
  await emitPanelPages(root, manifest, panel);

  const internal = panelInternalUnits(panel);
  const stores = createPanelStores({
    models: panelModelsFor(panel),
    memory: panel.preferences.store === "memory" ? ["preferences"] : [],
  });
  const next: AppDefinition = {
    ...app,
    models: append(app.models, internal.models as never[]),
    jobs: append(
      Array.isArray(app.jobs) ? app.jobs : undefined,
      internal.jobs as never[]
    ),
    listeners: append(app.listeners, internal.listeners as never[]),
  };
  return {
    app: next,
    config: panel,
    restAccess: panelRestAccess(units),
    stores,
  };
}

/** Build and mount the Panel controller for a booted config. */
export function panelControllerFor(
  config: PanelConfig | undefined,
  can?: (ability: string, actor: string) => boolean,
  stores?: PanelStores
): { name: string; controller: Controller } | undefined {
  if (config === undefined || !config.enabled) return undefined;
  const context = buildPanelContext({
    config,
    ...(can !== undefined ? { can } : {}),
    ...(stores !== undefined ? { stores } : {}),
  });
  setPanelContext(context);
  return {
    name: "PanelController",
    controller: createPanelController(context),
  };
}
