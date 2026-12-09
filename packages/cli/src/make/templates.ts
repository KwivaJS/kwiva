// File templates for `kwiva make:*` — minimal, valid, factory-shaped.

import type { MakeKind } from "./registry";
import { STUB_SOURCES } from "./stub-sources";

export interface TemplateContext {
  /** Const name including its catalog suffix (`PostsController`). */
  readonly className: string;
  /** Const name with the `Listener` suffix replaced by `Event`. */
  readonly eventName: string;
  /** Const name with the `Factory` suffix removed. */
  readonly modelName: string;
  /** Pascal name without any construct suffix. */
  readonly plainName: string;
  /** File stem, kebab-case (`posts-controller`, dated for migrations). */
  readonly fileBase: string;
  /** Input name as kebab-case without the construct suffix (`posts`). */
  readonly base: string;
  readonly snake: string;
  /** `YYYYMMDDHHMMSS` (migrations only). */
  readonly stamp: string;
}

/** Render the file body for one construct. */
export function renderTemplate(kind: MakeKind, ctx: TemplateContext): string {
  return STUB_SOURCES[kind].replace(
    /{{\s*(className|eventName|modelName|plainName|base|snake|fileBase|stamp)\s*}}/g,
    (_all, token: string) => ctx[token as keyof TemplateContext] ?? ""
  );
}
