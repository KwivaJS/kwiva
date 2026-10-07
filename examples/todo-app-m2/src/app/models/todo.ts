import { defineModel } from "@kwiva/data";

export const Todo = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    done: f.boolean().default(false),
  }),
  {
    timestamps: true,
    scopes: {
      active: (q) => q.where((f) => f.done, false),
    },
  }
);
