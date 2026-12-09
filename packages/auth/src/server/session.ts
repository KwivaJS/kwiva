// Resolve a Better Auth session into Kwiva's stable shapes.
//
// BA owns users, sessions, accounts and verification rows. Kwiva keeps the
// `@kwiva/core` `User`/`Session` contract and the ambient `AuthScope`; this
// module is the single translation point between them.

import {
  runWithAuth,
  type AuthScope,
  type Session,
  type User,
} from "@kwiva/core";

import type { PolicyRegistryLike } from "../policy/registry";
import type { BetterAuthInstance } from "./instance";

/** Resolved BA session in Kwiva's shape. */
export interface AuthSessionResult {
  readonly user: User | null;
  readonly session: Session | null;
  readonly raw: unknown;
}

interface BaSessionRecord {
  id?: unknown;
  userId?: unknown;
  token?: unknown;
  expiresAt?: unknown;
  activeOrganizationId?: unknown;
  activeOrganizationRole?: unknown;
  [key: string]: unknown;
}

interface BaUserRecord {
  id?: unknown;
  role?: unknown;
  [key: string]: unknown;
}

function expiresAtMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function toUser(record: BaUserRecord | undefined): User | null {
  const id = record?.id;
  if (typeof id !== "string" || id === "") return null;
  return record as User;
}

function toSession(record: BaSessionRecord): Session {
  const userId = typeof record.userId === "string" ? record.userId : "";
  return {
    ...record,
    id: typeof record.id === "string" ? record.id : "",
    userId,
    expiresAt: expiresAtMs(record.expiresAt),
    ...(record.token !== undefined ? { token: record.token } : {}),
    ...(record.activeOrganizationId !== undefined
      ? { activeOrganizationId: record.activeOrganizationId }
      : {}),
  };
}

function splitResult(value: unknown): {
  user: BaUserRecord | undefined;
  session: BaSessionRecord | undefined;
} {
  if (value === null || typeof value !== "object") {
    return { user: undefined, session: undefined };
  }
  const record = value as { user?: BaUserRecord; session?: BaSessionRecord };
  return { user: record.user, session: record.session };
}

/** Resolve the current session from request cookies/headers. */
export async function resolveSession(
  instance: BetterAuthInstance,
  request: Request
): Promise<AuthSessionResult> {
  const raw = await instance.api.getSession({ headers: request.headers });
  const { user, session } = splitResult(raw);
  const mappedUser = toUser(user);
  if (mappedUser === null || session === undefined) {
    return { user: null, session: null, raw };
  }
  return { user: mappedUser, session: toSession(session), raw };
}

function rolesOf(user: User | null): readonly string[] {
  const role = user?.["role"];
  if (typeof role === "string" && role !== "") return role.split(",");
  return [];
}

/** Map a resolved session onto the ambient auth scope. */
export function toAuthScope(
  resolved: AuthSessionResult,
  policies?: PolicyRegistryLike
): AuthScope {
  const session = resolved.session as
    | (Session & {
        activeOrganizationId?: unknown;
        activeOrganizationRole?: unknown;
      })
    | null;
  const organizationId =
    typeof session?.activeOrganizationId === "string"
      ? session.activeOrganizationId
      : undefined;
  const organizationRole =
    typeof session?.activeOrganizationRole === "string"
      ? session.activeOrganizationRole
      : undefined;
  return {
    user: resolved.user,
    ...(policies !== undefined ? { policies } : {}),
    ...(resolved.session !== null ? { session: resolved.session } : {}),
    roles: rolesOf(resolved.user),
    ...(organizationId !== undefined ? { organizationId } : {}),
    ...(organizationRole !== undefined ? { organizationRole } : {}),
  };
}

/** Resolve the scope for a request (null user when signed out). */
export async function resolveAuthScope(
  instance: BetterAuthInstance,
  request: Request,
  policies?: PolicyRegistryLike
): Promise<AuthScope> {
  return toAuthScope(await resolveSession(instance, request), policies);
}

/** Run `fn` inside the ambient scope resolved from the request. */
export async function withAuthScope<T>(
  instance: BetterAuthInstance,
  request: Request,
  fn: () => T,
  policies?: PolicyRegistryLike
): Promise<T> {
  return runWithAuth(await resolveAuthScope(instance, request, policies), fn);
}
