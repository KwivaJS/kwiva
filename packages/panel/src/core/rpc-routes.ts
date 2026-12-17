// Single source of truth for the Panel RPC surface. Both the controller and
// the CLI route-tree codegen read this table, so the typed client cannot drift.

export interface PanelRpcRoute {
  readonly name: string;
  readonly method: "GET" | "POST" | "PUT";
  /** Path relative to `{base}/_rpc`. */
  readonly path: string;
  /** Suffix under the panel access ability. */
  readonly ability: string;
}

export const PANEL_RPC_ROUTES: readonly PanelRpcRoute[] = [
  { name: "panelAction", method: "POST", path: "/action", ability: "action" },
  {
    name: "panelMetrics",
    method: "POST",
    path: "/metrics",
    ability: "metrics",
  },
  { name: "panelSearch", method: "GET", path: "/search", ability: "search" },
  {
    name: "panelNotifications",
    method: "GET",
    path: "/notifications",
    ability: "notifications",
  },
  {
    name: "panelNotificationsRead",
    method: "POST",
    path: "/notifications/read",
    ability: "notifications",
  },
  {
    name: "panelPreferencesGet",
    method: "GET",
    path: "/preferences",
    ability: "preferences",
  },
  {
    name: "panelPreferencesPut",
    method: "PUT",
    path: "/preferences",
    ability: "preferences",
  },
  { name: "panelViewsGet", method: "GET", path: "/views", ability: "views" },
  { name: "panelViewsPost", method: "POST", path: "/views", ability: "views" },
  {
    name: "panelComments",
    method: "POST",
    path: "/comments",
    ability: "comments",
  },
  {
    name: "panelAttachments",
    method: "POST",
    path: "/attachments",
    ability: "attachments",
  },
  { name: "panelImport", method: "POST", path: "/import", ability: "import" },
  {
    name: "panelImportStatus",
    method: "GET",
    path: "/import/:id",
    ability: "import",
  },
  { name: "panelExport", method: "POST", path: "/export", ability: "export" },
  {
    name: "panelExportStatus",
    method: "GET",
    path: "/export/:id",
    ability: "export",
  },
  { name: "panelAudit", method: "GET", path: "/audit", ability: "audit" },
  { name: "panelHealth", method: "GET", path: "/health", ability: "health" },
  { name: "panelOps", method: "GET", path: "/ops", ability: "ops" },
];
