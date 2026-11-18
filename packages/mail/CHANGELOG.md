# @kwiva/mail

## 0.2.0

### Minor Changes

- 511f51f: R2a: add `validateMailConfig` so `src/config/mail.ts` is validated at boot
  (transport enum + non-empty default sender) before `setMailConfig`.

### Patch Changes

- 511f51f: R1: split the mail, templates, and transports modules into domain folders;
  `escapeHtml` now re-exports the shared `@kwiva/core` helper. Public barrel
  unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwiva/core@0.2.0

## 0.1.0

### Minor Changes

- c1148ef: Laravel-modelled mailables: envelope (from/cc/bcc/replyTo with named addresses, tags, metadata, MailConfig.from default sender); html/text alternatives and markdown rendering with string mail components; Attachment.fromPath/fromData; queue/later background intent (in-process until M6).
- 868888c: Initial package implementation.

### Patch Changes

- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwiva/core@0.1.1

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwiva/core@0.1.0
