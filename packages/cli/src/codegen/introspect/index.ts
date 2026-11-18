// Schema introspection — Standard Schema → TypeScript type strings
// (M4, batch 4.1, codegen).
//
// The route tree needs STATIC input/output types, but controllers register
// imperatively (types erase at collection). Codegen walks the runtime
// schemas (valibot default, zod best-effort — duck-typed, no imports) and
// emits interfaces. Unrecognized shapes degrade to `unknown`.

export { introspect } from "./standard";
export type { IntrospectedType } from "./types";
