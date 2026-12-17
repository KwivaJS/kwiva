// Section-by-section validation of a merged Panel config.

import {
  bool,
  fail,
  int,
  list,
  localPath,
  nonEmpty,
  oneOf,
  optionalStr,
  section,
  str,
  strList,
  unique,
} from "./checks";

const ACCENTS = [
  "neutral",
  "blue",
  "violet",
  "emerald",
  "amber",
  "rose",
] as const;
const DENSITIES = ["comfortable", "compact", "dense"] as const;
const VIEWS = ["table", "board", "timeline", "gallery", "split"] as const;

function validateRoutes(config: Record<string, unknown>): void {
  const route = localPath(config["route"], "route");
  if (route !== "/" && route.endsWith("/"))
    fail("route", "must not end with /");
  if (route.includes("//")) fail("route", "must not contain //");
  if (route.includes("$")) fail("route", "must not contain dynamic segments");
  if (/\s/.test(route)) fail("route", "must not contain whitespace");
  if (config["defaultPanel"] !== undefined)
    nonEmpty(config["defaultPanel"], "defaultPanel");
  oneOf(config["mode"], ["generated", "curated", "hybrid"], "mode");
  oneOf(
    config["conflictPolicy"],
    ["curated-wins-redirect-generated", "suppress-generated", "coexist"],
    "conflictPolicy"
  );
  const auth = section(config, "auth");
  nonEmpty(auth["ability"], "auth.ability");
  nonEmpty(auth["tenantBypassAbility"], "auth.tenantBypassAbility");
  bool(config["enabled"], "enabled");
}

function validateAppearance(config: Record<string, unknown>): void {
  const branding = section(config, "branding");
  nonEmpty(branding["title"], "branding.title");
  for (const key of ["logo", "mark", "favicon"])
    optionalStr(branding[key], `branding.${key}`);

  const theme = section(config, "theme");
  oneOf(theme["default"], ["system", "light", "dark"], "theme.default");
  bool(theme["allowSwitch"], "theme.allowSwitch");
  bool(theme["highContrast"], "theme.highContrast");
  const accent = oneOf(theme["accent"], ACCENTS, "theme.accent");
  const presets = strList(theme["presets"], "theme.presets");
  unique(presets, "theme.presets");
  if (presets.length === 0) fail("theme.presets", "must not be empty");
  for (const preset of presets) oneOf(preset, ACCENTS, "theme.presets[]");
  if (!presets.includes(accent))
    fail("theme.presets", "must include theme.accent");
  oneOf(theme["radius"], ["default", "compact"], "theme.radius");
  oneOf(theme["density"], DENSITIES, "theme.density");
  oneOf(theme["font"], ["geist"], "theme.font");

  const layout = section(config, "layout");
  oneOf(layout["shell"], ["inset", "floating", "sidebar"], "layout.shell");
  oneOf(
    layout["collapsible"],
    ["icon", "offcanvas", "none"],
    "layout.collapsible"
  );
  oneOf(layout["side"], ["left", "right"], "layout.side");
}

function validateNavigation(config: Record<string, unknown>): void {
  const navigation = section(config, "navigation");
  oneOf(navigation["style"], ["sidebar"], "navigation.style");
  bool(navigation["commandPalette"], "navigation.commandPalette");
  oneOf(navigation["groups"], ["auto", "flat"], "navigation.groups");
  oneOf(
    navigation["persist"],
    ["cookie", "local", "none"],
    "navigation.persist"
  );
  const shortcut = str(navigation["shortcut"], "navigation.shortcut");
  if (!/^[a-z]$/i.test(shortcut))
    fail("navigation.shortcut", "must be one letter");

  const header = section(config, "header");
  for (const key of [
    "search",
    "notifications",
    "create",
    "themeToggle",
    "userMenu",
    "breadcrumbs",
  ])
    bool(header[key], `header.${key}`);
}

function validateFeatures(config: Record<string, unknown>): void {
  const features = section(config, "features");
  for (const [key, value] of Object.entries(features))
    bool(value, `features.${key}`);
  const generated = section(config, "generated");
  const models = section(generated, "models");
  if (models["include"] !== "*") {
    const include = strList(models["include"], "generated.models.include");
    unique(include, "generated.models.include");
  }
  unique(
    strList(models["exclude"], "generated.models.exclude"),
    "generated.models.exclude"
  );
  oneOf(
    models["groupBy"],
    ["permission", "module", "none"],
    "generated.models.groupBy"
  );
}

