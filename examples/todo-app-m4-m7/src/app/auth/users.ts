// User persistence for the example — a map-backed `UserStore` (M5).
//
// The data-model adapter (`users` as a `@kwiva/data` model) lands in M8;
// until then the example persists users in memory and hands the same store
// to the auth controller and to `requireAuth`/`guestOnly`. Passwords are
// stored as scrypt hashes (`hashPassword`); `attempt` verifies them with the
// default `verifyPassword`.

import {
  hashPassword,
  verifyPassword,
  type RegisterInput,
  type UserStore,
} from "@kwiva/auth";
import { KwivaError, type User } from "@kwiva/core";

/** The example's user record (app-specific fields on the core `User`). */
export interface TodoUser extends User {
  name: string;
  email: string;
  password: string;
}

const byId = new Map<string, TodoUser>();

/** The example's `UserStore` (id + email lookup). */
export const TodoUserStore: UserStore = {
  findById: (id: string): User | null => byId.get(id) ?? null,
  findByEmail: (email: string): User | null => {
    for (const user of byId.values()) {
      if (user.email.toLowerCase() === email.toLowerCase()) return user;
    }
    return null;
  },
};

/** `POST /auth/register` seam: persist a new user (password pre-hashed). */
export async function createUser({
  email,
  password,
}: RegisterInput): Promise<User> {
  if (TodoUserStore.findByEmail(email) !== null) {
    throw new KwivaError("CONFLICT", "email already registered", {
      fields: { email: ["taken"] },
    });
  }
  const user: TodoUser = {
    id: crypto.randomUUID(),
    name: email.split("@")[0] ?? email,
    email,
    password,
  };
  byId.set(user.id, user);
  return user;
}

/** Seed an active user (tests/dev) — returns the stored record. */
export async function seedUser(
  email: string,
  plainPassword: string,
  name?: string
): Promise<TodoUser> {
  const user: TodoUser = {
    id: crypto.randomUUID(),
    name: name ?? email.split("@")[0] ?? email,
    email,
    password: await hashPassword(plainPassword),
  };
  byId.set(user.id, user);
  return user;
}

/** Forget every user (tests). */
export function resetUsers(): void {
  byId.clear();
}

export { verifyPassword };
