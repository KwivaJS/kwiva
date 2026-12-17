# @kwivajs/mail

Mailables for Kwiva: typed templates, a transport seam, Markdown and HTML
rendering, attachments, and background delivery.

The default memory and console transports ship here. SMTP is built in;
Resend is the opt-in `@kwivajs/mail-resend` adapter.

## Install

```bash
bun add @kwivajs/mail
```

## What it owns

- `defineMail` — a mailable with a typed recipient, subject and renderer.
- The envelope: `from`, `to`, `cc`, `bcc`, `replyTo`, `tags`, `metadata` and
  `attachments` (`Attachment.fromPath` / `Attachment.fromData`).
- Content: `render` (text), `html`, `text`, or a `markdown` source rendered
  with the string components `mailButton`, `mailPanel` and `mailTable` — no
  JSX required.
- Delivery: `Mail.to(recipient).send(data)`, `.queue(data)` and
  `.later(ms, data)`.
- The transport seam: `Transport`, `registerMailTransport`, `setTransport`,
  `peekTransport`, `resetTransport`, `MemoryTransport`, `ConsoleTransport`,
  `SmtpTransport`.
- Rendering helpers: `renderMarkdown`, `renderString`, `markdownToHtml`,
  `escapeHtml`, `sanitizeHtml`.
- `MailConfig` / `validateMailConfig` for `src/config/mail.ts`.

## Usage

### Mailable

**Const names end with `Mail`:**

```ts
import { defineMail } from "@kwivajs/mail";

export const WelcomeMail = defineMail({
  to: (user: { email: string }) => user.email,
  subject: "Welcome to Kwiva",
  render: (data: { name: string }) => `Hello ${data.name}!`,
});

await WelcomeMail.to({ email: "ada@example.com" }).send({ name: "Ada" });
```

### HTML and Markdown

```ts
import { Attachment, mailButton, defineMail } from "@kwivajs/mail";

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

Empty recipients throw `ValidationError`; transport failures surface as typed
`KwivaError`s.

### Transports

```ts
import { MemoryTransport, setTransport } from "@kwivajs/mail";

setTransport(new MemoryTransport());
```

`SmtpTransport` is built in. Resend comes from `@kwivajs/mail-resend`:
importing the package registers the `"resend"` transport, and
`mail.transport: "resend"` selects it (the adapter reads the API key from
`mail.env.apiKey`, or `RESEND_API_KEY`, and the sender from `mail.from`).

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

## Main exports

`defineMail`, `Attachment`, `deliver`, `deliverLater`, `getTransport`,
`setTransport`, `registerMailTransport`, `unregisterMailTransport`,
`createTransportFromConfig`, `MemoryTransport`, `ConsoleTransport`,
`SmtpTransport`, `renderMarkdown`, `renderString`, `markdownToHtml`,
`escapeHtml`, `sanitizeHtml`, `mailButton`, `mailPanel`, `mailTable`,
`formatAddress`, `formatAddresses`, `validateMailConfig`, `MailConfig`.

## Documentation

- <https://kwiva.js.org>
- [Mailables and transports](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definemail)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivamail--mailables)
