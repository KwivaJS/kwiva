import { defineModel } from "@kwivajs/data";

/** Profile directory row, keyed by the Better Auth user id (no credentials). */
export const User = defineModel(
  (f) => ({
    id: f.id(),
    email: f.string().unique(),
    name: f.string(),
  }),
  {
    timestamps: true,
    scopes: {
      withEmail: (q, email: string) => q.where((f) => f.email, email),
    },
  }
);
