# @kwivajs/mail-resend

Opt-in hosted mail transport for [`@kwivajs/mail`](../mail). The provider's SDK
is sealed inside this package.

`@kwivajs/mail` ships memory and console transports and built-in SMTP. Add this
adapter to deliver through a hosted mail API.

> **Maturity:** pre-1.0 adapter (`0.1.0`). It is optional; the framework's
> default transports work without it.

## Install

```bash
bun add @kwivajs/mail-resend
```

## Quick start

Importing the package registers the `"resend"` transport; `src/config/mail.ts`
selects it by name and names the env key — never the secret:

```ts
// src/config/mail.ts
import { defineConfig, env } from "@kwivajs/core";
import "@kwivajs/mail-resend"; // registers the "resend" transport

export default defineConfig({
  transport: env("MAIL_TRANSPORT", "resend"),
  from: env("MAIL_FROM", "hello@example.com"),
  env: { apiKey: "RESEND_API_KEY" },
});
```

The adapter reads its API key from the env var named by `mail.env.apiKey`
(falling back to `RESEND_API_KEY`) and its default sender from `mail.from`.
Boot resolves the configured transport, so no bootstrap installer is needed.
The memory transport stays the hermetic default when the hosted transport is
not configured.

## Direct construction

`ResendTransport` is public for cases config cannot express (a proxy base URL
in tests, a per-message transport):

```ts
import { ResendTransport } from "@kwivajs/mail-resend";

const transport = new ResendTransport({
  apiKey: process.env.RESEND_API_KEY!,
  from: "hello@example.com",
  baseUrl: "http://localhost:4010", // tests/proxies only
});
```

Options: `apiKey` (required), `from` (default sender when a mailable omits
one) and `baseUrl` (API base URL for tests or proxies).

## Attachments

The hosted API requires in-memory attachments: use `Attachment.fromData(...)`,
not `Attachment.fromPath(...)`. A path attachment fails with a clear error.

## How it fits

`@kwivajs/mail-resend` depends on `@kwivajs/mail`. It registers itself with the
transport registry on import, so selection stays in config and application
code never imports the provider SDK.

## Documentation

- <https://kwiva.js.org>
- [Mailables and transports](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definemail)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamail--mailables)
