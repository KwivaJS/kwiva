import { defineFactory } from "@kwivajs/data";

import { User } from "#/modules/workspace/models/user";

/** Deterministic desk users (the hash is a placeholder, not a real secret). */
export const UserFactory = defineFactory(User, (f) => ({
  email: f.sequence((n) => `user-${n}@example.test`),
  name: f.sequence((n) => `User ${n}`),
}));
