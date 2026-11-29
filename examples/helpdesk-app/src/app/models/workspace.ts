import { defineModel, registerModel } from "@kwiva/data";

/** Tenant root. `settings` is a JSON column with a read/write cast. */
export const Workspace = defineModel(
  (f) => ({
    id: f.id(),
    slug: f.string().unique(),
    name: f.string(),
    settings: f.json<Record<string, unknown>>().default({}),
    owner: f.belongsTo("User").optional(),
  }),
  {
    timestamps: true,
    permission: "workspaces",
    casts: { settings: "json" },
    scopes: {
      bySlug: (q, slug: string) => q.where((f) => f.slug, slug),
    },
  }
);

registerModel("Workspace", Workspace as never);
