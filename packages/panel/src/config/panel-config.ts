// src/config/panel.ts section type (ADR-0013). Plain configuration, not a
// factory. Values are defaults; user preferences live in the preferences store.
//
// One source of truth per concern: `theme` owns density/radius/accent,
// `layout` owns the shell shape, `navigation` owns the command palette, and
// `route` is the PRIMARY base (additional panels declare their own route).

export type PanelAccent =
  "neutral" | "blue" | "violet" | "emerald" | "amber" | "rose";
export type PanelDensity = "comfortable" | "compact" | "dense";
export type PanelRadius = "default" | "compact";
export type PanelThemeMode = "system" | "light" | "dark";
export type PanelViewKind =
  "table" | "board" | "timeline" | "gallery" | "split";

export interface PanelFeatureFlags {
  readonly dashboard: boolean;
  readonly globalSearch: boolean;
  readonly audit: boolean;
  readonly queue: boolean;
  readonly schedule: boolean;
  readonly users: boolean;
  readonly sessions: boolean;
  readonly tenants: boolean;
  readonly storage: boolean;
  readonly search: boolean;
  readonly mcp: boolean;
  readonly settings: boolean;
  readonly events: boolean;
  readonly health: boolean;
  readonly impersonation: boolean;
}

export interface PanelConfig {
  readonly enabled: boolean;
  /** Primary base: shell entry, RPC surface and shared pages. */
  readonly route: string;
  readonly mode: "generated" | "curated" | "hybrid";
  /** Const name of the panel mounted at `route`. */
  readonly defaultPanel?: string;
  readonly conflictPolicy:
    "curated-wins-redirect-generated" | "suppress-generated" | "coexist";
  readonly auth: {
    readonly ability: string;
    readonly tenantBypassAbility: string;
  };
  /** Identity only; visual values live under `theme`. */
  readonly branding: {
    readonly title: string;
    readonly logo?: string;
    readonly mark?: string;
    readonly favicon?: string;
  };
  readonly theme: {
    readonly default: PanelThemeMode;
    readonly allowSwitch: boolean;
    readonly highContrast: boolean;
    readonly accent: PanelAccent;
    readonly presets: readonly PanelAccent[];
    readonly radius: PanelRadius;
    readonly density: PanelDensity;
    readonly font: "geist";
  };
  readonly layout: {
    readonly shell: "inset" | "floating" | "sidebar";
    readonly collapsible: "icon" | "offcanvas" | "none";
    readonly side: "left" | "right";
  };
  readonly navigation: {
    readonly style: "sidebar";
    readonly commandPalette: boolean;
    readonly groups: "auto" | "flat";
    readonly persist: "cookie" | "local" | "none";
    readonly shortcut: string;
  };
  readonly header: {
    readonly search: boolean;
    readonly notifications: boolean;
    readonly create: boolean;
    readonly themeToggle: boolean;
    readonly userMenu: boolean;
    readonly breadcrumbs: boolean;
  };
  readonly features: PanelFeatureFlags;
  readonly generated: {
    readonly models: {
      readonly include: "*" | readonly string[];
      readonly exclude: readonly string[];
      readonly groupBy: "permission" | "module" | "none";
    };
  };
  readonly resources: {
    readonly perPage: number;
    readonly perPageOptions: readonly number[];
    readonly trash: boolean;
    readonly export: boolean;
    readonly import: boolean;
    readonly inlineEdit: boolean;
    readonly bulkEdit: boolean;
  };
  readonly views: {
    readonly default: PanelViewKind;
    readonly enabled: readonly PanelViewKind[];
    readonly board: { readonly groupBy?: string; readonly wipLimits: boolean };
    readonly timeline: { readonly dateField?: string };
    readonly gallery: { readonly coverField?: string };
    readonly split: { readonly enabled: boolean };
  };
  readonly forms: {
    readonly layout: "sections" | "stacked";
    readonly autosave: boolean;
    readonly unsavedGuard: boolean;
    readonly maxUploadMb: number;
  };
  readonly dashboard: {
    readonly default?: string;
    readonly dateRange: "today" | "last7" | "last30" | "last90" | "custom";
    readonly compare: boolean;
    readonly refreshSeconds: number;
    readonly grid: {
      readonly columns: number;
      readonly rowHeight: number;
      readonly draggable: boolean;
      readonly resizable: boolean;
    };
  };
  readonly search: {
    readonly minChars: number;
    readonly debounceMs: number;
    readonly limit: number;
    readonly scopes: boolean;
    readonly recent: number;
  };
  readonly notifications: {
    readonly center: boolean;
    readonly toast: boolean;
    readonly database: boolean;
    readonly mail: boolean;
    readonly broadcast: boolean;
    readonly digest: "off" | "daily" | "weekly";
  };
  readonly audit: {
    readonly enabled: boolean;
    readonly redact: readonly string[];
    readonly diff: boolean;
    readonly export: boolean;
  };
  readonly collaboration: {
    readonly comments: boolean;
    readonly attachments: boolean;
    readonly subscriptions: boolean;
    readonly shares: boolean;
    readonly sharing: { readonly ttlDays: number; readonly readOnly: boolean };
  };
  readonly uploads: {
    readonly maxMb: number;
    readonly accept: readonly string[];
  };
  readonly tenancy: {
    readonly scope: "auto" | "off";
    readonly allowPlatformAdmin: boolean;
    readonly switcher: boolean;
  };
  readonly preferences: { readonly store: "database" | "memory" };
  readonly i18n: {
    readonly locale: string;
    readonly fallback: string;
    readonly rtl: "auto" | "ltr" | "rtl";
  };
  readonly performance: {
    readonly virtualizeAfter: number;
    readonly prefetch: boolean;
    readonly optimistic: boolean;
    readonly skeletons: boolean;
  };
  readonly retention: {
    readonly auditDays: number;
    readonly notificationDays: number;
    readonly exportDays: number;
    readonly importDays: number;
    readonly revisionDays: number;
    readonly actionDays: number;
  };
  readonly dev: { readonly gallery: boolean; readonly diagnostics: boolean };
}

