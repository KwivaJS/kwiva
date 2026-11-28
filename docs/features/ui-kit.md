# Kwiva UI Kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@kwiva/ui-kit` as the single visual layer for Kwiva: a shadcn-derived component library with copy-in extensibility, Phosphor icons, Tailwind v4 semantic tokens, accessible primitives, dense data views and charts. It is the sole owner of every UI engine and the design language used by `@kwiva/panel`, `@kwiva/cms` and app pages.

**Architecture:** shadcn component source is compiled into the package rather than installed as a runtime dependency. Radix UI, cmdk, Tailwind v4, React, TanStack Table, TanStack Virtual, dnd-kit, Recharts and Phosphor are sealed in clearly-named adapter files and never re-exported unwrapped. The visual language follows the Nexora CRM reference: neutral oklch tokens, `0.625rem` radius base, Geist Variable, 4px spacing grid, compact controls, restrained cards, 150–250 ms motion. Components are plain React exports, not `defineX` constructs; app-facing constructs remain factories. **There is no calendar component, calendar view or date-picker engine** — date inputs use styled native controls.

**Tech Stack:** Bun 1.4.0, strict TypeScript, Radix UI primitives, shadcn-generated component source, `@phosphor-icons/react`, Tailwind v4 + `@tailwindcss/vite` build-time compiler, `class-variance-authority`, `clsx`, `tailwind-merge`, `@tanstack/react-table` v9, `@tanstack/react-virtual`, `dnd-kit`, `recharts`, `cmdk` (only beneath the shadcn `Command` component), React 19, `@fontsource-variable/geist`, `@kwiva/core` logger for runtime diagnostics, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/panel.md` — the back office that consumes this package
- `docs/framework/12-ui.md` — pages, layouts, rendering
- `docs/framework/04-stack-decision.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0025-adr-numbering-registry.md`
- `docs/engineering-coding-standard.md` — rules 1–6, 10, 11

**Document map:** `docs/features/ui-kit.md` owns tokens, components, icons and view engines. `docs/features/panel.md` owns composition, routes, security and descriptors. UI-kit never imports Panel or CMS.

**Visual reference:** `C:\Users\MartinsDevSpace\Desktop\projects\nexora-crm` — `packages/ui/src/styles/globals.css` (tokens), `packages/ui/src/components/` (shadcn-style primitives), `apps/web/src/components/` (shell, dashboard, leads table, pipeline board, command palette, notification center, settings).

---

## Global constraints

- Runtime and package manager are Bun 1.4.0.
- App code imports only `@kwiva/*`. Every third-party UI package is imported only inside `@kwiva/ui-kit`, and only inside the adapter file named for it (coding standard rule 4).
- `@kwiva/ui-kit` has no `@kwiva/panel`, `@kwiva/cms` or `@kwiva/cloud` dependency. `@kwiva/ui` depends on `@kwiva/ui-kit`; never the reverse.
- UI components are plain React exports. No `defineX` factory or `make:` generator is required for them (coding standard rule 5). Only app-facing framework constructs use factories.
- Radix, shadcn source and Phosphor are never bare re-exported. Every public export has an explicit Kwiva-owned return type (coding standard rule 3).
- shadcn is a **code source**, not a runtime dependency. Components are generated into the package, kept readable, and can be copied into an app with `kwiva ui:add <component>` for local modification.
- The only icon set is Phosphor. No lucide, Heroicons or inline SVG icon library. App code references icon **names**, resolved through the registry.
- No calendar: no `react-day-picker`, no `Calendar` component, no `CalendarView`, no calendar field, no calendar page. Native `<input type="date|datetime-local|time">` elements styled by ui-kit cover date entry.
- Tokens are semantic, not raw utility colors: components use `success`, `warning`, `danger`, `info`, never `emerald-*`, `amber-*`, `rose-*`.
- Every component supports light/dark, comfortable/compact/dense, LTR/RTL, keyboard navigation, disabled/loading/error/empty states and WCAG 2.2 AA.
- No file over 400 lines, no non-test function over 80 lines; baselines only shrink.
- Every domain folder under `src/` has an `index.ts`; unit tests co-located, fixtures/snapshots under `src/tests/`.
- Runtime diagnostics go through `@kwiva/core`'s logger; no ad-hoc `console.log`.
- Reduced motion is respected; no animation library.

---

## 0. Product boundary

UI-kit owns:

- Token contract, theme provider, density, accent presets, high contrast and RTL scaffolding.
- shadcn-derived component source compiled into the package.
- Phosphor icon registry and resolver.
- Form fields, data-display components, shell components, feedback overlays.
- Five view engines: table, board, timeline, gallery, split.
- Charts and stat cards.
- CSS build descriptor consumed by CLI and provider builds.
- Component gallery and its snapshot set.

UI-kit does not own:

- Application routes, pages, layouts or navigation content — `@kwiva/ui` and apps do.
- Descriptors, manifests, factories, security or audit — `@kwiva/panel` does.
- Data fetching — `@kwiva/client` hooks do.
- SQL, file bytes or provider SDKs.
- A calendar or date-picker engine.

---

## 1. Package structure

```text
packages/ui-kit/
  package.json
  tsconfig.json
  README.md                       # opens with ADR + engine header comment
  src/
    index.ts
    tokens/                       # token types, presets, CSS variable map
    theme/                        # ThemeProvider, ThemeToggle, density, high contrast, RTL
    primitives/                   # shadcn-generated source, Radix wrappers
      shadcn/                     # readable component source, one component per file
      radix-adapter.ts            # the only file importing @radix-ui/*
      command-adapter.ts          # the only file importing cmdk
    icons/                        # Icon wrapper, name registry
      phosphor-adapter.ts         # the only file importing @phosphor-icons/react
      icon-names.gen.ts           # generated from the Phosphor export list
    forms/                        # field components and layout
    table/                        # DataTable engine
      table-adapter.ts            # the only file importing @tanstack/react-table
      virtual-adapter.ts          # the only file importing @tanstack/react-virtual
    views/                        # board, timeline, gallery, split
      dnd-adapter.ts              # the only file importing dnd-kit
    charts/                       # chart engine and chart types
      chart-adapter.ts            # the only file importing recharts
    feedback/                     # toast, banner, dialog, sheet, command, notifications
    navigation/                   # sidebar, topbar, breadcrumbs, switchers, menus
    layout/                       # app shell, page header, settings layout, dashboard grid
    data/                         # stat, sparkline, timeline, activity, descriptions
    utils/                        # cn, formatters, a11y helpers
    styles/                       # globals.css, tokens.css, density.css
    gallery/                      # component gallery routes and fixtures
    build/                        # CSS compile helper + asset descriptor
    tests/
      fixtures/
      integration/
      types/
      __snapshots__/
  styles.css                      # compiled stylesheet shipped to apps
```

Engine adapters are the only import sites:

| Engine                    | Adapter file                                                      |
| ------------------------- | ----------------------------------------------------------------- |
| `@radix-ui/react-*`       | `src/primitives/radix-adapter.ts`                                 |
| `cmdk`                    | `src/primitives/command-adapter.ts`                               |
| `@phosphor-icons/react`   | `src/icons/phosphor-adapter.ts`                                   |
| `@tanstack/react-table`   | `src/table/table-adapter.ts`                                      |
| `@tanstack/react-virtual` | `src/table/virtual-adapter.ts`                                    |
| `dnd-kit`                 | `src/views/dnd-adapter.ts`                                        |
| `recharts`                | `src/charts/chart-adapter.ts`                                     |
| `tailwindcss`             | `src/build/css-compiler.ts`                                       |
| `react`, `react-dom`      | peer deps; imported by components, sealed by the package boundary |

### 1.1 Public subpaths

| Subpath                    | Purpose                                       |
| -------------------------- | --------------------------------------------- |
| `@kwiva/ui-kit`            | Components, patterns, hooks, `cn`, formatters |
| `@kwiva/ui-kit/tokens`     | Token types, presets, CSS variable helpers    |
| `@kwiva/ui-kit/forms`      | Field components and form layout              |
| `@kwiva/ui-kit/table`      | Headless table + DataTable                    |
| `@kwiva/ui-kit/charts`     | Chart engine and chart types                  |
| `@kwiva/ui-kit/views`      | Board, timeline, gallery, split               |
| `@kwiva/ui-kit/icons`      | Icon registry and resolver                    |
| `@kwiva/ui-kit/build`      | CSS compile + asset descriptor                |
| `@kwiva/ui-kit/styles.css` | Compiled token + utility stylesheet           |

`@kwiva/panel` root must not pull Recharts, the table engine or the gallery. Panel's charts and table views import the narrow subpaths only.

---

## 2. Design DNA

### 2.1 What is adopted from Nexora CRM

- Neutral canvas; color is signal only — status, charts, trends.
- Inset, collapsible sidebar with rail; compact 56px header.
- Consistent rhythm: header → toolbar → content → footer, 16px gaps.
- Restrained cards: `rounded-xl`, 1px ring, muted footers, no heavy shadows.
- Dense but breathable data: 14px base, `tabular-nums`, 40px table header, 8px cell padding.
- Sheets for create/edit; dialogs for confirmation.
- KPI cards with icon tile, trend badge, large number, sparkline.
- Charts with tokenized series, clean tooltips and an accessible table fallback.
- Settings with a sticky grouped sub-nav and content cards.
- Command palette with grouped results and type labels.
- Kanban board and multiple data views as first-class surfaces.
- Lazy-loaded cards with layout-matched skeletons.
- Fast, subtle motion with reduced-motion guards.

### 2.2 What is deliberately changed

| Nexora choice                      | Kwiva decision                                                           |
| ---------------------------------- | ------------------------------------------------------------------------ |
| Base UI primitives                 | shadcn component source over Radix primitives, for copy-in extensibility |
| lucide-react icons                 | `@phosphor-icons/react` through a kwiva icon registry                    |
| `cmdk` as a general primitive      | `cmdk` only beneath shadcn `Command`, sealed in one adapter              |
| `cn` npm package                   | One local `cn` helper (clsx + tailwind-merge)                            |
| `@tanstack/react-form`             | `@kwiva/client`'s `useForm`; ui-kit supplies fields and layout           |
| Vite/TanStack Start specifics      | Kwiva build and page system                                              |
| Hardcoded demo data                | Typed descriptors and real adapters                                      |
| Raw `emerald/amber/rose` utilities | Semantic `success/warning/danger/info` tokens                            |
| Calendar page and views            | Removed entirely                                                         |

### 2.3 Design charter

1. Neutral-first. Color is signal, not decoration.
2. One primary action per view.
3. Content before chrome.
4. Dense but breathable: 4px grid, 16px card padding, 16px page gaps, 24px section gaps.
5. Keyboard is a first-class input.
6. Instant feedback: optimistic where safe, skeleton where not.
7. Every state is designed: empty, loading, error, forbidden, not-found, offline-ish.
8. One pattern per job: sheets for forms, dialogs for confirms, pages for multi-step.
9. Accessible by default — WCAG 2.2 AA, not a later audit.
10. Honest UI: no fake durability, no hidden destructive actions, no pretend data.

---

## 3. Token contract

```css
/* primitive → semantic → component */
:root {
  --kwiva-font-sans: "Geist Variable", ui-sans-serif, system-ui, sans-serif;
  --kwiva-font-mono: "Geist Mono", ui-monospace, monospace;

  --kwiva-bg: oklch(1 0 0);
  --kwiva-fg: oklch(0.145 0 0);
  --kwiva-card: oklch(1 0 0);
  --kwiva-muted: oklch(0.97 0 0);
  --kwiva-muted-fg: oklch(0.556 0 0);
  --kwiva-border: oklch(0.922 0 0);
  --kwiva-ring: oklch(0.708 0 0);

  --kwiva-primary: oklch(0.205 0 0);
  --kwiva-primary-fg: oklch(0.985 0 0);

  --kwiva-success: oklch(0.65 0.15 155);
  --kwiva-warning: oklch(0.75 0.15 75);
  --kwiva-danger: oklch(0.577 0.245 27.325);
  --kwiva-info: oklch(0.62 0.15 250);

  --kwiva-chart-1: oklch(0.62 0.18 255);
  --kwiva-chart-2: oklch(0.65 0.15 155);
  --kwiva-chart-3: oklch(0.75 0.15 75);
  --kwiva-chart-4: oklch(0.6 0.2 300);
  --kwiva-chart-5: oklch(0.65 0.2 15);

  --kwiva-radius: 0.625rem;
  --kwiva-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --kwiva-duration-fast: 150ms;
  --kwiva-duration: 200ms;
  --kwiva-duration-slow: 250ms;

  --kwiva-shadow-xs: 0 1px 2px oklch(0 0 0 / 0.04);
  --kwiva-shadow-sm: 0 1px 3px oklch(0 0 0 / 0.08);
  --kwiva-shadow-md: 0 4px 12px oklch(0 0 0 / 0.1);
  --kwiva-shadow-lg: 0 12px 32px oklch(0 0 0 / 0.14);
}
```

| Group      | Tokens                                                                      |
| ---------- | --------------------------------------------------------------------------- |
| Surface    | `bg`, `fg`, `card`, `popover`, `muted`, `accent`, `border`, `input`, `ring` |
| Status     | `success`, `warning`, `danger`, `info` plus foreground variants             |
| Sidebar    | `sidebar`, `sidebar-fg`, `sidebar-accent`, `sidebar-border`, `sidebar-ring` |
| Charts     | `chart-1..8`, `chart-grid`, `chart-axis`, `chart-tooltip`                   |
| Radius     | `sm/md/lg/xl/2xl/3xl/4xl` derived from `--kwiva-radius`                     |
| Typography | `font-sans`, `font-mono`, sizes, weights, tracking                          |
| Spacing    | 4px scale, card spacing, page gap, section gap                              |
| Motion     | durations, easing, reduced-motion fallback                                  |
| Elevation  | `xs/sm/md/lg`                                                               |
| Z-index    | base, dropdown, sticky, overlay, modal, toast, tooltip                      |
| Density    | control height, row height, card padding, font size                         |

Density presets:

| Density     | Control | Table row | Card padding | Font |
| ----------- | ------- | --------- | ------------ | ---- |
| Comfortable | 32px    | 48px      | 16px         | 14px |
| Compact     | 28px    | 40px      | 12px         | 13px |
| Dense       | 24px    | 32px      | 8px          | 12px |

Accent presets: `neutral`, `blue`, `violet`, `emerald`, `amber`, `rose`. High-contrast mode raises border and text contrast without changing layout. RTL uses logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`) throughout.

