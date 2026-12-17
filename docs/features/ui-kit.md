# Kwiva UI Kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@kwivajs/ui-kit` as the single visual layer for Kwiva: a shadcn-derived component library with copy-in extensibility, Phosphor icons, Tailwind v4 semantic tokens, accessible primitives, dense data views, charts and the reference-parity shell. It is the sole owner of every UI engine and the design language used by `@kwivajs/panel`, `@kwivajs/cms`, `@kwivajs/auth` screens and app pages.

**Architecture:** shadcn component source is compiled into the package rather than installed as a runtime dependency. `@base-ui/react` is the **only primitive engine**; `cmdk`, `motion`, Tailwind v4 (build time only), React, TanStack Table, TanStack Virtual, dnd-kit, Recharts and Phosphor are sealed in clearly-named adapter files or folders and never re-exported unwrapped. The visual language is a strict adaptation of the Nexora CRM reference (`apps/web/src` and `packages/ui/src`): inset collapsible sidebar, 56px header, neutral oklch tokens, `0.625rem` radius base, Geist Variable, 4px spacing grid, compact controls, restrained ring-only cards, sheet forms, dense tables, card dashboards, 150–250 ms motion. Components are plain React exports, not `defineX` constructs; app-facing constructs remain factories. **There is no calendar component, calendar view or date-picker engine** — date inputs use styled native controls. Panel does not copy the reference's CRM demo sections; it reproduces the reference's chrome, hierarchy, spacing, states and interaction patterns on Kwiva's own surfaces.

**Tech Stack:** Bun 1.4.0, strict TypeScript, `@base-ui/react` primitives, shadcn-generated component source (Base UI variants), `@phosphor-icons/react`, Tailwind v4 compiled through the app's local `@tailwindcss/cli` (never Vite), `class-variance-authority`, `clsx`, `tailwind-merge`, `@tanstack/react-table` v9, `@tanstack/react-virtual`, `dnd-kit`, `recharts`, `cmdk` (only beneath the shadcn `Command` component), `motion` (only where CSS cannot express the interaction, sealed in one adapter), React 19, `@fontsource-variable/geist`, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/panel.md` — the back office that consumes this package
- `docs/framework/12-ui.md` — pages, layouts, rendering
- `docs/framework/09-client.md` — TanStack Query hooks, `useForm`, the typed client
- `docs/framework/04-stack-decision.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0025-adr-numbering-registry.md`
- `docs/framework/adr/ADR-0138-dependency-injection-model.md`
- `docs/framework/adr/ADR-0139-public-api-standard.md`
- `docs/framework/adr/ADR-0141-better-auth-sole-engine.md`
- `docs/engineering-coding-standard.md` — rules 1–6, 10, 11

**Document map:** `docs/features/ui-kit.md` owns tokens, components, icons, motion, auth patterns and view engines. `docs/features/panel.md` owns composition, routes, security and descriptors. UI-kit never imports Panel or CMS.

**Visual reference:** `C:\Users\MartinsDevSpace\Desktop\projects\nexora-crm` — `packages/ui/src/styles/globals.css` (tokens and `@theme inline`), `packages/ui/src/components/` (Base UI shadcn-style primitives), `apps/web/src/components/` (shell, dashboard, leads table, pipeline board, command palette, notification center, settings, auth), and `apps/web/src/routes/_admin.tsx` (the authenticated shell). This is a **strict parity contract**: same layout, hierarchy, spacing, component anatomy, states and interaction patterns; different product content, Phosphor icons, and no calendar.

---

## Global constraints

