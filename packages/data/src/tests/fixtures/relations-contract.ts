// Relations contract fixtures: tenant + soft-delete on both sides of direct,
// pivot and polymorphic relations (eager loading vs has/withCount parity).

import { defineModel } from "../../model/define-model";

export const Workspace = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    tenantId: f.uuid(),
    projects: f.hasMany("project"),
  }),
  { tenantField: "tenantId", timestamps: true }
);

export const Project = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    tenantId: f.uuid(),
    workspace: f.belongsTo("workspace").optional(),
    tasks: f.hasMany("task"),
    labels: f.manyToMany("label").withPivot<{ position: number }>(),
    notes: f.hasMany("note"),
  }),
  { tenantField: "tenantId", softDelete: true, timestamps: true }
);

export const Task = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    tenantId: f.uuid(),
    project: f.belongsTo("project"),
  }),
  { tenantField: "tenantId", softDelete: true, timestamps: true }
);

export const Label = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    tenantId: f.uuid(),
    projects: f.manyToMany("project"),
    notes: f.hasMany("note"),
  }),
  { tenantField: "tenantId", softDelete: true, timestamps: true }
);

export const Note = defineModel(
  (f) => ({
    id: f.id(),
    body: f.string(),
    project: f.belongsTo("project").optional(),
    label: f.belongsTo("label").optional(),
  }),
  { timestamps: true }
);

export const Activity = defineModel(
  (f) => ({
    id: f.id(),
    subject: f.morphTo(),
    labels: f.morphToMany("label", "labelable"),
  }),
  { timestamps: true }
);

export const ALL_CONTRACT_FIXTURES = [
  { name: "Workspace", model: Workspace },
  { name: "Project", model: Project },
  { name: "Task", model: Task },
  { name: "Label", model: Label },
  { name: "Note", model: Note },
  { name: "Activity", model: Activity },
] as const;