### 3.1 Component rules

| Component   | Rule                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Card        | `rounded-xl`, `ring-1 ring-foreground/10`, `--card-spacing` 16/12, muted footer                                                          |
| Button      | 32px default, 28px small, 24px xs, 36px large; default/outline/secondary/ghost/destructive/link; 3px focus ring; `active:translate-y-px` |
| Input       | 32px, `rounded-lg`, 3px focus ring, invalid ring, disabled muted                                                                         |
| Badge       | 20px, `rounded-4xl`, 6 variants, icon slots                                                                                              |
| Table       | 40px header, 8px cell padding, row hover `muted/50`, selected `muted`                                                                    |
| Sheet       | Right slide-over, `max-w-sm` default, sticky footer                                                                                      |
| Dialog      | `max-w-sm`, 16px padding, footer on muted background                                                                                     |
| Chart       | Tokenized series, rounded tooltip, shadow-lg, accessible table fallback                                                                  |
| Stat        | Icon tile, trend badge, 24px tabular number, sparkline                                                                                   |
| Empty state | Icon, title, one-sentence description, one CTA                                                                                           |
| Toast       | Bottom-right desktop, top mobile, 4s default, action slot                                                                                |
| Command     | Dialog at top third, grouped results, type labels, keyboard hints                                                                        |
| Date input  | Styled native `date`/`datetime-local`/`time` input; no calendar popover                                                                  |

