// Schema introspection — shared outcome type.

/** Introspection outcome for one schema. */
export interface IntrospectedType {
  /** TypeScript type expression. */
  readonly ts: string;
  /** False when a transform makes the output differ. */
  readonly pure: boolean;
}
