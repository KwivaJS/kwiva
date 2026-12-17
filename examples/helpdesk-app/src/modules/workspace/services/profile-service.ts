import { defineService } from "@kwivajs/core";
import type { User as SessionUser } from "@kwivajs/core";

import { User } from "#/modules/workspace/models/user";

/** App-side profile for a Better Auth identity (same id, no credentials). */
export interface ProfileView {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

const text = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.trim() !== "" ? value : fallback;

const toView = (row: {
  id: string;
  email: string;
  name: string;
}): ProfileView => ({
  id: row.id,
  email: row.email,
  name: row.name,
});

/**
 * ProfileService bridges Better Auth identity into the app's relational
 * model: Better Auth owns credentials and sessions, while `users` stores the
 * profile row (same id) that tickets, comments, memberships and activity
 * reference. `ensure` is idempotent and mirrors email/name changes.
 */
export const ProfileService = defineService<{
  ensure(user: SessionUser): Promise<ProfileView>;
  byId(id: string): Promise<ProfileView | null>;
  list(): Promise<ProfileView[]>;
}>(() => ({
  async ensure(user: SessionUser): Promise<ProfileView> {
    const email = text(user["email"], `${user.id}@local`);
    const name = text(user["name"], email.split("@")[0] ?? "User");
    const existing = await User.find(user.id);
    if (existing !== null) {
      if (existing.email !== email || existing.name !== name) {
        await existing.update({ email, name });
      }
      return { id: existing.id, email, name };
    }
    const created = await User.create({ id: user.id, email, name });
    return toView(created);
  },

  async byId(id: string): Promise<ProfileView | null> {
    const row = await User.find(id);
    return row === null ? null : toView(row);
  },

  async list(): Promise<ProfileView[]> {
    const rows = await User.orderBy("name", "asc").get();
    return rows.map((row) => toView(row));
  },
}));
