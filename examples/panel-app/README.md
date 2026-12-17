# panel-app

Smallest end-to-end proof of the Panel + UI-kit integration:

- `src/config/panel.ts` enables Panel at `/panel` with `PanelConfigInput`.
- `src/app/panel/` declares one curated panel (`OperationsPanel`) and one
  resource (`TicketResource`) over the `Ticket` model in `src/app/models/`.
- The Panel shell layout and login page are **framework-managed** generated
  files, not app source:
  - `src/ui/layouts/panel/index.tsx` renders `PanelLayout`
    (`@kwivajs/panel/layout`) with the generated nav/theme/header/layout.
  - `src/ui/pages/login.tsx` renders the configured
    `@kwivajs/ui-kit/auth` pattern set.
  - Both are gitignored and regenerated from config. Eject either with
    `kwiva publish panel-layout` or `kwiva publish auth-login`.
- Generated Panel pages are written to `src/.kwiva/pages/panel/` (also
  gitignored), never into `src/ui/pages/`.
- `#/*` maps to `src/*` through both `package.json#imports` and `tsconfig`
  `paths`.

## Run

```bash
bun install
bun run dev          # kwiva dev
bun run build        # kwiva build
bun run generate     # panel:install + panel:build + auth:install
bun run typecheck
bun test
```

The test regenerates the layout, Panel pages and login page before booting,
so it runs from a clean checkout.
