import { defineFactory } from "@kwiva/data";

import { User } from "../../app/models/user";

/** Deterministic desk users (the hash is a placeholder, not a real secret). */
export const UserFactory = defineFactory(User, (f) => ({
  email: f.sequence((n) => `user-${n}@example.test`),
  name: f.sequence((n) => `User ${n}`),
  passwordHash: "scrypt$demo$hash",
  password: "scrypt$demo$hash",
}));
