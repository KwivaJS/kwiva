// Canonical key qualification for storage disks (ADR-0018).
//
// Every verb (put/get/delete/list/clear) and every key coming back from an
// adapter goes through this one module, so tenant qualification and traversal
// protection cannot diverge between call sites.

import { StorageError } from "./errors";

const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

function invalid(message: string): StorageError {
  return new StorageError("STORAGE_INVALID", message);
}

/**
 * Reject empty, scheme-bearing and path-traversal keys. Used for caller keys
 * and for keys returned by the underlying adapter.
 */
export function assertSafeKey(key: string, label = "storage key"): void {
  if (key === "") throw invalid(`${label} must not be empty`);
  if (SCHEME.test(key) || key.includes("://")) {
    throw invalid(`${label} "${key}" must not contain a URL scheme`);
  }
  if (key.includes("\0")) {
    throw invalid(`${label} must not contain a null byte`);
  }
  if (
    key.startsWith("/") ||
    key.includes("\\") ||
    key.split("/").some((part) => part === ".." || part === ".")
  ) {
    throw invalid(`${label} "${key}" contains a path-traversal segment`);
  }
}

/** Validate a static namespace prefix; "" means "no prefix". */
export function assertSafePrefix(prefix: string): void {
  if (prefix === "") return;
  assertSafeKey(prefix.replace(/\/+$/, ""), "storage prefix");
}

/** Join a validated tenant root and one caller key into a single key. */
export function scopeKey(prefix: string, key: string): string {
  assertSafePrefix(prefix);
  assertSafeKey(key);
  const root = prefix.replace(/\/+$/, "");
  return root === "" ? key : `${root}/${key}`;
}

/** Tenant-rooted prefix for list/clear; an empty filter means the whole root. */
export function scopePrefix(prefix: string, filter = ""): string {
  assertSafePrefix(prefix);
  const root = prefix.replace(/\/+$/, "");
  if (filter === "") return root;
  assertSafeKey(filter, "storage prefix");
  return root === "" ? filter : `${root}/${filter}`;
}

/** Guard an adapter-returned key: safe in itself and inside its tenant root. */
export function assertWithinScope(key: string, root: string): void {
  assertSafeKey(key, "returned storage key");
  const cleanRoot = root.replace(/\/+$/, "");
  if (
    cleanRoot !== "" &&
    key !== cleanRoot &&
    !key.startsWith(`${cleanRoot}/`)
  ) {
    throw invalid(
      `returned storage key "${key}" is outside its tenant root "${cleanRoot}"`
    );
  }
}
