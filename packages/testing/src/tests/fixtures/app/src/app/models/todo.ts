import { defineModel, registerModel } from "@kwiva/data";

// Todo model (`src/app/models/`, discovered). `routes: false` keeps the
// auto REST surface off — this fixture only exercises the explicit
// controller below through the in-process client.
//
// A local structural view keeps the exported type nameable across package
// declaration boundaries (the inferred fields type is internal to data).
export const Todo = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    done: f.boolean().default(false),
  }),
  { timestamps: true }
) as unknown as {
  all(): Promise<Array<{ id: string; title: string; done: boolean }>>;
  create(data: { title: string }): Promise<{ id: string }>;
  query(): unknown;
};

// Self-register on import (discovery imports this module).
registerModel("Todo", Todo as never);
