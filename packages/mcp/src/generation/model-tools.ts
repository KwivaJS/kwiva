// Model tool generation from the model IR / config opt-in list (ADR-0021 D3).
//
// Deliberate limitation: generated handlers delegate to `@kwivajs/data`'s
// repository (the same validators, tenant scope and 404 masking as the REST
// handlers) and need a configured database at call time. Apps that need the
// full controller pipeline can inject a `ModelToolExecutor` instead.

import {
  NotFoundError,
  toSnakeCase,
  type FieldDefinition,
} from "@kwivajs/core";
import {
  boundOf,
  createRepository,
  resolveModel,
  type BoundModel,
} from "@kwivajs/data";

import type { McpFieldMap, McpJsonField, McpTool } from "../contract/types";
import type { ValidatedMcpConfig } from "../config/mcp-config";
import { defineMcpTool } from "../tool/define-mcp-tool";

const MUTATION_ACTIONS = ["create", "update", "delete"] as const;

/** CRUD operation names exposed as model tools. */
export type ModelToolAction =
  "list" | "get" | (typeof MUTATION_ACTIONS)[number];

/** Executor seam for the five generated model operations. */
export interface ModelToolExecutor {
  list(input: Record<string, unknown>): Promise<unknown>;
  get(input: Record<string, unknown>): Promise<unknown>;
  create(input: Record<string, unknown>): Promise<unknown>;
  update(input: Record<string, unknown>): Promise<unknown>;
  remove(input: Record<string, unknown>): Promise<unknown>;
}

/** Options for `generateModelTools`. */
export interface GenerateModelToolsOptions {
  config: ValidatedMcpConfig;
  /** Override the opt-in model list (defaults to `config.models`). */
  models?: string[];
  /** Injected executor; defaults to repository-backed CRUD. */
  executor?: ModelToolExecutor;
}

function jsonFieldOf(field: FieldDefinition): McpJsonField {
  const type =
    field.kind === "integer" ||
    field.kind === "bigint" ||
    field.kind === "float"
      ? "number"
      : field.kind === "boolean"
        ? "boolean"
        : field.kind === "json"
          ? "object"
          : "string";
  const out: McpJsonField = {
    type,
    required: !field.nullable && !field.hasDefault,
  };
  if (field.description !== undefined) out.description = field.description;
  if (field.enumValues !== undefined) out.enum = [...field.enumValues];
  return out;
}

function fieldsToMap(model: BoundModel): McpFieldMap {
  const map: McpFieldMap = {};
  for (const field of Object.values(model.ir.fields)) {
    if (field.primaryKey || field.name === "id") continue;
    map[field.name] = jsonFieldOf(field);
  }
  return map;
}

function idField(): McpJsonField {
  return {
    type: "string",
    required: true,
    description: "Primary key of the record",
  };
}

function listInput(): McpFieldMap {
  return {
    limit: { type: "number", description: "Maximum number of records" },
    offset: { type: "number", description: "Number of records to skip" },
  };
}

function getInput(): McpFieldMap {
  return { id: idField() };
}

function createInput(model: BoundModel): McpFieldMap {
  return fieldsToMap(model);
}

function updateInput(model: BoundModel): McpFieldMap {
  return { id: idField(), ...fieldsToMap(model) };
}

function inputFor(model: BoundModel, action: ModelToolAction): McpFieldMap {
  if (action === "list") return listInput();
  if (action === "get" || action === "delete") return getInput();
  if (action === "create") return createInput(model);
  return updateInput(model);
}

function describedFields(model: BoundModel): string {
  const withDocs = Object.values(model.ir.fields)
    .filter((field) => field.description !== undefined)
    .map((field) => `${field.name}: ${field.description}`);
  return withDocs.length === 0 ? "" : ` Fields — ${withDocs.join("; ")}.`;
}

function descriptionFor(model: BoundModel, action: ModelToolAction): string {
  const label = model.name ?? "record";
  const base: Record<ModelToolAction, string> = {
    list: `List ${label} records.`,
    get: `Get one ${label} by id.`,
    create: `Create a ${label}.`,
    update: `Update a ${label} by id.`,
    delete: `Delete a ${label} by id.`,
  };
  return `${base[action]}${describedFields(model)}`;
}

function payload(input: Record<string, unknown>): Record<string, unknown> {
  const data = input["data"];
  if (typeof data === "object" && data !== null && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  const copy = { ...input };
  delete copy["id"];
  return copy;
}

function idOf(input: Record<string, unknown>): string {
  const id = input["id"];
  if (typeof id !== "string" || id.length === 0) {
    throw new NotFoundError("A record id is required");
  }
  return id;
}

function repositoryExecutor(bound: BoundModel): ModelToolExecutor {
  const repo = createRepository(bound);
  return {
    async list(input) {
      const limit = Number(input["limit"] ?? 50);
      const offset = Number(input["offset"] ?? 0);
      return repo.find({ limit, offset });
    },
    async get(input) {
      const row = await repo.get(idOf(input));
      if (row === null) throw new NotFoundError("Record not found");
      return row;
    },
    async create(input) {
      return repo.create(payload(input) as never);
    },
    async update(input) {
      return repo.update(idOf(input), payload(input) as never);
    },
    async remove(input) {
      const ok = await repo.remove(idOf(input));
      if (!ok) throw new NotFoundError("Record not found");
      return { deleted: true };
    },
  };
}

function actionOf(
  action: ModelToolAction,
  executor: ModelToolExecutor
): McpTool["handler"] {
  return ({ input }) =>
    executor[action === "delete" ? "remove" : action](input);
}

function toolsForModel(
  name: string,
  config: ValidatedMcpConfig,
  executorOverride?: ModelToolExecutor
): McpTool[] {
  const model = resolveModel(name);
  const bound = boundOf(model);
  if (bound === undefined) {
    throw new Error(
      `model "${name}" is not bound — define it with defineModel()`
    );
  }
  if (bound.ir.options.routes === false) {
    // ADR D3: routes:false models are excluded regardless of the opt-in list.
    return [];
  }
  const resource = bound.table ?? toSnakeCase(name);
  const executor = executorOverride ?? repositoryExecutor(bound);
  const actions: ModelToolAction[] = config.readOnly
    ? ["list", "get"]
    : ["list", "get", ...MUTATION_ACTIONS];
  return actions.map((action) =>
    defineMcpTool({
      name: `${resource}_${action}`,
      description: descriptionFor(bound, action),
      input: inputFor(bound, action),
      ability: `${resource}.${action}`,
      handler: actionOf(action, executor),
    })
  );
}

/** Generate one tool per opted-in model action, honouring `readOnly`. */
export function generateModelTools(
  options: GenerateModelToolsOptions
): McpTool[] {
  const names = options.models ?? options.config.models;
  const tools: McpTool[] = [];
  for (const name of names) {
    tools.push(...toolsForModel(name, options.config, options.executor));
  }
  return tools;
}
