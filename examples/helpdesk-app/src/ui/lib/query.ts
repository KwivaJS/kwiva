// Narrow a raw query value to the single string the pinned Elysia beta gives
// us. Repeated keys currently collapse to the last value before Kwiva sees
// them; an array is handled defensively for adapters that surface every value.

import type { QueryValue } from "@kwivajs/core";

export function queryString(value: QueryValue | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
