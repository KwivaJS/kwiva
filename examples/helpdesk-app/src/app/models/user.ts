import { defineModel, registerModel } from "@kwiva/data";

/** Auth identity for the help-desk example (M5 auth users map onto this). */
export const User = defineModel(
  (f) => ({
    id: f.id(),
    email: f.string().unique(),
    name: f.string(),
    /** Stored credential hash (the canonical name in the data-layer spec). */
    passwordHash: f.string().optional(),
    /** Alias read by `@kwiva/auth`'s default scrypt verifier and register seam. */
    password: f.string().optional(),
  }),
  {
    timestamps: true,
    hidden: ["passwordHash", "password"],
    scopes: {
      withEmail: (q, email: string) => q.where((f) => f.email, email),
    },
  }
);

registerModel("User", User as never);