- Runtime and package manager are Bun 1.4.0.
- App code imports only `@kwivajs/*`. Every third-party UI package (`@base-ui/react`, `cmdk`, `motion`, TanStack Table/Virtual, dnd-kit, Recharts, Phosphor, Tailwind) is imported only inside `@kwivajs/ui-kit`, and only inside the adapter file or folder named for it (coding standard rule 4).
- **Base UI is the only primitive engine.** No Radix package, no second headless primitive library, no shadcn runtime dependency.
- `@kwivajs/ui-kit` has **no `@kwivajs/*` dependency**. React and React DOM are peer dependencies. `@kwivajs/panel`, `@kwivajs/cms`, `@kwivajs/auth` and app code depend on ui-kit; `@kwivajs/ui` does not.
- UI components are plain React exports. No `defineX` factory or `make:` generator is required for them (coding standard rule 5). Only app-facing framework constructs use factories.
- Base UI, shadcn source, Phosphor and motion are never bare re-exported. Every public export has an explicit Kwiva-owned return type (coding standard rule 3).
- shadcn is a **code source**, not a runtime dependency. Components are generated into the package, kept readable, and can be copied into an app with `kwiva ui:add <component>` for local modification. Copied components keep importing `@kwivajs/ui-kit/*`; they never introduce a bare engine import into app code.
- The only icon set is Phosphor. No lucide, Heroicons or inline SVG icon library. App code references icon **names**, resolved through the registry.
- No calendar: no `react-day-picker`, no `Calendar` component, no `CalendarView`, no calendar field, no calendar page, no calendar nav item. Native `<input type="date|datetime-local|time">` elements styled by ui-kit cover date entry. Date ranges use presets plus two native inputs in the reference-shaped popover.
- The strict reference parity contract is binding: the reference's shell, headers, toolbars, tables, cards, sheets, dialogs, dashboards, settings, notifications, command palette and auth patterns are reproduced in anatomy and spacing. The reference's CRM demo sections (leads, deals, companies, team, reports, calendar) are **not** reproduced.
- Tokens are semantic, not raw utility colors: components use `success`, `warning`, `danger`, `info` and the reference accent tokens, never `emerald-*`, `amber-*`, `rose-*` in component source.
- Every component supports light/dark, comfortable/compact/dense, LTR/RTL, keyboard navigation, disabled/loading/error/empty states and WCAG 2.2 AA.
- No file over 400 lines, no non-test function over 80 lines; baselines only shrink.
- Every domain folder under `src/` has an `index.ts`; unit tests co-located, fixtures/snapshots under `src/tests/`.
- Runtime diagnostics throw typed errors; there is no logger dependency and no ad-hoc `console.log`.
- Reduced motion is respected. Motion is used only where CSS cannot express the interaction and is sealed in one adapter.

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

- Application routes, route wiring, page discovery or navigation content — `@kwivajs/ui` and apps do. UI-kit owns presentational shell and pattern components (`AppShell`, `Sidebar`, `Topbar`, `PageHeader`, auth layouts) that those routes render.
- Descriptors, manifests, factories, security or audit — `@kwivajs/panel` does.
- Data fetching or query state — `@kwivajs/client` hooks (TanStack Query) do. UI-kit components accept data and callbacks; they never call a route.
- Auth logic, session state or redirects — `@kwivajs/auth` does. UI-kit ships the auth page patterns it renders.
- The Nexora CRM demo product (leads, deals, companies, team, reports) — Panel is a Kwiva app, not a CRM clone.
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
    primitives/                   # shadcn-generated source over Base UI
      shadcn/                     # readable component source, one component per file
      base-ui/                    # sealed Base UI engine: one file per primitive family + index.ts
      command-adapter.ts          # the only file importing cmdk
    motion/                       # motion-adapter.ts is the only file importing motion
    patterns/                     # composed page patterns, not engines
      auth/                       #   login, register, forgot, reset, verify, two-factor, invite
      settings/                   #   settings shell, grouped sub-nav, content cards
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

| Engine                    | Adapter boundary                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `@base-ui/react`          | `src/primitives/base-ui/` — the folder is the seal; one file per primitive family plus `index.ts` |
| `cmdk`                    | `src/primitives/command-adapter.ts`                                                               |
| `motion`                  | `src/motion/motion-adapter.ts`                                                                    |
| `@phosphor-icons/react`   | `src/icons/phosphor-adapter.ts`                                                                   |
| `@tanstack/react-table`   | `src/table/table-adapter.ts`                                                                      |
| `@tanstack/react-virtual` | `src/table/virtual-adapter.ts`                                                                    |
| `dnd-kit`                 | `src/views/dnd-adapter.ts`                                                                        |
| `recharts`                | `src/charts/chart-adapter.ts`                                                                     |
| `tailwindcss`             | build time only: the app's local `@tailwindcss/cli` compiles `styles.css`; no `src` import        |
| `react`, `react-dom`      | peer deps; imported by components, sealed by the package boundary                                 |

Coding standard rule 4 is satisfied by the adapter folder: `@base-ui/react` is one engine package, and every import of it lives under `src/primitives/base-ui/`. Splitting by primitive family is required because the full Base UI surface cannot fit in one 400-line file. No other file in the package may import `@base-ui/react`.

### 1.1 Public subpaths