Motion: 150ms hover/press, 200ms popovers/sheets, 250ms page transitions. Reduced motion disables transforms and staggered entrances. Focus ring is never removed. Minimum target 24×24 CSS px, 32px preferred. Contrast 4.5:1 text, 3:1 UI.

---

## 4. Component inventory

### 4.1 shadcn-derived primitives

Accordion, Alert, AlertDialog, AspectRatio, Avatar, AvatarGroup, Badge, Breadcrumb, Button, ButtonGroup, Card, Checkbox, Collapsible, Command, Dialog, Drawer, DropdownMenu, HoverCard, Input, InputGroup, Label, Menubar, Popover, Progress, RadioGroup, Resizable, ScrollArea, Select, Separator, Sheet, Skeleton, Slider, Switch, Table, Tabs, Textarea, Toggle, ToggleGroup, Tooltip.

Each component is generated from shadcn source, rewritten to import Radix only through `radix-adapter.ts`, restyled to Kwiva tokens, and stored as readable source under `src/primitives/shadcn/`.

Extensibility contract for `kwiva ui:add <component>`:

- copies the component source into `src/ui/components/` in the app
- rewrites imports to `@kwiva/ui-kit/*` or leaves local Radix import only if the app explicitly opts into owning that engine
- preserves `data-slot` attributes so token overrides keep working
- records the copied component in a manifest so `kwiva ui:diff` can show drift

