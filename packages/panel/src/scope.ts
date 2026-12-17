// Tenant scope threaded through Panel stores and RPC handlers.

export interface PanelScope {
  readonly tenantId?: string;
}
