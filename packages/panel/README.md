# @kwivajs/panel

The back-office layer for Kwiva: one manifest, one route tree and a set of
`definePanel*` factories for resources, views, fields, filters, actions,
charts, metrics, widgets, pages, tools, exports, imports, lenses,
notifications, relation managers, stats and commands.

The panel is generated from declarations, so a CRUD screen, a dashboard or an
operations console is configuration plus a small descriptor file rather than
hand-written UI.

> **Maturity:** pre-1.0 (`0.0.1`). The API may change between releases.

## Install

```bash
bun add @kwivajs/panel
```

## Quick start

Panel configuration lives in `src/config/panel.ts`; descriptors live under
`src/app/panel/` and are discovered by the app:

```ts
// src/config/panel.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  path: "/panel",
});
```

```ts
// src/app/panel/resources/invoices.ts
import { definePanelResource } from "@kwivajs/panel";

export const InvoiceResource = definePanelResource({
  model: "Invoice",
});
```

Install the panel into the app with the CLI:

```bash
kwiva panel:install
```

## What you get

- **Resources and views**: model-backed CRUD with table, board, timeline and
  other view kinds.
- **Fields and filters**: a field registry (cell, editor and filter support)
  and composable filters.
- **Actions, commands and tools**: operational entry points with typed
  results.
- **Dashboards**: charts, metrics, stats and widgets.
- **Pages and navigation**: generated and curated pages with breadcrumbs.
- **Operations screens**: audit, events, health and settings snapshots.
- **Import, export and lenses**: data movement and saved views.
- **Notifications and relation managers**: in-panel delivery and related-data
  editing.
- **Server-side context**: `createPanelController`, stores, search and REST
  access helpers, plus `validatePanelConfig`.

All visual primitives come from `@kwivajs/ui-kit`; the panel owns composition
and data.

## How it fits

`@kwivajs/panel` depends on `@kwivajs/core`, `@kwivajs/http`, `@kwivajs/data`,
`@kwivajs/ui`, `@kwivajs/ui-kit`, `@kwivajs/client`, `@kwivajs/jobs` and
`@kwivajs/audit`. It renders through the app's page pipeline and writes its
audit trail to the shared audit sink.

## Documentation

- <https://kwiva.js.org>
- [Panel ADRs](https://github.com/KwivaJS/kwiva/tree/main/docs/framework/adr)
- [Feature catalog](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md)
