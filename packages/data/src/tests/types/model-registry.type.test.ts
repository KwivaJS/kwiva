// Type-level test: the model registry narrows relation-target suggestions
// while keeping arbitrary model names valid (Kysely-style augmentation).
import { expectTypeOf, test } from "bun:test";

import type { ModelTarget, RegisteredModelName } from "../../model/registry";

declare module "../../model/registry" {
  interface ModelRegistry {
    user: { id: string };
    ticket: { id: string };
  }
}

test("registered model names join the target union", () => {
  expectTypeOf<RegisteredModelName>().toEqualTypeOf<"user" | "ticket">();
  expectTypeOf<"user">().toMatchTypeOf<ModelTarget>();
  expectTypeOf<"ticket">().toMatchTypeOf<ModelTarget>();
  // Unregistered models stay valid.
  expectTypeOf<"comment">().toMatchTypeOf<ModelTarget>();
});