| Subpath                      | Purpose                                                               |
| ---------------------------- | --------------------------------------------------------------------- |
| `@kwivajs/ui-kit`            | Components, shell, patterns, hooks, `cn`, formatters                  |
| `@kwivajs/ui-kit/tokens`     | Token types, presets, CSS variable helpers                            |
| `@kwivajs/ui-kit/forms`      | Field components and form layout                                      |
| `@kwivajs/ui-kit/table`      | Headless table + DataTable                                            |
| `@kwivajs/ui-kit/charts`     | Chart engine and chart types                                          |
| `@kwivajs/ui-kit/views`      | Board, timeline, gallery, split                                       |
| `@kwivajs/ui-kit/icons`      | Icon registry and resolver                                            |
| `@kwivajs/ui-kit/auth`       | Auth page patterns wired by `@kwivajs/auth`                           |
| `@kwivajs/ui-kit/build`      | CSS entry, `@source` metadata, asset descriptor                       |
| `@kwivajs/ui-kit/styles.css` | CSS source entry imported by the app stylesheet; Tailwind compiles it |

`@kwivajs/panel` root must not pull Recharts, the table engine or the gallery. Panel's charts and table views import the narrow subpaths only. `@kwivajs/ui-kit` has no `@kwivajs/*` dependency; `@kwivajs/ui` does not depend on it.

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

| Nexora choice                      | Kwiva decision                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Base UI primitives                 | **Kept.** Base UI is the only primitive engine, sealed under `src/primitives/base-ui/`.              |
| shadcn component anatomy           | **Kept.** Generated as readable source, restyled to Kwiva tokens; no runtime shadcn dependency.      |
| lucide-react icons                 | `@phosphor-icons/react` through a Kwiva icon registry (the icon set is the one agreed substitution). |
| `cmdk` as a general primitive      | `cmdk` only beneath shadcn `Command`, sealed in one adapter                                          |
| `cn` npm package                   | One local `cn` helper (clsx + tailwind-merge)                                                        |
| `@tanstack/react-form`             | `@kwivajs/client`'s `useForm`; ui-kit supplies fields and layout                                     |
| Vite/TanStack Start specifics      | Kwiva build and page system; Tailwind compiled by `@tailwindcss/cli`                                 |
| `motion/react` for every animation | CSS transitions first; `motion` only where CSS cannot express it, sealed in one adapter              |
| `date-fns` formatting              | `Intl.DateTimeFormat` / `Intl.NumberFormat`                                                          |
| Hardcoded demo data                | Typed descriptors and real adapters                                                                  |
| CRM demo sections                  | Not reproduced. Panel is a Kwiva app with its own resources and ops.                                 |
| Raw `emerald/amber/rose` utilities | Semantic `success/warning/danger/info` and reference accent tokens                                   |
| Calendar page and views            | Removed entirely                                                                                     |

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

### 2.4 Strict reference parity contract

The Nexora implementation is the acceptance target for anatomy, hierarchy, spacing, states and interaction. Parity is reviewed screen by screen in the gallery.

