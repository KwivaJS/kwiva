// Deterministic manifest lowering from discovered Panel descriptors.

import { boundOf } from "@kwivajs/data";
import type { ModelDefinition, RegisteredUnit } from "@kwivajs/core";

import type { PanelConfig } from "../config";
import { isPanelUnit } from "../core/unit";
import { OPS_SCREENS } from "../ops/screens";
import { resolvePanelRoutes, type PanelRouteResolution } from "../panel-routes";
import {
  PANEL_MANIFEST_VERSION,
  type PanelDashboardDescriptor,
  type PanelManifest,
  type PanelModelDescriptor,
  type PanelNavDescriptor,
} from "./manifest-types";

const ARRAY_KEYS = [
  "panels",
  "resources",
  "relationManagers",
  "pages",
  "widgets",
  "actions",
  "fields",
  "filters",
  "lenses",
  "metrics",
  "notifications",
  "tools",
  "views",
  "charts",
  "stats",
  "imports",
  "exports",
  "commands",
] as const;

type ManifestKey = (typeof ARRAY_KEYS)[number];

const SUFFIXES: Record<string, ManifestKey> = {
  panel: "panels",
  "panel.resource": "resources",
  "panel.relation-manager": "relationManagers",
  "panel.page": "pages",
  "panel.widget": "widgets",
  "panel.action": "actions",
  "panel.field": "fields",
  "panel.filter": "filters",
  "panel.lens": "lenses",
  "panel.metric": "metrics",
  "panel.notification": "notifications",
  "panel.tool": "tools",
  "panel.view": "views",
  "panel.chart": "charts",
  "panel.stat": "stats",
  "panel.import": "imports",
  "panel.export": "exports",
  "panel.command": "commands",
};

function dataOnly(value: unknown): unknown {
  if (typeof value === "function") return undefined;
  if (Array.isArray(value))
    return value.map(dataOnly).filter((v) => v !== undefined);
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key === "~standard" || key === "module") continue;
    const next = dataOnly(item);
    if (next !== undefined) out[key] = next;
  }
  return out;
}

