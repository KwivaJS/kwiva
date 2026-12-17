// Command palette registry with shortcut conflict detection.

export interface PanelCommandEntry {
  readonly id: string;
  readonly label: string;
  readonly run?: () => void;
  readonly href?: string;
  readonly shortcut?: string;
  readonly group?: string;
}

export function createCommandRegistry(
  entries: readonly PanelCommandEntry[] = []
) {
  const seen = new Set<string>();
  const shortcuts = new Map<string, string>();
  for (const entry of entries) {
    if (seen.has(entry.id))
      throw new Error(`duplicate panel command ${entry.id}`);
    seen.add(entry.id);
    if (entry.shortcut !== undefined) {
      if (shortcuts.has(entry.shortcut))
        throw new Error(`shortcut conflict ${entry.shortcut}`);
      shortcuts.set(entry.shortcut, entry.id);
    }
  }
  return {
    list: () => [...entries],
    find: (id: string) => entries.find((entry) => entry.id === id),
  };
}
