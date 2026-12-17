// Ability ladder and REST permission mapping (Panel plan §8).

export const PANEL_ABILITIES = [
  "view",
  "create",
  "update",
  "delete",
  "restore",
  "forceDelete",
  "export",
  "import",
  "audit",
  "attach",
  "detach",
  "reorder",
] as const;

export type PanelAbility = (typeof PANEL_ABILITIES)[number];

const REST_ACTIONS: Record<string, readonly string[]> = {
  view: ["list", "get"],
  create: ["create"],
  update: ["update"],
  delete: ["remove"],
};

export function restActionsFor(ability: string): readonly string[] {
  return REST_ACTIONS[ability] ?? [];
}

export function permissionFor(
  permission: string | undefined,
  action: string
): string | undefined {
  return permission === undefined ? undefined : `${permission}.${action}`;
}

export function canWithSession(
  can: ((ability: string, resource?: unknown) => boolean) | undefined,
  ability: string,
  resource?: unknown
): boolean {
  if (can === undefined) return false;
  return can(ability, resource);
}