### 4.2 Phosphor icon registry

```ts
import { Icon } from "@kwiva/ui-kit/icons";

<Icon name="article" weight="duotone" size={16} />
```

- `icon-names.gen.ts` is generated from the Phosphor export list and gives a closed, typed union of names.
- `phosphor-adapter.ts` is the only file importing `@phosphor-icons/react`; it maps names to components lazily.
- Icons are tree-shakeable through direct named imports in the adapter.
- App-specific names are registered with `registerIcons({ ... })` in `src/config/ui.ts`; no engine import in app code.
- Weight, size and color come from props or tokens; no hardcoded hex values.
- All icon-only controls require an accessible label.

### 4.3 Form fields

Text, Number, Currency, Percent, Phone, Email, URL, Password, Search, Tags, Color, Date, Time, DateTime, DateRange, Timezone, Select, MultiSelect, Combobox, DependentSelect, RadioCards, CheckboxList, Switch, Slider, Rating, File, Image, Dropzone, JSON, Code, Markdown, RichText (later), Address, Repeater, Builder, Wizard, Fieldset, FieldGroup, FormActions, UnsavedGuard, AutosaveIndicator.

Date, Time, DateTime and DateRange use styled native inputs. There is no calendar popover and no calendar component in the inventory.

### 4.4 Data display

