# @kwivajs/mail-resend

Opt-in [Resend](https://resend.com) transport for [`@kwivajs/mail`](../mail).
The `resend` SDK is sealed inside this package.

`@kwivajs/mail` ships memory and console transports and built-in SMTP. Install
this adapter to deliver through Resend.

## Install

```bash
bun add @kwivajs/mail-resend
```

## Usage

### Install the transport

```ts
import { installResendTransport } from "@kwivajs/mail-resend";

const uninstall = installResendTransport({
  apiKey: process.env.RESEND_API_KEY!,
  from: "hello@example.com", // default From when a mailable omits one
});

// later
uninstall();
```

`installResendTransport` registers the `"resend"` transport and makes it the
active default; the returned function unregisters it.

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

### Select it in config

`src/config/mail.ts` names the transport and the env key — never the secret:

```ts
// src/config/mail.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  from: { address: "hello@example.com", name: "My App" },
  transport: "resend",
  env: { apiKey: "RESEND_API_KEY" },
});
```

Config names the transport; install the adapter in the app bootstrap entry
(or test setup) so the `"resend"` transport is registered:

```ts
// bootstrap/mail.ts
import { installResendTransport } from "@kwivajs/mail-resend";

export const disposeMail = installResendTransport({
  apiKey: process.env.RESEND_API_KEY!,
});
```

### Attachments

Resend requires in-memory attachments: use `Attachment.fromData(...)`, not
`Attachment.fromPath(...)`. A path attachment fails with a clear error.

## Main exports

`installResendTransport`, `ResendTransport`, and the
`ResendTransportOptions` type.

## Documentation

- <https://kwiva.js.org>
- [Mailables and transports](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definemail)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamail--mailables)
