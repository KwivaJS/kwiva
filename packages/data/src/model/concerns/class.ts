// The Model class: instances via `new`, chainable DDL + hooks as statics.

import type { ModelDefinition, ModelHook } from "@kwiva/core";

import { createInstance } from "../instance";
import { mergeHooks } from "../hooks";
import type { HookHandler } from "../hooks";
import { tableFor } from "../register";
import type { BoundModel } from "../types";

export function createModelClass(
  definition: ModelDefinition,
  bound: BoundModel
): object {
  class ModelImpl {
    static readonly ir: ModelDefinition = definition;

    static bindName(name: string): void {
      bound.name = name;
      bound.table = tableFor(name);
    }

    static index(columns: string[], name?: string): unknown {
      definition.indexes.push({
        columns,
        unique: false,
        ...(name !== undefined ? { name } : {}),
      });
      return ModelImpl;
    }

    static unique(columns: string[], name?: string): unknown {
      definition.indexes.push({
        columns,
        unique: true,
        ...(name !== undefined ? { name } : {}),
      });
      return ModelImpl;
    }

    static hook(hook: ModelHook, handler: HookHandler): unknown {
      bound.hooks = mergeHooks(bound.hooks, hook, handler);
      if (!definition.hooks.some((h) => h.name === hook))
        definition.hooks.push({ name: hook });
      return ModelImpl;
    }

    constructor(data: Record<string, unknown> = {}) {
      return createInstance(bound, data, false);
    }
  }
  return ModelImpl;
}
