# @kwivajs/mail-resend

Opt-in [Resend](https://resend.com) transport for [`@kwivajs/mail`](../mail).
The `resend` SDK is sealed inside this package.

`@kwivajs/mail` ships memory and console transports and built-in SMTP. Add this
adapter to deliver through Resend.

## Install

```bash
bun add @kwivajs/mail-resend
```

## Usage

### Select it in config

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
The memory transport stays the hermetic default when Resend is not configured.

### Direct construction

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

### Options

```ts
interface ResendTransportOptions {
  /** Resend API key. Prefer an environment-provided value. */
  apiKey: string;
  /** Default From address when a mailable does not set one. */
  from?: string;
  /** Optional Resend API base URL (tests/proxies). */
  baseUrl?: string;
}
```

### Attachments

Resend requires in-memory attachments: use `Attachment.fromData(...)`, not
`Attachment.fromPath(...)`. A path attachment fails with a clear error.

## Main exports

`ResendTransport` and the `ResendTransportOptions` type.

## Documentation

- <https://kwiva.js.org>
- [Mailables and transports](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definemail)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamail--mailables)