DataTable, TableToolbar, TablePagination, ColumnManager, FilterBuilder, FilterChip, SortMenu, DensityMenu, RowActions, BulkActionBar, EmptyState, ErrorState, LoadingState, SkeletonTable, InlineEdit, DetailGrid, DescriptionList, Stat, StatGroup, Sparkline, TrendBadge, ProgressBar, Meter, Timeline, ActivityFeed, DiffViewer, CommentThread, AttachmentList, TagList, CopyButton, PermissionMatrix, CapabilityBadge.

### 4.5 Views

Board, BoardColumn, BoardCard, TimelineView, GalleryView, SplitView, ResizablePanel, VirtualList. **No CalendarView.**

Board drag and drop uses dnd-kit with keyboard move alternatives. Timeline, gallery and split are descriptor-driven and share the same filter/sort context as the table.

### 4.6 Feedback and overlays

ToastRegion, ConfirmDialog, DestructiveConfirm, Banner, ImpersonationBanner, Alert, Callout, CommandPalette, NotificationCenter, NotificationItem, OnboardingChecklist, TourStep (opt-in).

### 4.7 Navigation and layout

AppShell, Sidebar, SidebarNav, SidebarGroup, SidebarRail, SidebarTrigger, Topbar, PageHeader, SectionHeader, Breadcrumbs, WorkspaceSwitcher, TenantSwitcher, UserMenu, ThemeToggle, SettingsLayout, SettingsNav, DashboardGrid, WidgetFrame, SkipLinks.

### 4.8 Charts

