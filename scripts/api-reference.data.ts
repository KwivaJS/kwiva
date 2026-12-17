// Curated rows for the generated API reference (ADR-0139 D2). Signatures are
// intentionally concise: the barrel snapshot supplies exact exported names,
// while this table supplies purpose, owning package and generator. A drift
// test checks that every row names a real factory and every allowlisted
// factory has a row.

import { MAKE_TARGETS, type MakeKind } from "../packages/cli/src/make/registry";

export interface FactoryRow {
  readonly factory: string;
  readonly pkg: string;
  readonly signature: string;
  readonly purpose: string;
  /** `undefined` for grandfathered composite/declaration factories. */
  readonly make?: MakeKind;
  /** Location for rows without a generator. */
  readonly location?: string;
}

export const FACTORY_ROWS: readonly FactoryRow[] = [
  {
    factory: "defineApp",
    pkg: "@kwivajs/core",
    signature: "defineApp(options: AppDefinition): AppDefinition",
    purpose: "Application record; discovery is driven by default folders.",
    location: "src/bootstrap/app.ts",
  },
  {
    factory: "defineCommand",
    pkg: "@kwivajs/core",
    signature: "defineCommand(signature: string, options): CommandDefinition",
    purpose: "App command with a CLI signature and handler.",
    make: "command",
  },
  {
    factory: "defineConfig",
    pkg: "@kwivajs/core",
    signature: "defineConfig<T>(section: T): T",
    purpose: "Config section (plain module, not a discovered unit).",
    make: "config",
  },
  {
    factory: "defineContract",
    pkg: "@kwivajs/http",
    signature: "defineContract(options): Contract",
    purpose: "Typed input/output/authorize contract module.",
    make: "contract",
  },
  {
    factory: "defineController",
    pkg: "@kwivajs/http",
    signature: "defineController(options: ControllerOptions): Controller",
    purpose: "HTTP routes, middleware, bindings and hooks.",
    make: "controller",
  },
  {
    factory: "defineConversions",
    pkg: "@kwivajs/image",
    signature: "defineConversions(map: ConversionMap): Conversions",
    purpose: "Named image conversions; immutable registry with convert/store.",
    location: "runtime registry in @kwivajs/image",
  },
  {
    factory: "defineEvent",
    pkg: "@kwivajs/events",
    signature: "defineEvent<T>(options?): KwivaEvent<T>",
    purpose: "Named domain event with optional payload validation.",
    make: "event",
  },
  {
    factory: "defineFactory",
    pkg: "@kwivajs/data",
    signature: "defineFactory<F>(fields: F): Factory<F>",
    purpose: "Test/demo record factory for a model.",
    make: "factory",
  },
  {
    factory: "defineGate",
    pkg: "@kwivajs/auth",
    signature: "defineGate<TResource>(options): Gate<TResource>",
    purpose: "Authorization gate (single ability check).",
    make: "gate",
  },
  {
    factory: "defineHealthCheck",
    pkg: "@kwivajs/http",
    signature: "defineHealthCheck(check: HealthCheckFn): HealthCheck",
    purpose: "Liveness/readiness dependency probe.",
    make: "health-check",
  },
  {
    factory: "defineIsland",
    pkg: "@kwivajs/ui",
    signature: "defineIsland<Props>(options): Island<Props>",
    purpose: "Interactive UI island hydrated on the client.",
    location: "src/ui/islands/",
  },
  {
    factory: "defineJob",
    pkg: "@kwivajs/jobs",
    signature: "defineJob<TInput>(options): Job<TInput>",
    purpose: "Queued background job.",
    make: "job",
  },
  {
    factory: "defineListener",
    pkg: "@kwivajs/events",
    signature: "defineListener<T>(options): Listener<T>",
    purpose: "Named event listener mounted at boot.",
    make: "listener",
  },
  {
    factory: "defineMail",
    pkg: "@kwivajs/mail",
    signature: "defineMail<TRecipient, TData>(options): Mail",
    purpose: "Mail template with typed recipient and data.",
    make: "mail",
  },
  {
    factory: "defineMcpTool",
    pkg: "@kwivajs/mcp",
    signature: "defineMcpTool(options: DefineMcpToolOptions): McpTool",
    purpose: "MCP tool exposed over the mounted server.",
    make: "mcp-tool",
  },
  {
    factory: "defineMiddleware",
    pkg: "@kwivajs/http",
    signature: "defineMiddleware(step: MiddlewareStep): Middleware",
    purpose: "Request middleware step.",
    make: "middleware",
  },
  {
    factory: "defineMigration",
    pkg: "@kwivajs/data",
    signature: "defineMigration(options): Migration",
    purpose: "Ordered schema migration.",
    make: "migration",
  },
  {
    factory: "defineModel",
    pkg: "@kwivajs/data",
    signature: "defineModel<F>(fields: F): Model<F>",
    purpose: "Model, query builder and auto-exposed REST routes.",
    make: "model",
  },
  {
    factory: "defineModule",
    pkg: "@kwivajs/core",
    signature: "defineModule(options: ModuleOptions): ModuleDefinition",
    purpose: "Feature module scope, route prefix and context bags (ADR-0108).",
    location: "src/modules/<scope>/module.ts (kwiva make:module)",
  },
  {
    factory: "defineNotification",
    pkg: "@kwivajs/notifications",
    signature:
      "defineNotification<TData>(options: DefineNotificationOptions<TData>): NotificationDefinition<TData>",
    purpose: "Multi-channel notification (mail, database, broadcast, webhook).",
    make: "notification",
  },
  {
    factory: "definePage",
    pkg: "@kwivajs/ui",
    signature: "definePage<Props>(options): Page<Props>",
    purpose: "Server-rendered page with a derived route.",
    make: "page",
  },
  {
    factory: "definePanel",
    pkg: "@kwivajs/panel",
    signature: "definePanel(options: PanelOptions): PanelDescriptor",
    purpose: "Panel base path, guard, theme and navigation.",
    make: "panel",
  },
  {
    factory: "definePanelResource",
    pkg: "@kwivajs/panel",
    signature: "definePanelResource(model, options): PanelResourceDescriptor",
    purpose: "Model-backed CRUD resource with views, actions and relations.",
    make: "panel-resource",
  },
  {
    factory: "definePanelRelationManager",
    pkg: "@kwivajs/panel",
    signature:
      "definePanelRelationManager(options): PanelRelationManagerDescriptor",
    purpose: "Relation tab, table and form.",
    make: "panel-relation-manager",
  },
  {
    factory: "definePanelPage",
    pkg: "@kwivajs/panel",
    signature: "definePanelPage(options): PanelPageDescriptor",
    purpose: "Custom page or ops-screen override.",
    make: "panel-page",
  },
  {
    factory: "definePanelWidget",
    pkg: "@kwivajs/panel",
    signature: "definePanelWidget(options): PanelWidgetDescriptor",
    purpose: "Dashboard widget bound to a component or metric.",
    make: "panel-widget",
  },
  {
    factory: "definePanelAction",
    pkg: "@kwivajs/panel",
    signature: "definePanelAction(options): PanelActionDescriptor",
    purpose: "Row, bulk, global or modal action.",
    make: "panel-action",
  },
  {
    factory: "definePanelField",
    pkg: "@kwivajs/panel",
    signature: "definePanelField(options): PanelFieldDescriptor",
    purpose: "Custom field type with cell, editor and filter support.",
    make: "panel-field",
  },
  {
    factory: "definePanelFilter",
    pkg: "@kwivajs/panel",
    signature: "definePanelFilter(options): PanelFilterDescriptor",
    purpose: "Custom filter over a declared field.",
    make: "panel-filter",
  },
  {
    factory: "definePanelLens",
    pkg: "@kwivajs/panel",
    signature: "definePanelLens(options): PanelLensDescriptor",
    purpose: "Named, whitelisted query variant.",
    make: "panel-lens",
  },
  {
    factory: "definePanelMetric",
    pkg: "@kwivajs/panel",
    signature: "definePanelMetric(options): PanelMetricDescriptor",
    purpose: "Typed aggregation for stats and charts.",
    make: "panel-metric",
  },
  {
    factory: "definePanelNotification",
    pkg: "@kwivajs/panel",
    signature: "definePanelNotification(options): PanelNotificationDescriptor",
    purpose: "Notification definition and channels.",
    make: "panel-notification",
  },
  {
    factory: "definePanelTool",
    pkg: "@kwivajs/panel",
    signature: "definePanelTool(options): PanelToolDescriptor",
    purpose: "Navigation-level utility.",
    make: "panel-tool",
  },
  {
    factory: "definePanelView",
    pkg: "@kwivajs/panel",
    signature: "definePanelView(options): PanelViewDescriptor",
    purpose: "Table, board, timeline, gallery or split descriptor.",
    make: "panel-view",
  },
  {
    factory: "definePanelChart",
    pkg: "@kwivajs/panel",
    signature: "definePanelChart(options): PanelChartDescriptor",
    purpose: "Chart bound to a metric.",
    make: "panel-chart",
  },
  {
    factory: "definePanelStat",
    pkg: "@kwivajs/panel",
    signature: "definePanelStat(options): PanelStatDescriptor",
    purpose: "KPI/stat card.",
    make: "panel-stat",
  },
  {
    factory: "definePanelImport",
    pkg: "@kwivajs/panel",
    signature: "definePanelImport(options): PanelImportDescriptor",
    purpose: "Import definition and wizard.",
    make: "panel-import",
  },
  {
    factory: "definePanelExport",
    pkg: "@kwivajs/panel",
    signature: "definePanelExport(options): PanelExportDescriptor",
    purpose: "Export definition and signed download.",
    make: "panel-export",
  },
  {
    factory: "definePanelCommand",
    pkg: "@kwivajs/panel",
    signature: "definePanelCommand(options): PanelCommandDescriptor",
    purpose: "Command palette entry or shortcut.",
    make: "panel-command",
  },
  {
    factory: "definePolicy",
    pkg: "@kwivajs/auth",
    signature: "definePolicy<TResource>(options): Policy<TResource>",
    purpose: "Resource policy with named abilities.",
    make: "policy",
  },
  {
    factory: "defineProvider",
    pkg: "@kwivajs/core",
    signature: "defineProvider<T>(options): ProviderDefinition<T>",
    purpose: "Typed dependency provider with lifetime and disposal.",
  },
  {
    factory: "defineRoute",
    pkg: "@kwivajs/http",
    signature: "defineRoute<C>(contract: C, handler): Route<C>",
    purpose: "Contract-bound route declared inside a controller.",
    location: "inside defineController routes()",
  },
  {
    factory: "defineSeeder",
    pkg: "@kwivajs/data",
    signature: "defineSeeder(options): Seeder",
    purpose: "Database seeder.",
    make: "seeder",
  },
  {
    factory: "defineService",
    pkg: "@kwivajs/core",
    signature: "defineService<T>(factory: (ctx) => T): ServiceFactory<T>",
    purpose: "Boot singleton; resolve with loadService().",
    make: "service",
  },
  {
    factory: "defineSubscriber",
    pkg: "@kwivajs/events",
    signature: "defineSubscriber(options): Subscriber",
    purpose: "Event subscriber declared beside its event.",
    location: "beside the emitting event module",
  },
  {
    factory: "defineTask",
    pkg: "@kwivajs/jobs",
    signature: "defineTask(options: DefineTaskOptions): Task",
    purpose: "Scheduled recurring task.",
    make: "task",
  },
  {
    factory: "defineWorkflow",
    pkg: "@kwivajs/workflows",
    signature: "defineWorkflow(options, handler): WorkflowDefinition",
    purpose: "Durable, resumable workflow with memoized steps.",
    make: "workflow",
  },
];

/** Folder and suffix for a row's generator, or its declared location. */
export function locationOf(row: FactoryRow): string {
  if (row.make === undefined) return row.location ?? "—";
  const target = MAKE_TARGETS[row.make];
  return `${target.folder} (suffix: ${target.suffix || "none"})`;
}
