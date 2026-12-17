// Panel RPC dispatch. Handlers live in focused modules; the route table in
// `../core/rpc-routes` is the single source of RPC names.

import type { PanelContext } from "./context";
import { actionHandler, metricsHandler, searchHandler } from "./rpc-actions";
import { auditHandler, healthHandler, opsHandler } from "./rpc-ops";
import {
  attachmentHandler,
  commentHandler,
  exportHandler,
  exportStatusHandler,
  importHandler,
  importStatusHandler,
  notificationsHandler,
  notificationsReadHandler,
  preferencesGetHandler,
  preferencesPutHandler,
  viewsGetHandler,
  viewsPostHandler,
} from "./rpc-records";
import { notFound, type Handler } from "./rpc-support";

export type { Handler } from "./rpc-support";
export { actorOf, bodyOf, guarded, scopeOf } from "./rpc-support";

const HANDLERS: Readonly<Record<string, (context: PanelContext) => Handler>> = {
  panelAction: actionHandler,
  panelMetrics: metricsHandler,
  panelSearch: searchHandler,
  panelNotifications: notificationsHandler,
  panelNotificationsRead: notificationsReadHandler,
  panelPreferencesGet: preferencesGetHandler,
  panelPreferencesPut: preferencesPutHandler,
  panelViewsGet: viewsGetHandler,
  panelViewsPost: viewsPostHandler,
  panelComments: commentHandler,
  panelAttachments: attachmentHandler,
  panelImport: importHandler,
  panelImportStatus: importStatusHandler,
  panelExport: exportHandler,
  panelExportStatus: exportStatusHandler,
  panelAudit: auditHandler,
  panelHealth: healthHandler,
  panelOps: opsHandler,
};

/** Dispatch one RPC name to its handler. */
export function handlerFor(name: string, context: PanelContext): Handler {
  return HANDLERS[name]?.(context) ?? notFound;
}
