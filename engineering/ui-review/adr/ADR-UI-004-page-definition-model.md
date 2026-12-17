# ADR-UI-004 — Page definition model

Status: Accepted

## Context

`definePage` returns a frozen plain object (`kind: "page"`, `load`, `render`,
`head`, `middleware`, `validateSearch`, `beforeLoad`, boundaries, cache hints).
Discovery erases generics to `Page<Record<string, unknown>>`.

## Problem

Should a page be static configuration, a richer runtime object, or a class?
How do types flow from the file to the generated register?

## Constraints

Codegen must be able to import page modules and introspect them; browser
bundles import page modules; `defineX` + `make:` pairing is the surface rule.

## Considered options

1. Static frozen object (current).
2. Class instance with methods.
3. Executable function returning a page at request time.
4. Separate `.server.ts` data file next to a component file.

## Decision

Option 1, extended so that the generic parameters (`TProps`, `TSearch`) are
carried in a phantom type field and read by codegen to emit `load`/`search`
types into `RegisteredPages`. No `.server.ts` split, no class. Server-only work
stays in `load`, which executes only on the server.

## Rationale

Static objects are importable, introspectable, tree-shakeable and serializable;
a phantom type field costs nothing at runtime and closes the type-flow gap.

## Consequences

- Codegen can type navigation from the page definition.
- Pages remain plain modules; no runtime class identity.

## Rejected alternatives

Classes (introspection and bundling complexity), request-time construction
(nondeterministic codegen), `.server.ts` split (ADR-0014/0017 reject; it
duplicates the route).

## Migration implications

Additive phantom field; existing pages compile unchanged.
