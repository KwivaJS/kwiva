// Type-level contract: `withPivot` types pivot payloads on manyToMany
// handles and `.with(rel, constraint)` accepts a sub-builder callback.

import { expectTypeOf, test } from "bun:test";

import { defineModel } from "../../model/define-model";
import type { ManyToManyHandle } from "../../model/instance";

const Project = defineModel((f) => ({
  id: f.id(),
  labels: f.manyToMany("label").withPivot<{ position: number }>(),
  tasks: f.hasMany("task"),
}));

type ProjectInstance = Awaited<ReturnType<typeof Project.firstOrFail>>;

test("manyToMany handles type pivot payloads from withPivot", () => {
  expectTypeOf<ProjectInstance["labels"]>().toEqualTypeOf<
    ManyToManyHandle<{ position: number }>
  >();
  expectTypeOf<
    Parameters<ProjectInstance["labels"]["attach"]>[1]
  >().toEqualTypeOf<Partial<{ position: number }> | undefined>();
});

test("per-relation eager constraints are accepted by with()", () => {
  expectTypeOf(Project.with).toBeFunction();
  // Never executed: the point is that these calls typecheck.
  const acceptConstraints = (): void => {
    Project.with("labels", (q) => q.where("name", "x"));
    Project.with("tasks", (q) => q.withTrashed());
  };
  void acceptConstraints;
});