function modelDescriptor(
  unit: RegisteredUnit,
  config: PanelConfig
): PanelModelDescriptor | undefined {
  if (!isPanelUnit(unit.unit)) return undefined;
  const bound = boundOf(unit.unit) as
    | {
        name?: string;
        table?: string;
        tenantField?: string;
        ir?: ModelDefinition;
      }
    | undefined;
  if (bound?.name === undefined) return undefined;
  const tenantField = bound.tenantField ?? bound.ir?.options.tenantField;
  const groupBy = config.generated.models.groupBy;
  const moduleName = (unit as { module?: { name?: string } }).module?.name;
  const group =
    groupBy === "none"
      ? undefined
      : groupBy === "module"
        ? (moduleName ?? "app")
        : (bound.ir?.options.permission ?? "unscoped");
  const fieldDetails = Object.values(bound.ir?.fields ?? {})
    .map((field) => ({
      name: field.name,
      kind: field.kind,
      nullable: field.nullable,
      primaryKey: field.primaryKey,
      hasDefault: field.hasDefault,
      ...(field.enumValues !== undefined
        ? { enumValues: [...field.enumValues] }
        : {}),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    name: bound.name,
    table: bound.table ?? bound.name,
    ...(bound.ir?.options.permission !== undefined
      ? { permission: bound.ir.options.permission }
      : {}),
    ...(tenantField !== undefined ? { tenantField } : {}),
    ...(group !== undefined ? { group } : {}),
    fields: Object.keys(bound.ir?.fields ?? {}).sort(),
    relations: Object.keys(bound.ir?.relations ?? {}).sort(),
    ...(fieldDetails.length > 0 ? { fieldDetails } : {}),
  };
}

function keyOf(unit: RegisteredUnit): string {
  const scope = (unit as { module?: { name?: string } }).module?.name;
  return scope === undefined ? unit.name : `${scope}.${unit.name}`;
}

function opsNavigation(
  base: string,
  config: PanelConfig
): PanelNavDescriptor[] {
  const capabilities = new Set<string>(["config", "runtime", "audit"]);
  if (config.features.queue || config.features.schedule)
    capabilities.add("jobs");
  if (
    config.features.users ||
    config.features.sessions ||
    config.features.tenants
  )
    capabilities.add("auth");
  if (config.features.storage) capabilities.add("storage");
  if (config.features.search) capabilities.add("search");
  if (config.features.mcp) capabilities.add("mcp");
  if (config.features.events) capabilities.add("events");
  return OPS_SCREENS.filter((screen) =>
    capabilities.has(screen.capability)
  ).map((screen) => ({
    label: screen.label,
    href: `${base}/ops/${screen.route}`,
    icon: screen.icon,
    group: "Operations",
  }));
}

/** Base path a resource belongs to (`panel` owner, default primary). */
function ownerRouteOf(
  resource: Record<string, unknown>,
  resolution: PanelRouteResolution
): string {
  const owner = resource["panel"];
  if (typeof owner !== "string") return resolution.primary.route;
  const match = resolution.routes.find(
    (entry) =>
      entry.name === owner || entry.key === owner || entry.route === owner
  );
  return match?.route ?? resolution.primary.route;
}

function navOf(
  buckets: Record<ManifestKey, Record<string, unknown>[]>,
  config: PanelConfig,
  resolution: PanelRouteResolution
): PanelNavDescriptor[] {
  const nav: PanelNavDescriptor[] = [];
  for (const route of resolution.routes) {
    nav.push({
      label: route.label,
      href: route.route,
      group: "Overview",
    });
  }
  for (const resource of buckets.resources) {
    const navigation = resource["navigation"] as
      { group?: string; icon?: string } | undefined;
    const base = ownerRouteOf(resource, resolution);
    nav.push({
      label: String(resource["label"] ?? "Resource"),
      href: `${base.replace(/\/$/, "")}/${String(resource["slug"] ?? resource["key"] ?? "")}`,
      ...(navigation?.icon !== undefined ? { icon: navigation.icon } : {}),
      ...(typeof resource["ability"] === "string"
        ? { ability: resource["ability"] }
        : {}),
      group: navigation?.group ?? "Resources",
    });
  }
  for (const tool of buckets.tools) {
    nav.push({
      label: String(tool["label"] ?? "Tool"),
      href: String(
        tool["route"] ?? `${resolution.primary.route.replace(/\/$/, "")}/tools`
      ),
      ...(typeof tool["icon"] === "string" ? { icon: tool["icon"] } : {}),
      group: "Tools",
    });
  }
  nav.push(...opsNavigation(resolution.primary.route, config));
  return nav.sort((a, b) => a.label.localeCompare(b.label));
}

function dashboardsOf(
  buckets: Record<ManifestKey, Record<string, unknown>[]>
): PanelDashboardDescriptor[] {
  const widgets = buckets.widgets.filter(
    (widget) => typeof widget["dashboard"] === "string"
  );
  const byDashboard = new Map<string, string[]>();
  for (const widget of widgets) {
    const name = String(widget["dashboard"]);
    const list = byDashboard.get(name) ?? [];
    list.push(String(widget["key"] ?? widget["label"] ?? "widget"));
    byDashboard.set(name, list);
  }
  return [...byDashboard.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => ({ key, label: key, widgets: list.sort() }));
}

/** Build one deterministic manifest from discovery output. */
export function buildPanelManifest(
  units: readonly RegisteredUnit[],
  models: readonly RegisteredUnit[],
  config: PanelConfig
): PanelManifest {
  const buckets = Object.fromEntries(
    ARRAY_KEYS.map((key) => [key, [] as Record<string, unknown>[]])
  ) as Record<ManifestKey, Record<string, unknown>[]>;

  for (const unit of units) {
    if (!isPanelUnit(unit.unit)) continue;
    const key = SUFFIXES[unit.unit.kind];
    if (key === undefined) continue;
    const raw = unit.unit as unknown as Record<string, unknown>;
    const descriptor = dataOnly(raw) as Record<string, unknown>;
    if (key === "resources" && raw["model"] !== undefined) {
      const bound = boundOf(raw["model"] as object) as
        { name?: string; table?: string } | undefined;
      if (bound?.name !== undefined) {
        // The model itself is a function and is dropped by `dataOnly`; the
        // manifest keeps its registered name as a plain string.
        descriptor["model"] = bound.name;
        descriptor["slug"] ??= bound.table ?? bound.name;
      }
    }
    buckets[key].push({ ...descriptor, key: keyOf(unit), name: unit.name });
  }
  for (const list of Object.values(buckets))
    list.sort((a, b) => String(a["key"]).localeCompare(String(b["key"])));

  const modelRule = config.generated.models;
  const modelDescriptors = models
    .map((unit) => modelDescriptor(unit, config))
    .filter((value): value is PanelModelDescriptor => value !== undefined)
    .filter((value) =>
      modelRule.exclude.includes(value.name)
        ? false
        : modelRule.include === "*" || modelRule.include.includes(value.name)
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    schemaVersion: PANEL_MANIFEST_VERSION,
    mode: config.mode,
    panels: buckets.panels,
    models: modelDescriptors,
    resources: buckets.resources,
    relationManagers: buckets.relationManagers,
    pages: buckets.pages,
    widgets: buckets.widgets,
    actions: buckets.actions,
    fields: buckets.fields,
    filters: buckets.filters,
    lenses: buckets.lenses,
    metrics: buckets.metrics,
    notifications: buckets.notifications,
    tools: buckets.tools,
    views: buckets.views,
    charts: buckets.charts,
    stats: buckets.stats,
    imports: buckets.imports,
    exports: buckets.exports,
    commands: buckets.commands,
    dashboards: dashboardsOf(buckets),
    navigation: navOf(
      buckets,
      config,
      resolvePanelRoutes(buckets.panels, config)
    ),
  };
}
