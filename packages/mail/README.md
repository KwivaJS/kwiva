# @kwivajs/mail

Mailables for Kwiva: typed templates, a transport seam, Markdown and HTML
rendering, attachments, and background delivery.

Memory and console transports ship here, and SMTP is built in. A hosted API
transport is available as the opt-in `@kwivajs/mail-resend` adapter.

## Install

```bash
bun add @kwivajs/mail
```

## Quick start

Const names end with `Mail`:

```ts
import { defineMail } from "@kwivajs/mail";

export const WelcomeMail = defineMail({
  to: (user: { email: string }) => user.email,
  subject: "Welcome to Kwiva",
  render: (data: { name: string }) => `Hello ${data.name}!`,
});

await WelcomeMail.to({ email: "ada@example.com" }).send({ name: "Ada" });
```

## HTML, Markdown and attachments

```ts
import { Attachment, defineMail } from "@kwivajs/mail";

export const ReportMail = defineMail({
  to: (user: { email: string }) => user.email,
  from: { address: "reports@example.com", name: "Reports" },
  subject: (data: { title: string }) => `Report: ${data.title}`,
  render: (data: { title: string }) => `See ${data.title}`,
  markdown: "See **{{ title }}**!",
  attachments: [Attachment.fromPath("/tmp/report.pdf")],
});

await ReportMail.to(user).send({ title: "Q3" });
await ReportMail.to(user).queue({ title: "Q3" });
await ReportMail.to(user).later(60_000, { title: "Q3" });
```

Markdown mailables render with the string components `mailButton`, `mailPanel`
and `mailTable` — no JSX required. Empty recipients throw `ValidationError`;
transport failures surface as typed `KwivaError`s.

## Transports

```ts
import { MemoryTransport, setTransport } from "@kwivajs/mail";

setTransport(new MemoryTransport());
```

`SmtpTransport` is built in. The hosted API adapter registers the `"resend"`
transport on import, and `mail.transport: "resend"` selects it (the adapter
reads the API key from `mail.env.apiKey`, or its conventional env key, and the
sender from `mail.from`).

## What you get

- `defineMail` — a mailable with a typed recipient, subject and renderer.
- The envelope: `from`, `to`, `cc`, `bcc`, `replyTo`, `tags`, `metadata` and
  `attachments` (`Attachment.fromPath` / `Attachment.fromData`).
- Content: `render` (text), `html`, `text`, or a `markdown` source.
- Delivery: `Mail.to(recipient).send(data)`, `.queue(data)` and
  `.later(ms, data)`.
- The transport seam: `Transport`, `registerMailTransport`, `setTransport`,
  `peekTransport`, `resetTransport`, `MemoryTransport`, `ConsoleTransport`,
  `SmtpTransport`.
- Rendering helpers: `renderMarkdown`, `renderString`, `markdownToHtml`,
  `escapeHtml`, `sanitizeHtml`.

## Configuration

```ts
// src/config/mail.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  from: { address: "hello@example.com", name: "My App" },
  transport: env("MAIL_TRANSPORT", "smtp"),
  env: { apiKey: "RESEND_API_KEY" }, // names the env key, never the secret
});
```

Config names the transport and env keys; credentials stay in the environment.

## How it fits

`@kwivajs/mail` depends on `@kwivajs/core`. `@kwivajs/notifications` delivers
its mail channel through it, `@kwivajs/jobs` drains queued deliveries,
`@kwivajs/cli` provisions mailables, and `@kwivajs/testing` provides doubles.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Mailables and transports](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definemail)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamail--mailables)
