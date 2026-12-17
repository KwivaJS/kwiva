// The Model class: instances via `new`, chainable DDL + hooks as statics.

import type { ModelDefinition, ModelHook } from "@kwivajs/core";

import { createInstance } from "../instance";
import { mergeHooks } from "../hooks";
import type { HookHandler } from "../hooks";
import { bindModelName } from "../register";
import type { BoundModel } from "../types";

/** Index declarations are part of the frozen IR once the model is bound. */
function assertMutable(definition: ModelDefinition): void {
  if (Object.isFrozen(definition)) {
    throw new Error(
      "model IR is immutable after registration — declare indexes in defineModel options or call .index()/.unique() before discovery binds the model"
    );
  }
}

export function createModelClass(
  definition: ModelDefinition,
  bound: BoundModel
): object {
  class ModelImpl {
    static readonly ir: ModelDefinition = definition;

    static bindName(name: string): void {
      bindModelName(name, ModelImpl);
    }

    static index(columns: string[], name?: string): unknown {
      assertMutable(definition);
      definition.indexes.push({
        columns,
        unique: false,
        ...(name !== undefined ? { name } : {}),
      });
      return ModelImpl;
    }

    static unique(columns: string[], name?: string): unknown {
      assertMutable(definition);
      definition.indexes.push({
        columns,
        unique: true,
        ...(name !== undefined ? { name } : {}),
      });
      return ModelImpl;
    }

    static hook(hook: ModelHook, handler: HookHandler): unknown {
      bound.hooks = mergeHooks(bound.hooks, hook, handler);
      // Hooks are runtime metadata; the IR only records them while mutable.
      if (
        !Object.isFrozen(definition) &&
        !definition.hooks.some((h) => h.name === hook)
      )
        definition.hooks.push({ name: hook });
      return ModelImpl;
    }

    constructor(data: Record<string, unknown> = {}) {
      return createInstance(bound, data, false);
    }
  }
  return ModelImpl;
}
