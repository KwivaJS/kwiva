// OpenAPI — Scalar docs via the Elysia OpenAPI plugin (11-server.md#openapi).
//
// Routes carry docs-only `detail` (see `routeDetail`); they expose NO runtime
// schemas to Elysia, so the Kwiva pipeline stays the only validator. Route
// contracts reach the spec through the plugin's `references` escape hatch,
// which fills per-path/method schemas only when the route has none — raw
// valibot Standard Schemas are converted by `@valibot/to-json-schema` via
// `mapJsonSchema`. Model-derived `components.schemas` come from the model IR.
// WS routes are hidden from the spec (`detail.hide` at mount).

import { Elysia } from "elysia";
import { openapi } from "@elysia/openapi";
import { toJsonSchema } from "@valibot/to-json-schema";

import type { FieldDefinition, ModelDefinition } from "@kwiva/core";
import { boundOf, registeredModels } from "@kwiva/data";

import type { ManifestEntry } from "../manifest";
import { splitInput } from "../pipeline/context";

type PluginConfig = NonNullable<Parameters<typeof openapi>[0]>;

export interface OpenAPIOptions {
  /** Mount OpenAPI docs + spec. @default true */
  enabled?: boolean;
  title?: string;
  version?: string;
  description?: string;
  /** Docs page path. @default "/docs" */
  path?: string;
  /** JSON spec path. @default "/openapi.json" */
  specPath?: string;
  /** Scalar UI customization (cdn, version, theme, …). */
  scalar?: PluginConfig["scalar"];
  /** Static document seed (servers, security, extra components, …). */
  documentation?: Record<string, unknown>;
  /** Routes/paths to exclude (plugin passthrough). */
  exclude?: PluginConfig["exclude"];
  /** Models for `components.schemas` (default: all registered). */
  models?: object[];
}

/** A JSON Schema fragment (structurally OpenAPI 3.1 compatible). */
export interface JsonSchema {
  [key: string]: unknown;
}

/** Field kind → base JSON Schema shape (format omitted where absent). */
const FIELD_SCHEMAS: Record<string, { type?: string; format?: string }> = {
  id: { type: "string", format: "uuid" },
  uuid: { type: "string", format: "uuid" },
  string: { type: "string" },
  text: { type: "string" },
  integer: { type: "integer" },
  bigint: { type: "integer", format: "int64" },
  float: { type: "number" },
  boolean: { type: "boolean" },
  date: { type: "string", format: "date" },
  time: { type: "string", format: "time" },
  dateTime: { type: "string", format: "date-time" },
  enum: { type: "string" },
  json: {},
};

/** Convert one model field IR to a JSON Schema fragment. */
export function fieldToJsonSchema(field: FieldDefinition): JsonSchema {
  const shape = FIELD_SCHEMAS[field.kind] ?? { type: "string" };
  const schema: JsonSchema = {};
  if (shape.type !== undefined) schema.type = shape.type;
  if (shape.format !== undefined) schema.format = shape.format;
  if (field.kind === "enum" && field.enumValues !== undefined) {
    schema.enum = field.enumValues;
  }
  if (field.nullable && typeof schema.type === "string") {
    schema.type = [schema.type, "null"];
  }
  if (field.hasDefault) schema.default = field.default;
  if (field.description !== undefined) schema.description = field.description;
  return schema;
}

/** Convert a model IR into an OpenAPI component schema. */
export function modelToJsonSchema(ir: ModelDefinition): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const [name, field] of Object.entries(ir.fields)) {
    properties[name] = fieldToJsonSchema(field);
    if (!field.nullable && !field.hasDefault) required.push(name);
  }
  const schema: JsonSchema = { type: "object", properties };
  if (required.length > 0) schema.required = required;
  return schema;
}

/**
 * Component schemas keyed by registered model name (default: every
 * registered model). Unregistered models are skipped.
 */
export function modelSchemas(models?: object[]): Record<string, JsonSchema> {
  const schemas: Record<string, JsonSchema> = {};
  for (const model of models ?? registeredModels()) {
    const bound = boundOf(model);
    if (bound?.name === undefined) continue;
    schemas[bound.name] = modelToJsonSchema(bound.ir);
  }
  return schemas;
}

/**
 * Docs-only reference entry: raw Standard Schemas (the plugin converts them
 * via `mapJsonSchema`). Cookie parts have no `references` slot and are
 * documented from the route `detail`/`description` only.
 */
export interface ReferenceEntry {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  response?: Record<number, unknown>;
}

/** Build the plugin `references` map from the route manifest. */
export function manifestReferences(
  manifest: ManifestEntry[]
): Record<string, Record<string, ReferenceEntry>> {
  const references: Record<string, Record<string, ReferenceEntry>> = {};
  for (const route of manifest) {
    if (route.method === "WS") continue;
    const entry: ReferenceEntry = {};
    if (route.input !== undefined) {
      const parts = splitInput(route.input);
      if (parts.body !== undefined) entry.body = parts.body;
      if (parts.query !== undefined) entry.query = parts.query;
      if (parts.params !== undefined) entry.params = parts.params;
      if (parts.headers !== undefined) entry.headers = parts.headers;
    }
    if (route.output !== undefined)
      entry.response = {
        [route.contract?.response?.status ?? 200]: route.output,
      };
    if (Object.keys(entry).length === 0) continue;
    (references[route.fullPath] ??= {})[route.method.toLowerCase()] = entry;
  }
  return references;
}

/** WS routes in manifest form (surfaced as `x-kwiva-websockets`). */
function websocketEntries(
  manifest: ManifestEntry[]
): Array<{ routeId: string; path: string }> {
  return manifest
    .filter((route) => route.method === "WS")
    .map((route) => ({
      routeId: route.routeId ?? "unknown",
      path: route.fullPath,
    }));
}

/** Serve the Scalar docs page + JSON spec from the route manifest. */
export function mountOpenAPI(
  app: Elysia,
  manifest: ManifestEntry[],
  options: OpenAPIOptions = {}
): void {
  if (options.enabled === false) return;
  const references = manifestReferences(manifest);
  const schemas = modelSchemas(options.models);
  const websockets = websocketEntries(manifest);
  app.use(
    openapi({
      path: options.path ?? "/docs",
      specPath: options.specPath ?? "/openapi.json",
      mapJsonSchema: { valibot: toJsonSchema },
      references: references as unknown as PluginConfig["references"],
      documentation: {
        info: {
          title: options.title ?? "Kwiva API",
          version: options.version ?? "0.0.0",
          ...(options.description !== undefined
            ? { description: options.description }
            : {}),
        },
        ...(Object.keys(schemas).length > 0 ? { components: { schemas } } : {}),
        ...(websockets.length > 0 ? { "x-kwiva-websockets": websockets } : {}),
        ...options.documentation,
      } as PluginConfig["documentation"],
      ...(options.exclude !== undefined ? { exclude: options.exclude } : {}),
      ...(options.scalar !== undefined ? { scalar: options.scalar } : {}),
    })
  );
}
