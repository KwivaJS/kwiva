---
"@kwiva/cli": minor
---

CLI CSS pipeline: detect a conventional stylesheet entry (`src/ui/styles.css`
or `src/styles.css`), compile Tailwind v4 via the app-local `@tailwindcss/cli`
when `@import "tailwindcss"` is present, include the compiled `.css` as a
Bun.build entrypoint, and record it in `asset-manifest.gen.json` `manifest.css`
so `assetTags()` injects `<link rel="stylesheet">` automatically (no static
controller, no `pageHead.link`). Plain CSS passes through untouched; apps
without a stylesheet are unaffected. Dev rebuilds also trigger on CSS changes.

CLI changes are additive and framework-only; no helpdesk example changes are
part of this package. The `helpdesk-app` example additionally consolidates
notification mail onto `src/app/mail`, vendors a no-Radix Tailwind/shadcn UI
kit, and fills every config section (including new `src/config/logger.ts`) —
it is a private example, not published.
