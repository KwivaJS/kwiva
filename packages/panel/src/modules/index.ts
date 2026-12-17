// Module scope projection for Panel descriptors (ADR-0108).

export function scopeKey(scope: string | undefined, name: string): string {
  return scope === undefined || scope === "" ? name : `${scope}.${name}`;
}

export function parseScopeKey(key: string): {
  readonly scope?: string;
  readonly name: string;
} {
  const dot = key.indexOf(".");
  if (dot === -1) return { name: key };
  return { scope: key.slice(0, dot), name: key.slice(dot + 1) };
}
