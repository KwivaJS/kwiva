// Relation adapters and ability checks.

export interface RelationAdapter {
  readonly kind: string;
  readonly list: (input: unknown) => Promise<readonly unknown[]>;
  readonly attach?: (input: unknown) => Promise<void>;
  readonly detach?: (input: unknown) => Promise<void>;
}

export function createRelationRegistry(
  adapters: readonly RelationAdapter[] = []
) {
  const byKind = new Map(adapters.map((adapter) => [adapter.kind, adapter]));
  return {
    get(kind: string): RelationAdapter | undefined {
      return byKind.get(kind);
    },
    supports(kind: string, operation: "attach" | "detach"): boolean {
      const adapter = byKind.get(kind);
      return adapter?.[operation] !== undefined;
    },
  };
}