| Surface             | Required anatomy                                                                                                                                                                                                                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authenticated shell | `SidebarProvider` with inset sidebar, `collapsible="icon"`, sidebar 16rem / icon 3rem / mobile sheet 18rem, cookie `sidebar_state` (7 days), keyboard shortcut `b`; header `h-14` with sidebar trigger, 1px divider, truncated page title, right-aligned search, notifications and Create; `<main>` is the only scroll region with `p-4` and `gap-4`.     |
| Sidebar             | Workspace/tenant switcher in the header, grouped nav with collapsible parents and a chevron that rotates 90°, icon collapse with tooltips, user menu in the footer. Parent active on section prefix; child active on exact path.                                                                                                                          |
| Header search       | `w-64` trigger on desktop, `h-8` muted input look, left search icon, right `⌘K` kbd; icon-only trigger on mobile; command dialog at the top third with grouped results and right-aligned type labels.                                                                                                                                                     |
| Notifications       | Dropdown `w-88`, 420px scroll area, unread dot, tinted icon bubble per kind, hover-only mark-read/remove, "View all" footer.                                                                                                                                                                                                                              |
| List page           | `h1 text-2xl font-semibold tracking-tight` plus `text-sm text-muted-foreground`; actions right: destructive bulk delete when selected, outline Export, primary Add. Toolbar: `h-8` search with a left icon and status Tabs.                                                                                                                               |
| Table               | `rounded-xl border` container, 40px header, `px-2` cells, row border and `hover:bg-muted/50`, selection column, sortable header buttons with an up/down icon, status badges, avatar + name/email, right-aligned `tabular-nums`, row-action dropdown, in-card pagination footer (page count, selected count, rows-per-page select, numbered page buttons). |
| Board               | Horizontal scroll, fixed ~340px columns on `bg-muted/40`, stage dot + title + count badge + total, card stack with empty dashed state, drag/drop plus keyboard move.                                                                                                                                                                                      |
| Dashboard           | `h2 text-xl` + description, date range and Export; 12-column KPI row with gradient icon tile, large value and trend badge; chart grid spans 6/4 with lazy `Suspense` cards and skeleton loaders.                                                                                                                                                          |
| Detail              | Header card with square avatar `size-14 rounded-xl`, title + status badge + meta row, actions; then `lg:grid-cols-3` 2/1 split; information cards use icon-labeled rows with `divide-y`.                                                                                                                                                                  |
| Forms               | Right sheet with sticky footer and scrollable body; `sm:max-w-sm` simple, `sm:max-w-xl` complex; header `px-6 pt-6`; footer right-aligned Cancel + primary. Full-page creation is centered `max-w-5xl` with a 2/1 grid and sticky right rail.                                                                                                             |
| Settings            | `max-w-7xl`, header, 16rem sticky sidebar with 11px uppercase group labels, active item `bg-primary/10 text-primary`, content cards.                                                                                                                                                                                                                      |
| Auth pages          | Split layout: marketing column on large screens, `380px` card, social buttons, OR divider, `gap-5` form, legal footer. Owned by `@kwivajs/ui-kit/auth`, wired by `@kwivajs/auth`.                                                                                                                                                                         |
| Density             | Comfortable is the reference default; compact and dense scale controls, rows, padding and font while preserving anatomy.                                                                                                                                                                                                                                  |

The reference's CRM routes and demo entities are not part of the contract. The calendar route, calendar nav item and date-picker popover are excluded; the date-range trigger keeps its reference shape but opens presets plus native date inputs.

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

  /* Reference chart ramp: neutral by default; status accents are separate. */
  --kwiva-chart-1: oklch(0.87 0 0);
  --kwiva-chart-2: oklch(0.556 0 0);
  --kwiva-chart-3: oklch(0.439 0 0);
  --kwiva-chart-4: oklch(0.371 0 0);
  --kwiva-chart-5: oklch(0.269 0 0);

  /* Reference accent tints for KPI tiles, notification kinds and stage dots. */
  --kwiva-accent-blue: oklch(0.62 0.18 255);
  --kwiva-accent-violet: oklch(0.6 0.2 300);
  --kwiva-accent-emerald: oklch(0.65 0.15 155);
  --kwiva-accent-amber: oklch(0.75 0.15 75);
  --kwiva-accent-rose: oklch(0.65 0.2 15);
  --kwiva-accent-cyan: oklch(0.7 0.13 210);

  --kwiva-sidebar: oklch(0.985 0 0);
  --kwiva-sidebar-fg: oklch(0.145 0 0);
  --kwiva-sidebar-accent: oklch(0.97 0 0);
  --kwiva-sidebar-accent-fg: oklch(0.205 0 0);
  --kwiva-sidebar-border: oklch(0.922 0 0);
  --kwiva-sidebar-ring: oklch(0.708 0 0);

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

