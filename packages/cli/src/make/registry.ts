// Generator registry — one `make:*` generator per app-facing factory
// (catalog DoD #2). Paths mirror `docs/framework/project-structure.md`.

export type MakeKind =
  | "config"
  | "service"
  | "model"
  | "controller"
  | "middleware"
  | "contract"
  | "policy"
  | "gate"
  | "job"
  | "task"
  | "workflow"
  | "event"
  | "listener"
  | "mail"
  | "health-check"
  | "notification"
  | "factory"
  | "migration"
  | "seeder"
  | "page"
  | "mcp-tool"
  | "command"
  | "panel"
  | "panel-resource"
  | "panel-relation-manager"
  | "panel-page"
  | "panel-widget"
  | "panel-action"
  | "panel-field"
  | "panel-filter"
  | "panel-lens"
  | "panel-metric"
  | "panel-notification"
  | "panel-tool"
  | "panel-view"
  | "panel-chart"
  | "panel-stat"
  | "panel-import"
  | "panel-export"
  | "panel-command";

export interface MakeTarget {
  /** Folder relative to the app root. */
  readonly folder: string;
  readonly extension: "ts" | "tsx";
  /** Const-name suffix ("" where the catalog mandates none). */
  readonly suffix: string;
  /** Prefix the file name with a timestamp (migrations). */
  readonly dated?: boolean;
}

const panelTarget = (folder: string, suffix: string): MakeTarget => ({
  folder: `src/app/panel/${folder}`,
  extension: "ts",
  suffix,
});

export const MAKE_TARGETS: Record<MakeKind, MakeTarget> = {
  config: { folder: "src/config", extension: "ts", suffix: "" },
  service: { folder: "src/app/services", extension: "ts", suffix: "Service" },
  model: { folder: "src/app/models", extension: "ts", suffix: "" },
  controller: {
    folder: "src/app/http/controllers",
    extension: "ts",
    suffix: "Controller",
  },
  middleware: {
    folder: "src/app/http/middleware",
    extension: "ts",
    suffix: "Middleware",
  },
  contract: {
    folder: "src/app/http/contracts",
    extension: "ts",
    suffix: "Contract",
  },
  policy: { folder: "src/app/policies", extension: "ts", suffix: "Policy" },
  gate: { folder: "src/app/policies", extension: "ts", suffix: "Gate" },
  job: { folder: "src/app/jobs", extension: "ts", suffix: "Job" },
  task: { folder: "src/app/tasks", extension: "ts", suffix: "Task" },
  workflow: {
    folder: "src/app/workflows",
    extension: "ts",
    suffix: "Workflow",
  },
  event: { folder: "src/app/events", extension: "ts", suffix: "Event" },
  listener: {
    folder: "src/app/listeners",
    extension: "ts",
    suffix: "Listener",
  },
  mail: { folder: "src/app/mail", extension: "ts", suffix: "Mail" },
  "health-check": {
    folder: "src/app/health",
    extension: "ts",
    suffix: "Check",
  },
  notification: {
    folder: "src/app/notifications",
    extension: "ts",
    suffix: "Notification",
  },
  factory: {
    folder: "src/database/factories",
    extension: "ts",
    suffix: "Factory",
  },
  migration: {
    folder: "src/database/migrations",
    extension: "ts",
    suffix: "Migration",
    dated: true,
  },
  seeder: { folder: "src/database/seeders", extension: "ts", suffix: "Seeder" },
  page: { folder: "src/ui/pages", extension: "tsx", suffix: "Page" },
  "mcp-tool": {
    folder: "src/app/mcp/tools",
    extension: "ts",
    suffix: "Tool",
  },
  command: { folder: "src/app/commands", extension: "ts", suffix: "Command" },
  panel: panelTarget("panels", "Panel"),
  "panel-resource": panelTarget("resources", "Resource"),
  "panel-relation-manager": panelTarget("relations", "RelationManager"),
  "panel-page": panelTarget("pages", "Page"),
  "panel-widget": panelTarget("widgets", "Widget"),
  "panel-action": panelTarget("actions", "Action"),
  "panel-field": panelTarget("fields", "Field"),
  "panel-filter": panelTarget("filters", "Filter"),
  "panel-lens": panelTarget("lenses", "Lens"),
  "panel-metric": panelTarget("metrics", "Metric"),
  "panel-notification": panelTarget("notifications", "Notification"),
  "panel-tool": panelTarget("tools", "Tool"),
  "panel-view": panelTarget("views", "View"),
  "panel-chart": panelTarget("charts", "Chart"),
  "panel-stat": panelTarget("stats", "Stat"),
  "panel-import": panelTarget("imports", "Import"),
  "panel-export": panelTarget("exports", "Export"),
  "panel-command": panelTarget("commands", "Command"),
};

export const MAKE_KINDS = Object.keys(MAKE_TARGETS) as MakeKind[];

/** True when `kind` names a registered generator. */
export function isMakeKind(kind: string): kind is MakeKind {
  return Object.hasOwn(MAKE_TARGETS, kind);
}
