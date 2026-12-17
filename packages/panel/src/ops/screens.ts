// App-local operations screens with capability detection (Panel plan §9.9).

export interface OpsScreen {
  readonly key: string;
  readonly label: string;
  readonly icon: string;
  readonly capability: string;
  readonly route: string;
}

export const OPS_SCREENS: readonly OpsScreen[] = [
  {
    key: "queue",
    label: "Queue",
    icon: "tray",
    capability: "jobs",
    route: "queue",
  },
  {
    key: "schedule",
    label: "Schedule",
    icon: "clock",
    capability: "jobs",
    route: "schedule",
  },
  {
    key: "users",
    label: "Users",
    icon: "users",
    capability: "auth",
    route: "users",
  },
  {
    key: "sessions",
    label: "Sessions",
    icon: "monitor",
    capability: "auth",
    route: "sessions",
  },
  {
    key: "tenants",
    label: "Tenants",
    icon: "buildings",
    capability: "auth",
    route: "tenants",
  },
  {
    key: "storage",
    label: "Storage",
    icon: "folder",
    capability: "storage",
    route: "storage",
  },
  {
    key: "search",
    label: "Search",
    icon: "magnifying-glass",
    capability: "search",
    route: "search",
  },
  { key: "mcp", label: "MCP", icon: "plug", capability: "mcp", route: "mcp" },
  {
    key: "settings",
    label: "Settings",
    icon: "gear",
    capability: "config",
    route: "settings",
  },
  {
    key: "events",
    label: "Events",
    icon: "activity",
    capability: "events",
    route: "events",
  },
  {
    key: "health",
    label: "Health",
    icon: "heartbeat",
    capability: "runtime",
    route: "health",
  },
  {
    key: "audit",
    label: "Audit",
    icon: "list-checks",
    capability: "audit",
    route: "audit",
  },
];

export function availableOps(
  capabilities: ReadonlySet<string>
): readonly OpsScreen[] {
  return OPS_SCREENS.filter((screen) => capabilities.has(screen.capability));
}
