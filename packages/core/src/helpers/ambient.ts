// Ambient `env()`, `config()`, `auth()` and `now()`/`today()` helpers.
//
// `config()` reads the app config installed by `provideConfig()` — an ALS scope
// that mirrors the other request scopes (auth/tenant/batch/transaction). The
// alternative (a module-level mutable variable) would leak between concurrent
// requests and tests. `auth()` reads the existing auth ALS directly.

import { createAsyncLocalStorage } from "../context/async-storage";

import { coerce } from "../config/env";
import type { ConfigDefinition } from "../config/define-config";
import { currentAuth } from "../context/auth-als";
import { currentRequest } from "../context/request-als";
import type { User } from "../context/context";
import { getPath, hasPath, type Path } from "./dot";

const configStorage = createAsyncLocalStorage<ConfigDefinition>();

/** Run `fn` with `config` visible to `config()` (sync or async). */
export function provideConfig<T>(config: ConfigDefinition, fn: () => T): T {
  return configStorage.run(config, fn);
}

/** Read a config value by dot path (`config("app.port")`). */
export function config(
  path?: Path,
  defaultValue: unknown = undefined
): unknown {
  const current = configStorage.getStore();
  if (path === undefined) return current;
  if (current === undefined) return defaultValue;
  return hasPath(current, path) ? getPath(current, path) : defaultValue;
}

export interface EnvOptions {
  /** Environment record to read from (defaults to `process.env`). */
  source?: Record<string, string | undefined>;
}

/**
 * Read an environment variable with Laravel-style coercion
 * ("true"/"false"/"null"/numbers/JSON) and a default.
 *
 * With a key: `env("K", default)` coerces the raw value and falls back when
 * the variable is **unset**. An omitted default (or explicit `undefined`)
 * yields `undefined`; `env("K", null)` yields `null`. Without a key: `env()`
 * returns the whole environment record (raw strings) so config files can
 * write `env().K || "fixed"` — which also falls back on an empty string.
 */
export function env(): Readonly<Record<string, string | undefined>>;
export function env(
  options: EnvOptions
): Readonly<Record<string, string | undefined>>;
/** Typed read: the default determines the return type (non-nullish only). */
export function env<T>(
  key: string,
  defaultValue: T extends null | undefined ? never : T,
  options?: EnvOptions
): T;
export function env(
  key: string,
  defaultValue?: unknown,
  options?: EnvOptions
): unknown;
export function env(
  keyOrOptions?: string | EnvOptions,
  defaultValue?: unknown,
  options: EnvOptions = {}
): unknown {
  const opts =
    typeof keyOrOptions === "string" ? options : (keyOrOptions ?? options);
  const source =
    opts.source ?? (process.env as Record<string, string | undefined>);
  if (typeof keyOrOptions !== "string") return source;

  const raw = source[keyOrOptions];
  if (raw === undefined) return defaultValue;
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (raw === "empty") return "";
  return coerce(raw) ?? defaultValue;
}

/**
 * Raw-string environment read for string-typed config fields. No coercion —
 * `APP_NAME="5"` stays `"5"`, and an empty string stays empty. Falls back
 * only when the variable is unset; use `env().K || "fixed"` for `||` semantics.
 */
export function envString(
  key: string,
  defaultValue: string,
  options: EnvOptions = {}
): string {
  const source =
    options.source ?? (process.env as Record<string, string | undefined>);
  return source[key] ?? defaultValue;
}

/** The ambient authenticated user, or null when no auth scope is active. */
export function auth(): { user: User | null | undefined } {
  return { user: currentAuth()?.user ?? null };
}

/** The ambient Request, or undefined outside a request scope. */
export function request(): Request | undefined {
  return currentRequest();
}

/** Current date-time (new Date on every call, like Laravel's `now()`). */
export function now(): Date {
  return new Date();
}

/** Today at local midnight (Laravel's `today()`). */
export function today(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}
