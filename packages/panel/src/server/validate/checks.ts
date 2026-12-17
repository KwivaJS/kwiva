// Runtime shape checks for Panel config values. Every failure names the path.

import { isRecord } from "@kwivajs/core";

export function fail(path: string, expected: string): never {
  throw new TypeError(`panel.${path} ${expected}`);
}

export function section(
  config: Record<string, unknown>,
  key: string
): Record<string, unknown> {
  const value = config[key];
  if (!isRecord(value)) fail(key, "must be an object");
  return value;
}

export function bool(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "must be a boolean");
  return value;
}

export function str(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path, "must be a string");
  return value;
}

export function nonEmpty(value: unknown, path: string): string {
  const text = str(value, path);
  if (text.trim() === "") fail(path, "must not be empty");
  return text;
}

export function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  path: string
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    fail(path, `must be one of ${allowed.join(", ")}`);
  }
  return value as T;
}

export function int(
  value: unknown,
  path: string,
  min: number,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    fail(path, "must be an integer");
  }
  if (value < min || value > max) fail(path, `must be ${min}..${max}`);
  return value;
}

export function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, "must be an array");
  return value;
}

export function strList(value: unknown, path: string): string[] {
  return list(value, path).map((item, index) => str(item, `${path}[${index}]`));
}

export function unique(values: readonly string[], path: string): void {
  if (new Set(values).size !== values.length) {
    fail(path, "must not contain duplicates");
  }
}

/** A local absolute path (`/login`), never a protocol-relative URL. */
export function localPath(value: unknown, path: string): string {
  const text = str(value, path);
  if (!text.startsWith("/") || text.startsWith("//")) {
    fail(path, "must be a local absolute path starting with /");
  }
  return text;
}

export function optionalStr(value: unknown, path: string): void {
  if (value !== undefined) str(value, path);
}
