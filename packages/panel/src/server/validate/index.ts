// Panel config validation. Plain section; throws actionable TypeErrors.
// Defaults are cloned (never shared), sections are validated exhaustively,
// and cross-section rules run last.

import { isRecord } from "@kwivajs/core";

import { DEFAULT_PANEL_CONFIG, type PanelConfig } from "../../config";
import { fail } from "./checks";
import { SECTION_VALIDATORS } from "./sections";

function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clone(item)) as T;
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, clone(item)])
    ) as T;
  }
  return value;
}

function merge(base: unknown, override: unknown): unknown {
  const out = clone(base) as Record<string, unknown>;
  if (!isRecord(override)) return out;
  for (const [key, value] of Object.entries(override)) {
    out[key] =
      isRecord(value) && isRecord(out[key])
        ? merge(out[key], value)
        : clone(value);
  }
  return out;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) {
      deepFreeze(item);
    }
    Object.freeze(value);
  }
  return value;
}

export function validatePanelConfig(input: unknown): PanelConfig {
  const merged = merge(DEFAULT_PANEL_CONFIG, input) as Record<string, unknown>;
  for (const validate of SECTION_VALIDATORS) validate(merged);
  const forms = merged["forms"] as Record<string, unknown>;
  const uploads = merged["uploads"] as Record<string, unknown>;
  if ((uploads["maxMb"] as number) > (forms["maxUploadMb"] as number)) {
    fail("uploads.maxMb", "must be <= forms.maxUploadMb");
  }
  return deepFreeze(merged) as unknown as PanelConfig;
}
