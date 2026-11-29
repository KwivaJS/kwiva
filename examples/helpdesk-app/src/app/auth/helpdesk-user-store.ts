// Data-backed identity seam for the help desk. The auth runtime hashes
// passwords before calling `createUser`; login verifies them with the default
// `verifyPassword` against the `password` field stored on the User model.

import { hashPassword, type RegisterInput, type UserStore } from "@kwiva/auth";
import { KwivaError, type User as CoreUser } from "@kwiva/core";

import type { HelpdeskUser } from "../contracts";
import { User } from "../models/user";

const asUser = (row: unknown): CoreUser => row as unknown as CoreUser;

async function findByEmail(email: string): Promise<CoreUser | null> {
  const normalized = email.trim().toLowerCase();
  let row = await User.where("email", normalized).first();
  if (row === null) row = await User.where("email", email.trim()).first();
  return row === null ? null : asUser(row);
}

/** User resolution for `createAuthRuntime`, `createAuthController`, and auth middleware. */
export const HelpdeskUserStore: UserStore = {
  findById: async (id: string): Promise<CoreUser | null> => {
    const row = await User.find(id);
    return row === null ? null : asUser(row);
  },
  findByEmail,
};

/**
 * `POST /auth/register` seam: persist a new user. The incoming password is
 * already a scrypt hash (the auth controller calls `hashPassword`).
 */
export async function helpdeskCreateUser({
  email,
  password,
}: RegisterInput): Promise<CoreUser> {
  if ((await findByEmail(email)) !== null) {
    throw new KwivaError("CONFLICT", "email already registered", {
      fields: { email: ["taken"] },
    });
  }
  const normalized = email.trim().toLowerCase();
  const created = await User.create({
    email: normalized,
    name: email.split("@")[0] ?? email,
    password,
  });
  return asUser(created);
}

/** Alias used by config `auth.register.createUser` seams. */
export const createUser = helpdeskCreateUser;

/** Seed a user from a plain password (scrypt hashed here). */
export async function seedHelpdeskUser(
  email: string,
  plainPassword: string,
  name?: string
): Promise<HelpdeskUser> {
  const password = await hashPassword(plainPassword);
  const created = await User.create({
    email: email.trim().toLowerCase(),
    name: name ?? email.split("@")[0] ?? email,
    password,
  });
  return created as unknown as HelpdeskUser;
}