ChartContainer, AreaChart, LineChart, BarChart, StackedBarChart, HorizontalBarChart, PieChart, DonutChart, RadarChart, RadialChart, FunnelChart, ScatterChart, TreemapChart, HeatmapChart, GaugeChart, BulletChart, ChartTooltip, ChartLegend, ChartEmpty, ChartSkeleton, ChartDataTable (a11y fallback), ChartExport.

`ChartContainer` is the only public entry; Recharts is loaded in a lazy chunk. Every chart has a text summary and an accessible `<table>` fallback.

---

## 5. Page patterns to codify

1. **App shell** — inset sidebar, icon collapse, rail, mobile sheet, 56px header.
2. **Page header** — title, description, actions, optional tabs.
3. **Toolbar** — search, segmented filter tabs, filter menu, column menu, density, export.
4. **Table page** — header → toolbar → table card → pagination.
5. **Detail page** — header card + asymmetric 3-column grid (`0.85fr / 1.45fr / 0.85fr`).
6. **Form sheet** — header, scrollable body, sticky footer, inline errors.
7. **Settings** — sticky grouped sub-nav plus content cards.
8. **Dashboard** — 12-column grid, KPI row, widget cards, date range.
9. **Board** — horizontal columns, rich cards, drag/drop plus keyboard move.
10. **Timeline / gallery / split** — shared filter context, no calendar.
11. **Command palette** — `⌘K`, grouped results, recents, actions.
12. **Notifications** — dropdown with icon map, unread dot, hover actions, "view all".

---

## 6. Accessibility

- axe-clean for every component in every state; zero serious or critical findings.
- Full keyboard reachability; focus visible with a 3px ring; focus returns after dialogs and sheets.
- `aria-sort`, `aria-selected`, `aria-busy`, `aria-live` for async work, labelled dialogs, described invalid fields.
- Reduced motion, forced colors and high contrast verified in the gallery.
- Charts expose `ChartDataTable` and a text summary; color is never the only signal.
- RTL mirrored with logical properties; tested with a locale fixture.

---

## 7. Waves

**A1 — Design lock and tokens.** Nexora audit, token contract, theme provider, dark mode, density, accent presets, high contrast, RTL scaffolding, CSS build, gallery shell. Exit: token snapshot, no FOUC, theme/density switch, RTL smoke, gallery boots.

**A2 — shadcn source, Radix seal, Phosphor registry.** Generate components into `src/primitives/shadcn/`, seal Radix and cmdk, build the icon registry, implement the field system, validation display, unsaved guard and autosave indicator. Exit: component tests, axe, keyboard, `kwiva ui:add` roundtrip, visual snapshots.

**A3 — Data display.** TanStack Table wrapper, virtualization, column manager, filter builder, pagination, selection, grouping, aggregates, board, timeline, gallery, split. Exit: 10k-row performance, keyboard grid, a11y. Confirm no calendar engine was introduced.

**A4 — Shell and feedback.** App shell, sidebar, topbar, page header, breadcrumbs, settings layout, command palette, notification center, switchers, toasts, banners, confirm dialogs, sheets, drawers, resizable panels, skip links. Exit: shell keyboard flow, focus management, responsive layout.

**A5 — Charts and stats.** Recharts wrapper, 15 chart types, stat cards, sparklines, gauges, funnels, heatmaps, accessible fallback, export. Exit: lazy chart chunk, visual snapshots, a11y.

---

## 8. Verification

| ID   | Claim                                                    | Evidence                 |
| ---- | -------------------------------------------------------- | ------------------------ |
| U-01 | Only adapter files import their engines                  | `engine-imports.test.ts` |
| U-02 | Every public export has a Kwiva-owned type               | `.d.ts` scan             |
| U-03 | No calendar engine, component or view exists             | dependency + source scan |
| U-04 | No lucide or other icon package exists                   | dependency scan          |
| U-05 | shadcn is not a runtime dependency                       | package.json assertion   |
| U-06 | Token snapshot matches the approved contract             | snapshot test            |
| U-07 | Light/dark, three densities, LTR/RTL all render          | visual snapshots         |
| U-08 | Every component has empty/loading/error/disabled states  | gallery smoke test       |
| U-09 | axe-clean across the gallery                             | axe report               |
| U-10 | Keyboard reachability and focus return                   | tab-order test           |
| U-11 | Charts have table fallback and summary                   | DOM assertion            |
| U-12 | Table handles 10k rows without dropping frames           | trace                    |
| U-13 | `kwiva ui:add` produces a compiling local override       | generator test           |
| U-14 | CSS build emits no FOUC and ships `styles.css`           | build assertion          |
| U-15 | Panel root chunk contains no Recharts/table/gallery code | bundle scan              |