/** Recursive partial used for the `src/config/panel.ts` input section. */
export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

export type PanelConfigInput = DeepPartial<PanelConfig>;

export const DEFAULT_PANEL_CONFIG: PanelConfig = {
  enabled: true,
  route: "/panel",
  mode: "hybrid",
  conflictPolicy: "curated-wins-redirect-generated",
  auth: { ability: "panel.access", tenantBypassAbility: "panel.tenant.bypass" },
  branding: { title: "Operations" },
  theme: {
    default: "system",
    allowSwitch: true,
    highContrast: true,
    accent: "neutral",
    presets: ["neutral", "blue", "violet", "emerald", "amber", "rose"],
    radius: "default",
    density: "comfortable",
    font: "geist",
  },
  layout: { shell: "inset", collapsible: "icon", side: "left" },
  navigation: {
    style: "sidebar",
    commandPalette: true,
    groups: "auto",
    persist: "cookie",
    shortcut: "b",
  },
  header: {
    search: true,
    notifications: true,
    create: true,
    themeToggle: false,
    userMenu: false,
    breadcrumbs: false,
  },
  features: {
    dashboard: true,
    globalSearch: true,
    audit: true,
    queue: true,
    schedule: true,
    users: true,
    sessions: true,
    tenants: true,
    storage: true,
    search: true,
    mcp: true,
    settings: true,
    events: false,
    health: true,
    impersonation: false,
  },
  generated: {
    models: { include: "*", exclude: [], groupBy: "permission" },
  },
  resources: {
    perPage: 25,
    perPageOptions: [10, 25, 50, 100],
    trash: true,
    export: true,
    import: true,
    inlineEdit: true,
    bulkEdit: true,
  },
  views: {
    default: "table",
    enabled: ["table", "board", "timeline", "gallery", "split"],
    board: { wipLimits: false },
    timeline: {},
    gallery: {},
    split: { enabled: true },
  },
  forms: {
    layout: "sections",
    autosave: false,
    unsavedGuard: true,
    maxUploadMb: 20,
  },
  dashboard: {
    dateRange: "last30",
    compare: true,
    refreshSeconds: 60,
    grid: { columns: 12, rowHeight: 80, draggable: true, resizable: true },
  },
  search: { minChars: 2, debounceMs: 200, limit: 8, scopes: true, recent: 8 },
  notifications: {
    center: true,
    toast: true,
    database: true,
    mail: false,
    broadcast: false,
    digest: "daily",
  },
  audit: {
    enabled: true,
    redact: ["password", "token", "secret"],
    diff: true,
    export: true,
  },
  collaboration: {
    comments: true,
    attachments: true,
    subscriptions: true,
    shares: true,
    sharing: { ttlDays: 7, readOnly: true },
  },
  uploads: {
    maxMb: 20,
    accept: [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "text/csv",
      "application/json",
    ],
  },
  tenancy: { scope: "auto", allowPlatformAdmin: true, switcher: true },
  preferences: { store: "database" },
  i18n: { locale: "en", fallback: "en", rtl: "auto" },
  performance: {
    virtualizeAfter: 100,
    prefetch: true,
    optimistic: true,
    skeletons: true,
  },
  retention: {
    auditDays: 365,
    notificationDays: 90,
    exportDays: 30,
    importDays: 30,
    revisionDays: 365,
    actionDays: 90,
  },
  dev: { gallery: true, diagnostics: true },
};
