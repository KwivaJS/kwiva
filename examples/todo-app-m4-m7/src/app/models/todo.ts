import { defineModel, registerModel } from "@kwiva/data";

// Todo model (`src/app/models/`, discovered). `ownerId` links a todo to the
// auth user that created it — the policies and the owner gate authorize
// against it. `routes: false` keeps the auto REST surface off (the example
// ships explicit contracts instead).
export const Todo = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    done: f.boolean().default(false),
    ownerId: f.uuid(),
  }),
  {
    timestamps: true,
    softDelete: true,
    scopes: {
      open: (q) => q.where((f) => f.done, false),
      done: (q) => q.where((f) => f.done, true),
      ownedBy: (q, userId: string) => q.where((f) => f.ownerId, userId),
    },
    routes: false,
  }
);

// Self-register on import. Discovery imports this module, so `kwiva dev`
// (which never runs `src/bootstrap/`) still resolves the model; the fully
// wired path re-registers the same object (idempotent) in `bootstrap/server`.
registerModel("Todo", Todo as never);
