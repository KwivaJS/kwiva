// Field kind registry with server-side visibility support.

export interface PanelFieldKind {
  readonly kind: string;
  readonly cell: unknown;
  readonly editor: unknown;
  readonly filter?: unknown;
}

export function createFieldRegistry(kinds: readonly PanelFieldKind[] = []) {
  const byKind = new Map(kinds.map((kind) => [kind.kind, kind]));
  return {
    get(kind: string): PanelFieldKind | undefined {
      return byKind.get(kind);
    },
    list(): readonly PanelFieldKind[] {
      return kinds;
    },
  };
}
