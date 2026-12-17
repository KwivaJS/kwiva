# 01 — Positioning and messaging strategy

## Current messaging, evaluated

The previous root README opened with "A batteries-included TypeScript
application framework for Bun" and then listed mechanics: Bun all the way down,
one way to declare things, sealed engines, acyclic graph, typed end to end. It
was accurate but inward-facing: it described how Kwiva is built, not what a
developer gets. It also carried framework comparisons in the "why" framing and
stale project-shape information (a root `bootstrap/server.ts` that the scaffold
no longer generates).

Package READMEs were similarly reference-first: they opened with "what it owns"
and closed with full export inventories, with no reason to choose the package
and no support path.

## Primary positioning

> **Ship full-stack Bun apps with less plumbing.**

"Full-stack" is the differentiator: one framework covers the API, the pages,
the client, the database, the jobs and the integrations. "Less plumbing" is the
benefit: conventions and discovery replace wiring.

## Messaging hierarchy

1. **Primary statement** (above).
2. **Short description:** Kwiva is a batteries-included TypeScript application
   framework for Bun. One process serves your typed HTTP+RPC API,
   server-rendered pages, background jobs, durable workflows, mail, storage,
   MCP tools and more.
3. **Supporting value proposition:** one opinionated structure, one declaration
   style, one toolchain.
4. **Architectural differentiators:**
   - convention-based discovery from default folders;
   - `defineX` factories for every app-facing construct;
   - sealed engines behind `@kwivajs/*` wrappers;
   - an acyclic package graph enforced by tests;
   - end-to-end types from contracts to the client.
5. **Developer benefits:** write less wiring, keep types honest, grow from one
   feature to a modular product, get the whole stack in one scaffold.
6. **Technical proof points:** Bun-native execution, per-package ownership,
   typed config sections validated at boot, in-process test harness, durable
   workflows.

## Audience

Primary: TypeScript developers on Bun building full-stack products, APIs,
server-rendered apps and internal tools. Secondary: developers moving from
other frameworks who want familiar conventions without leaving strict
TypeScript, and small teams standardizing on one structure.

## Engine encapsulation, explained

Kwiva's seal (ADR-0009) means each infrastructure engine is imported by exactly
one `@kwivajs/*` package. Application code imports only `@kwivajs/*`, so it
depends on framework-owned APIs rather than a driver. That keeps upgrades and
engine replacements inside one wrapper, and an engine-import gate fails CI if
the seal is broken.

## Package modularity, explained

- `@kwivajs/cli` is the toolchain you install to scaffold and run projects.
- A scaffolded app installs the framework packages it needs as dependencies.
- Individual packages (`@kwivajs/i18n`, `@kwivajs/ui-kit`) can be used alone.
- Optional adapters (`@kwivajs/jobs-pg-boss`, `@kwivajs/mail-resend`) add an
  engine choice without changing app code.
- Installing every package is never required.

## Naming policy

No third-party framework, library or engine product names appear in rewritten
documentation. Engines are described by role ("the sealed HTTP engine", "the
sealed SQL layer"). Package names, public API identifiers, configuration keys
and env keys are preserved because they are the contract. Where a config value
or env key embeds a product name (`RESEND_API_KEY`, driver `"pg-boss"`), it
stays for accuracy; it is documented as a value, not as positioning.
