import { defineModel } from "@kwivajs/data";

export const Todo = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    done: f.boolean().default(false),
  }),
  {
    timestamps: true,
    softDelete: true,
    scopes: {
      active: (q) => q.where((f) => f.done, false),
    },
    routes: false,
  }
);
