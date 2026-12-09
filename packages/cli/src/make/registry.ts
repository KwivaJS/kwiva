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
  | "factory"
  | "migration"
  | "seeder"
  | "page"
  | "mcp-tool"
  | "command";

export interface MakeTarget {
  /** Folder relative to the app root. */
  readonly folder: string;
  readonly extension: "ts" | "tsx";
  /** Const-name suffix ("" where the catalog mandates none). */
  readonly suffix: string;
  /** Prefix the file name with a timestamp (migrations). */
  readonly dated?: boolean;
}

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
};

export const MAKE_KINDS = Object.keys(MAKE_TARGETS) as MakeKind[];

/** True when `kind` names a registered generator. */
export function isMakeKind(kind: string): kind is MakeKind {
  return Object.hasOwn(MAKE_TARGETS, kind);
}