function validateResources(config: Record<string, unknown>): void {
  const resources = section(config, "resources");
  const perPage = int(resources["perPage"], "resources.perPage", 1, 100);
  const options = list(
    resources["perPageOptions"],
    "resources.perPageOptions"
  ).map((value, index) =>
    int(value, `resources.perPageOptions[${index}]`, 1, 100)
  );
  if (options.length === 0)
    fail("resources.perPageOptions", "must not be empty");
  if (new Set(options).size !== options.length)
    fail("resources.perPageOptions", "must not contain duplicates");
  if (!options.includes(perPage))
    fail("resources.perPageOptions", "must include resources.perPage");
  for (const key of ["trash", "export", "import", "inlineEdit", "bulkEdit"])
    bool(resources[key], `resources.${key}`);

  const views = section(config, "views");
  const fallback = oneOf(views["default"], VIEWS, "views.default");
  const enabled = list(views["enabled"], "views.enabled").map((value, index) =>
    oneOf(value, VIEWS, `views.enabled[${index}]`)
  );
  if (enabled.length === 0) fail("views.enabled", "must not be empty");
  if (new Set(enabled).size !== enabled.length)
    fail("views.enabled", "must not contain duplicates");
  if (!enabled.includes(fallback))
    fail("views.enabled", "must include views.default");
  const board = section(views, "board");
  optionalStr(board["groupBy"], "views.board.groupBy");
  bool(board["wipLimits"], "views.board.wipLimits");
  const timeline = section(views, "timeline");
  optionalStr(timeline["dateField"], "views.timeline.dateField");
  const gallery = section(views, "gallery");
  optionalStr(gallery["coverField"], "views.gallery.coverField");
  bool(section(views, "split")["enabled"], "views.split.enabled");
}

function validateExperience(config: Record<string, unknown>): void {
  const forms = section(config, "forms");
  oneOf(forms["layout"], ["sections", "stacked"], "forms.layout");
  bool(forms["autosave"], "forms.autosave");
  bool(forms["unsavedGuard"], "forms.unsavedGuard");
  int(forms["maxUploadMb"], "forms.maxUploadMb", 1, 1024);

  const dashboard = section(config, "dashboard");
  optionalStr(dashboard["default"], "dashboard.default");
  oneOf(
    dashboard["dateRange"],
    ["today", "last7", "last30", "last90", "custom"],
    "dashboard.dateRange"
  );
  bool(dashboard["compare"], "dashboard.compare");
  int(dashboard["refreshSeconds"], "dashboard.refreshSeconds", 0, 86_400);
  const grid = section(dashboard, "grid");
  int(grid["columns"], "dashboard.grid.columns", 1, 24);
  int(grid["rowHeight"], "dashboard.grid.rowHeight", 16, 512);
  bool(grid["draggable"], "dashboard.grid.draggable");
  bool(grid["resizable"], "dashboard.grid.resizable");

  const search = section(config, "search");
  int(search["minChars"], "search.minChars", 1, 10);
  int(search["debounceMs"], "search.debounceMs", 0, 2000);
  int(search["limit"], "search.limit", 1, 50);
  int(search["recent"], "search.recent", 0, 50);
  bool(search["scopes"], "search.scopes");
}

function validateServices(config: Record<string, unknown>): void {
  const notifications = section(config, "notifications");
  for (const key of ["center", "toast", "database", "mail", "broadcast"])
    bool(notifications[key], `notifications.${key}`);
  oneOf(
    notifications["digest"],
    ["off", "daily", "weekly"],
    "notifications.digest"
  );

  const audit = section(config, "audit");
  bool(audit["enabled"], "audit.enabled");
  bool(audit["diff"], "audit.diff");
  bool(audit["export"], "audit.export");
  const redact = strList(audit["redact"], "audit.redact");
  unique(redact, "audit.redact");
  for (const key of redact) nonEmpty(key, "audit.redact[]");

  const collaboration = section(config, "collaboration");
  for (const key of ["comments", "attachments", "subscriptions", "shares"])
    bool(collaboration[key], `collaboration.${key}`);
  const sharing = section(collaboration, "sharing");
  int(sharing["ttlDays"], "collaboration.sharing.ttlDays", 0, 3650);
  bool(sharing["readOnly"], "collaboration.sharing.readOnly");

  const uploads = section(config, "uploads");
  int(uploads["maxMb"], "uploads.maxMb", 1, 1024);
  unique(strList(uploads["accept"], "uploads.accept"), "uploads.accept");
}

function validateRuntime(config: Record<string, unknown>): void {
  const tenancy = section(config, "tenancy");
  oneOf(tenancy["scope"], ["auto", "off"], "tenancy.scope");
  bool(tenancy["allowPlatformAdmin"], "tenancy.allowPlatformAdmin");
  bool(tenancy["switcher"], "tenancy.switcher");

  oneOf(
    section(config, "preferences")["store"],
    ["database", "memory"],
    "preferences.store"
  );

  const i18n = section(config, "i18n");
  const tag = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
  if (!tag.test(str(i18n["locale"], "i18n.locale")))
    fail("i18n.locale", "must be a language tag");
  if (!tag.test(str(i18n["fallback"], "i18n.fallback")))
    fail("i18n.fallback", "must be a language tag");
  oneOf(i18n["rtl"], ["auto", "ltr", "rtl"], "i18n.rtl");

  const performance = section(config, "performance");
  int(
    performance["virtualizeAfter"],
    "performance.virtualizeAfter",
    0,
    100_000
  );
  for (const key of ["prefetch", "optimistic", "skeletons"])
    bool(performance[key], `performance.${key}`);

  const retention = section(config, "retention");
  for (const [key, value] of Object.entries(retention))
    int(value, `retention.${key}`, 0, 3650);

  const dev = section(config, "dev");
  bool(dev["gallery"], "dev.gallery");
  bool(dev["diagnostics"], "dev.diagnostics");
}

export const SECTION_VALIDATORS: ReadonlyArray<
  (config: Record<string, unknown>) => void
> = [
  validateRoutes,
  validateAppearance,
  validateNavigation,
  validateFeatures,
  validateResources,
  validateExperience,
  validateServices,
  validateRuntime,
];
