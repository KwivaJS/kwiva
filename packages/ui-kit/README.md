# @kwivajs/ui-kit

The visual layer for Kwiva: design tokens, component source, form fields, icons,
data-table primitives, view engines, charts, shell patterns and auth patterns.

Components are source you own, not an opaque dependency: the package ships the
component files so an app can read, compose and restyle them.

> **Maturity:** pre-1.0 (`0.0.1`). The API may change between releases.

## Install

```bash
bun add @kwivajs/ui-kit
```

Import the stylesheet once in your app entry:

```ts
import "@kwivajs/ui-kit/styles.css";
```

## Quick start

```tsx
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@kwivajs/ui-kit";

export function EmptyState() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No invoices yet</CardTitle>
      </CardHeader>
      <CardContent>
        <Button>Create the first invoice</Button>
      </CardContent>
    </Card>
  );
}
```

## What you get

- **Tokens and theming**: semantic color tokens, accent presets, density
  presets, radius multipliers, light/dark modes and a theme provider.
- **Core components**: buttons, inputs, dialogs, drawers, sheets, menus,
  tooltips, tabs, accordions, tables, badges, avatars, alerts, skeletons,
  toasts and more.
- **Forms**: 40+ field components (text, email, password, number, select,
  combobox, date/time, timezone, tags, repeater, builder, markdown, code,
  color, rating, slider, dropzone, file and image fields), plus field groups,
  sections, grids, actions, wizard and an unsaved-changes guard.
- **Data views**: a data table with column management, filter builder,
  density controls and a toolbar, plus board, gallery, split and timeline
  views.
- **Charts**: area, bar, horizontal bar, stacked bar, line, pie, donut, radar,
  radial, scatter, treemap, funnel, gauge, heatmap and bullet views with a
  shared chart container, legend, tooltip and data table.
- **Icons**: a typed icon set with a registry for app icons.
- **Patterns**: auth screens (login, register, forgot/reset password, verify
  email, two-factor, accept invite), app shell, sidebar, topbar, navigation,
  workspace switcher, user menu, permission matrix and error/empty states.
- **Formatting helpers**: currency, date and number formatting.

## How it fits

`@kwivajs/ui-kit` has no `@kwivajs/*` dependencies, so it can be used on its
own. `@kwivajs/ui` pages render it, and `@kwivajs/panel` composes it into the
back office.

## Documentation

- <https://kwiva.js.org>
- [UI guide](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/12-ui.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md)