/* Tailwind v4 consumes the semantic tokens through @theme inline. */
@theme inline {
  --font-sans: var(--kwiva-font-sans);
  --font-heading: var(--kwiva-font-sans);
  --color-background: var(--kwiva-bg);
  --color-foreground: var(--kwiva-fg);
  --color-card: var(--kwiva-card);
  --color-muted: var(--kwiva-muted);
  --color-muted-foreground: var(--kwiva-muted-fg);
  --color-border: var(--kwiva-border);
  --color-ring: var(--kwiva-ring);
  --color-primary: var(--kwiva-primary);
  --color-primary-foreground: var(--kwiva-primary-fg);
  --color-success: var(--kwiva-success);
  --color-warning: var(--kwiva-warning);
  --color-danger: var(--kwiva-danger);
  --color-info: var(--kwiva-info);
  --radius-sm: calc(var(--kwiva-radius) * 0.6);
  --radius-md: calc(var(--kwiva-radius) * 0.8);
  --radius-lg: var(--kwiva-radius);
  --radius-xl: calc(var(--kwiva-radius) * 1.4);
  --radius-2xl: calc(var(--kwiva-radius) * 1.8);
  --radius-3xl: calc(var(--kwiva-radius) * 2.2);
  --radius-4xl: calc(var(--kwiva-radius) * 2.6);
}
```

The radius multipliers and `@theme inline` shape are copied from the reference so utility names and proportions match. Dark mode overrides the same variables under `.dark`, exactly like the reference.

| Group      | Tokens                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Surface    | `bg`, `fg`, `card`, `popover`, `muted`, `accent`, `border`, `input`, `ring`                                                                     |
| Status     | `success`, `warning`, `danger`, `info` plus foreground variants                                                                                 |
| Sidebar    | `sidebar`, `sidebar-fg`, `sidebar-accent`, `sidebar-border`, `sidebar-ring`                                                                     |
| Charts     | `chart-1..5` (reference neutral ramp), `chart-grid`, `chart-axis`, `chart-tooltip`; extra series derive by alpha                                |
| Accents    | `accent-blue`, `accent-violet`, `accent-emerald`, `accent-amber`, `accent-rose`, `accent-cyan` for KPI tiles, notification kinds and stage dots |
| Radius     | `sm/md/lg/xl/2xl/3xl/4xl` = `--kwiva-radius × 0.6/0.8/1/1.4/1.8/2.2/2.6`                                                                        |
| Typography | `font-sans`, `font-mono`, sizes, weights, tracking                                                                                              |
| Spacing    | 4px scale, card spacing, page gap, section gap                                                                                                  |
| Motion     | durations, easing, reduced-motion fallback                                                                                                      |
| Elevation  | `xs/sm/md/lg`                                                                                                                                   |
| Z-index    | base, dropdown, sticky, overlay, modal, toast, tooltip                                                                                          |
| Density    | control height, row height, card padding, font size                                                                                             |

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
| Sidebar     | Inset, 16rem expanded / 3rem icon / 18rem mobile, cookie-persisted, shortcut `b`, grouped collapsible nav                                |
| Auth card   | `380px` card on a split marketing layout, social buttons, OR divider, `gap-5` form, legal footer                                         |
| Date input  | Styled native `date`/`datetime-local`/`time` input; no calendar popover; ranges use presets plus two native inputs                       |

Motion: 150ms hover/press, 200ms popovers/sheets, 250ms page transitions. Base UI enter/exit uses CSS `data-starting-style`/`data-ending-style` transitions; `motion` is reserved for layout, shared-element and gesture work that CSS cannot express. Reduced motion disables transforms and staggered entrances. Focus ring is never removed. Minimum target 24×24 CSS px, 32px preferred. Contrast 4.5:1 text, 3:1 UI.

---

## 4. Component inventory

### 4.1 shadcn-derived primitives

Accordion, Alert, AlertDialog, AspectRatio, Avatar, AvatarGroup, Badge, Breadcrumb, Button, ButtonGroup, Card, Checkbox, Collapsible, Command, Dialog, Drawer, DropdownMenu, HoverCard, Input, InputGroup, Label, Menubar, Popover, Progress, RadioGroup, Resizable, ScrollArea, Select, Separator, Sheet, Skeleton, Slider, Switch, Table, Tabs, Textarea, Toggle, ToggleGroup, Tooltip.

Each component is generated from shadcn's Base UI source, rewritten to import `@base-ui/react` only through `src/primitives/base-ui/`, restyled to Kwiva tokens, and stored as readable source under `src/primitives/shadcn/`.

Extensibility contract for `kwiva ui:add <component>`:

- copies the component source into `src/ui/components/` in the app
- rewrites every engine import to `@kwivajs/ui-kit/*`; a copied component never introduces `@base-ui/react`, `cmdk`, `motion`, `recharts`, `@phosphor-icons/react` or any other bare engine into app code
- preserves `data-slot` attributes so token overrides keep working
- records the copied component in a manifest so `kwiva ui:diff` can show drift

### 4.2 Phosphor icon registry

```ts
import { Icon } from "@kwivajs/ui-kit/icons";

<Icon name="article" weight="duotone" size={16} />
```

- `icon-names.gen.ts` is generated from a pinned Phosphor export list and gives a closed, typed union of names. It is committed and only changes with an intentional dependency bump.
- `phosphor-adapter.ts` is the only file importing `@phosphor-icons/react`; it imports a curated set through per-icon subpaths (never the whole barrel) and maps names to components.
- `icon-map.ts` records the lucide → Phosphor mapping used by the reference components, so every reference icon has a named equivalent (for example `Target` → `Target`, `LayoutDashboard` → `SquaresFour`, `Handshake` → `Handshake`, `ChartNoAxesCombined` → `ChartLineUp`).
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

**A1 — Design lock and tokens.** Nexora parity audit (shell, list, detail, forms, settings, notifications, command, auth), token contract with the exact radius multipliers and `@theme inline`, theme provider with no FOUC, dark mode, density, accent presets, high contrast, RTL scaffolding, CSS source entry and `@source` metadata, gallery shell. Exit: token snapshot, no FOUC, theme/density switch, RTL smoke, gallery boots.

**A2 — shadcn source, Base UI seal, Phosphor registry.** Generate components into `src/primitives/shadcn/`, seal `@base-ui/react` under `src/primitives/base-ui/`, seal `cmdk` and `motion`, build the icon registry and lucide → Phosphor map, implement the field system, validation display, unsaved guard, autosave indicator and the reference button/card/table/sheet/dialog anatomy. Exit: component tests, axe, keyboard, `kwiva ui:add` roundtrip, no bare engine import in copied source, visual snapshots.

**A3 — Data display.** TanStack Table wrapper, virtualization, column manager, filter builder, pagination, selection, grouping, aggregates, board, timeline, gallery, split. Exit: 10k-row performance, keyboard grid, a11y. Confirm no calendar engine was introduced.

**A4 — Shell and feedback.** App shell, inset sidebar with cookie and shortcut, 56px header, page header, breadcrumbs, settings layout, command palette, notification center, switchers, toasts, banners, confirm dialogs, sheets, drawers, resizable panels, skip links, auth page patterns for `@kwivajs/auth`. Exit: shell keyboard flow, focus management, responsive layout, auth pattern set rendered.

**A5 — Charts and stats.** Recharts wrapper, 15 chart types, stat cards, sparklines, gauges, funnels, heatmaps, accessible fallback, export. Exit: lazy chart chunk, visual snapshots, a11y.

---

## 8. Verification

| ID   | Claim                                                              | Evidence                        |
| ---- | ------------------------------------------------------------------ | ------------------------------- |
| U-01 | Only adapter files import their engines                            | `engine-imports.test.ts`        |
| U-02 | Every public export has a Kwiva-owned type                         | `.d.ts` scan                    |
| U-03 | No calendar engine, component or view exists                       | dependency + source scan        |
| U-04 | No lucide or other icon package exists                             | dependency scan                 |
| U-05 | shadcn is not a runtime dependency                                 | package.json assertion          |
| U-06 | Token snapshot matches the approved contract                       | snapshot test                   |
| U-07 | Light/dark, three densities, LTR/RTL all render                    | visual snapshots                |
| U-08 | Every component has empty/loading/error/disabled states            | gallery smoke test              |
| U-09 | axe-clean across the gallery                                       | axe report                      |
| U-10 | Keyboard reachability and focus return                             | tab-order test                  |
| U-11 | Charts have table fallback and summary                             | DOM assertion                   |
| U-12 | Table handles 10k rows without dropping frames                     | trace                           |
| U-13 | `kwiva ui:add` produces a compiling local override                 | generator test                  |
| U-14 | CSS build emits no FOUC and ships `styles.css`                     | build assertion                 |
| U-15 | Panel root chunk contains no Recharts/table/gallery code           | bundle scan                     |
| U-16 | Every reference surface passes the parity gallery                  | screen-by-screen gallery review |
| U-17 | `motion` is imported only by its adapter and honors reduced motion | source scan + DOM assertion     |
| U-18 | Auth patterns render and `@kwivajs/auth` owns their wiring         | integration test                |
| U-19 | ui-kit has no `@kwivajs/*` dependency                              | `package.json` assertion        |
| U-20 | No CRM demo section is reproduced                                  | route + source scan             |

Gates: `engine-imports.test.ts` (extended to `.tsx`), `graph.test.ts`, `barrel-surface.test.ts`, `size-budget.test.ts` (extended to `.tsx`), `folder-convention.test.ts`, `browser-imports.test.ts` (ui-kit added), plus a new `ui-kit-gallery.test.ts`.

Verification after doc-only changes:

```bash
git diff --check -- docs/features docs/framework
```

---

## 9. ADR register

Slots are allocated by `ADR-0025`. UI-kit owns **ADR-0120–ADR-0131** after the registry amendment adds its block.

| ADR      | Title                                        | Decision                                                                                                  |
| -------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ADR-0120 | ui-kit owns the design system                | All visual engines and tokens in one package                                                              |
| ADR-0121 | shadcn source over runtime dependency        | Copy-in extensibility; Base UI is the only primitive engine, sealed under `src/primitives/base-ui/`       |
| ADR-0122 | Phosphor as the single icon set              | Typed name registry, per-icon imports, no other icon package                                              |
| ADR-0123 | Nexora-derived token contract                | Strict reference parity: neutral oklch, exact radius multipliers, Geist, density presets, `@theme inline` |
| ADR-0124 | No calendar surface                          | Native styled date inputs; range control uses presets + native inputs                                     |
| ADR-0125 | Five view engines                            | Table, board, timeline, gallery, split                                                                    |
| ADR-0126 | Recharts in a lazy chunk                     | `ChartContainer` is the only entry                                                                        |
| ADR-0127 | CSS first; motion only where necessary       | `motion` sealed in one adapter; reduced motion respected                                                  |
| ADR-0128 | Component gallery is the conformance harness | `kwiva ui:gallery` is a required gate; includes reference parity                                          |
| ADR-0129 | No `ui → ui-kit` edge                        | Panel and apps depend on ui-kit; the renderer stays presentation-free                                     |
| ADR-0130 | Token overrides via `data-slot`              | `kwiva ui:add` preserves override points                                                                  |
| ADR-0131 | WCAG 2.2 AA is a build gate                  | axe and keyboard checks from A2 onward                                                                    |

---

## 10. Risks

| #     | Risk                                     | Mitigation                                                                      |
| ----- | ---------------------------------------- | ------------------------------------------------------------------------------- |
| U-R1  | shadcn source drifts from upstream       | Pin source revision, record it in the gallery, `kwiva ui:diff`                  |
| U-R2  | Base UI seal leaks through shadcn source | All Base UI imports go under `src/primitives/base-ui/`; `.d.ts` and `.tsx` scan |
| U-R3  | Phosphor bundle grows                    | Curated per-icon subpath imports, generated name union, lazy registry           |
| U-R10 | Base UI registry maturity lags Radix     | Pin the Base UI version, keep the adapter thin, gallery covers every component  |
| U-R11 | `motion` spreads through components      | One adapter, CSS-first review rule, bundle budget, reduced-motion test          |
| U-R12 | Reference parity decays after A1         | Screen-by-screen parity gallery in CI, deviations register only                 |
| U-R4  | Component count stalls the release       | Generator-first from shadcn, gallery reveals gaps early                         |
| U-R5  | Chart chunk busts the budget             | Lazy load, six simple types hand-rolled only if needed                          |
| U-R6  | Design drift from Nexora                 | Token snapshot, parity gallery                                                  |
| U-R7  | Accessibility treated as a late audit    | axe in CI from A2, gallery states complete                                      |
| U-R8  | Copy-in overrides break on upgrade       | `kwiva ui:diff` + documented slot contract                                      |
| U-R9  | Accidental calendar reintroduction       | U-03 scan in CI                                                                 |

---

## 11. Definition of done

- [ ] All tokens, themes, densities, accents and RTL exported and snapshot-tested with the reference radius multipliers.
- [ ] All shadcn-derived components generated into readable source over Base UI and exported.
- [ ] All icons resolve through the Phosphor registry; no other icon package; the lucide → Phosphor map covers every reference icon.
- [ ] All form fields, data components, view engines, shell components, auth patterns and charts present.
- [ ] No calendar engine, component, field, view or nav item.
- [ ] No CRM demo section, entity or route is reproduced.
- [ ] `motion` is confined to its adapter and honors reduced motion.
- [ ] ui-kit has no `@kwivajs/*` dependency and `@kwivajs/ui` has no ui-kit dependency.
- [ ] Gallery renders every component in every state, both themes, three densities, LTR/RTL, plus the reference parity screens.
- [ ] axe reports zero serious/critical findings; keyboard paths pass.
- [ ] Bundle and performance budgets from `docs/features/panel.md` §14.3 met.
- [ ] All ADRs written, docs updated, changeset and release notes prepared.
