# M7 — Events + Mail

**Goal:** `@kwivajs/events` and `@kwivajs/mail` packages.

**Depends on:** M1 (core).
**Enables:** M8 (CLI, example app).

---

## Skills to load

| Skill                            | When                             |
| -------------------------------- | -------------------------------- |
| `clean-architecture`             | All batches — engine seals       |
| `typescript-advanced-types`      | Batch 7.1 — event type inference |
| `error-handling-patterns`        | Batch 7.3 — transport errors     |
| `verification-before-completion` | M7 gate — final verification     |

---

## Batch 7.1 — defineEvent `[parallel]`

**Skills:** `typescript-advanced-types`

**Description:** Implement `defineEvent` for domain events with broadcast
channels and typed payloads. Convention-based naming: const name IS the
identity — no string name argument. Const names must end with `Event` suffix.

### Checklist

- [ ] Create `packages/events/src/define-event.ts`
- [ ] `defineEvent(schema, options)`:
  ```ts
  const MessagePostedEvent = defineEvent(
    (f) => ({
      roomId: f.uuid(),
      messageId: f.uuid(),
    }),
    {
      broadcast: (e) => `chat.${e.roomId}`,
      listeners: ["send-webhook", "update-stats"],
      queued: true,
    }
  );
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Event` suffix
- [ ] `EventName.emit(data)` — publish event
- [ ] `EventName.on('listener', handler)` — subscribe
- [ ] Transactional outbox support (planned)
- [ ] Export `defineEvent`

### Documentation

- `docs/framework/07-feature-catalog.md#defineevent` — defineEvent signature
- `docs/framework/06-package-map.md` — @kwivajs/events surface

### Commit

```
feat(events): implement defineEvent with broadcast channels
```

---

## Batch 7.2 — defineMail `[parallel with 7.1]`

**Skills:** `clean-architecture`, `error-handling-patterns`

**Description:** Implement `defineMail` for mailables with transports and
template rendering. Convention-based naming: const name IS the identity — no
string name argument. Const names must end with `Mail` suffix.

### Checklist

- [ ] Create `packages/mail/src/define-mail.ts`
- [ ] `defineMail(options)`:
  ```ts
  const WelcomeMail = defineMail({
    to: (user) => user.email,
    subject: 'Welcome to Kwiva',
    render: (data) => <WelcomeTemplate {...data} />,
  })
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Mail` suffix
- [ ] Transport interface (SMTP, SendGrid, Resend, etc.)
- [ ] Template rendering (React components or string templates)
- [ ] `Mail.to(user).send(data)` — dispatch
- [ ] Export `defineMail`

### Documentation

- `docs/framework/07-feature-catalog.md#definemail` — defineMail signature
- `docs/framework/06-package-map.md` — @kwivajs/mail surface

### Commit

```
feat(mail): implement defineMail with transports
```

---

## Batch 7.3 — Package exports `[parallel with 7.1]`

**Skills:** `clean-architecture`

**Description:** Finalize exports for both packages and verify gates.

### Checklist

- [ ] Export from `packages/events/src/index.ts`: `defineEvent`
- [ ] Export from `packages/mail/src/index.ts`: `defineMail`
- [ ] Config schema integration for events (broadcast settings) and mail (transport config)
- [ ] Verify engine-seal tests pass
- [ ] Verify graph gate passes

### Documentation

- `docs/framework/06-package-map.md` — @kwivajs/events and @kwivajs/mail surfaces

### Commit

```
feat(events,mail): finalize package exports and config
```

---

## M7 gate

```bash
cd packages/events && bun run typecheck && bun test && cd ../..
cd packages/mail && bun run typecheck && bun test && cd ../..
bun test test/functionality/
```

Create changeset for each package: minor bump — "Initial package implementation."

### What DONE looks like

- `packages/events/src/define-event.ts` exports `defineEvent`
- `packages/mail/src/define-mail.ts` exports `defineMail`
- Config schemas integrated for both
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changesets created for each package