Gates: `engine-imports.test.ts`, `graph.test.ts`, `barrel-surface.test.ts`, `size-budget.test.ts`, `folder-convention.test.ts`, plus a new `ui-kit-gallery.test.ts`.

Verification after doc-only changes:

```bash
git diff --check -- docs/features docs/framework
```

---

## 9. ADR register

Slots are allocated by `ADR-0025`. UI-kit owns **ADR-0120–ADR-0131** after the registry amendment adds its block.

| ADR      | Title                                        | Decision                                                 |
| -------- | -------------------------------------------- | -------------------------------------------------------- |
| ADR-0120 | ui-kit owns the design system                | All visual engines and tokens in one package             |
| ADR-0121 | shadcn source over runtime dependency        | Copy-in extensibility; Radix sealed beneath it           |
| ADR-0122 | Phosphor as the single icon set              | Typed name registry, no other icon package               |
| ADR-0123 | Nexora-derived token contract                | Neutral oklch, `0.625rem` radius, Geist, density presets |
| ADR-0124 | No calendar surface                          | Native styled date inputs, no date-picker engine         |
| ADR-0125 | Five view engines                            | Table, board, timeline, gallery, split                   |
| ADR-0126 | Recharts in a lazy chunk                     | `ChartContainer` is the only entry                       |
| ADR-0127 | CSS transitions only                         | No motion library; reduced motion respected              |
| ADR-0128 | Component gallery is the conformance harness | `kwiva ui:gallery` is a required gate                    |
| ADR-0129 | `ui → ui-kit` direction only                 | No reverse dependency, no cycle                          |
| ADR-0130 | Token overrides via `data-slot`              | `kwiva ui:add` preserves override points                 |
| ADR-0131 | WCAG 2.2 AA is a build gate                  | axe and keyboard checks from A2 onward                   |

---

## 10. Risks

| #    | Risk                                   | Mitigation                                                        |
| ---- | -------------------------------------- | ----------------------------------------------------------------- |
| U-R1 | shadcn source drifts from upstream     | Pin source revision, record it in the gallery, `kwiva ui:diff`    |
| U-R2 | Radix seal leaks through shadcn source | All Radix imports go through `radix-adapter.ts`; `.d.ts` scan     |
| U-R3 | Phosphor bundle grows                  | Named imports in the adapter, generated name union, lazy registry |
| U-R4 | Component count stalls the release     | Generator-first from shadcn, gallery reveals gaps early           |
| U-R5 | Chart chunk busts the budget           | Lazy load, six simple types hand-rolled only if needed            |
| U-R6 | Design drift from Nexora               | Token snapshot, parity gallery                                    |
| U-R7 | Accessibility treated as a late audit  | axe in CI from A2, gallery states complete                        |
| U-R8 | Copy-in overrides break on upgrade     | `kwiva ui:diff` + documented slot contract                        |
| U-R9 | Accidental calendar reintroduction     | U-03 scan in CI                                                   |

---

## 11. Definition of done

- [ ] All tokens, themes, densities, accents and RTL exported and snapshot-tested.
- [ ] All shadcn-derived components generated into readable source and exported.
- [ ] All icons resolve through the Phosphor registry; no other icon package.
- [ ] All form fields, data components, view engines, shell components and charts present.
- [ ] No calendar engine, component, field or view.
- [ ] Gallery renders every component in every state, both themes, three densities, LTR/RTL.
- [ ] axe reports zero serious/critical findings; keyboard paths pass.
- [ ] Bundle and performance budgets from `docs/features/panel.md` §14.3 met.
- [ ] All ADRs written, docs updated, changeset and release notes prepared.
