// OpenAPI — Scalar docs and the JSON spec rendered from the route manifest
// (11-server.md#openapi), served by the Kwiva engine itself.
//
// Route metadata comes from the manifest (see `routeDetail`); contract
// schemas are raw Standard Schemas converted with `@valibot/to-json-schema`.
// Model-derived `components.schemas` come from the model IR. WS routes stay
// out of `paths` and are surfaced as `x-kwiva-websockets`.

import { toJsonSchema } from "@valibot/to-json-schema";
import { bunDirname, bunJoinPath } from "@kwiva/core/bun-native";

import type { FieldDefinition, ModelDefinition } from "@kwiva/core";
import { boundOf, registeredModels } from "@kwiva/data";

import type { ManifestEntry } from "../manifest";
import { splitInput } from "../pipeline/context";
import type { AppServer } from "./server";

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
  /** Scalar UI customization (theme, fonts, …) passed to the docs page. */
  scalar?: Record<string, unknown>;
  /**
   * URL of the API-reference UI bundle. Defaults to the Scalar CDN. Point it at
   * a self-hosted bundle (mounted with `server.mountFetch`) to work offline or
   * under a strict CSP.
   */
  docsScriptUrl?: string;
  /** Static document seed (servers, security, extra components, …). */
  documentation?: Record<string, unknown>;
  /** Paths to exclude (exact path or prefix). */
  exclude?: string[] | { paths?: string[] };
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

/** A JSON Schema fragment produced from a Standard Schema. */
function jsonSchemaOf(schema: unknown): JsonSchema | undefined {
  if (schema === undefined) return undefined;
  try {
    return toJsonSchema(schema as never) as JsonSchema;
  } catch {
    // Non-valibot Standard Schema: document the operation without a schema.
    return undefined;
  }
}

function propertiesOf(schema: JsonSchema | undefined): {
  properties: Record<string, JsonSchema>;
  required: Set<string>;
} {
  const properties = (schema?.properties ?? {}) as Record<string, JsonSchema>;
  const required = new Set((schema?.required as string[] | undefined) ?? []);
  return { properties, required };
}

/** One parameter per object property of a section schema. */
function sectionParameters(
  section: unknown,
  location: "query" | "path" | "header"
): JsonSchema[] {
  const { properties, required } = propertiesOf(jsonSchemaOf(section));
  return Object.entries(properties).map(([name, schema]) => ({
    name,
    in: location,
    required: location === "path" ? true : required.has(name),
    schema,
  }));
}

/** `:param` names from a path template. */
function pathParamNames(path: string): string[] {
  const names: string[] = [];
  for (const segment of path.split("/")) {
    if (segment.startsWith(":") && segment.length > 1) {
      names.push(segment.slice(1).replace(/\?$/, ""));
    }
  }
  return names;
}

const ERROR_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    error: {
      type: "object",
      properties: {
        code: { type: "string" },
        message: { type: "string" },
        requestId: { type: "string" },
        fields: { type: "object", additionalProperties: true },
      },
    },
  },
};

/** Success response (contract status) + the shared error envelope. */
function responsesFor(
  route: ManifestEntry,
  reference: ReferenceEntry | undefined
): JsonSchema {
  const status = route.contract?.response?.status ?? 200;
  const success: JsonSchema = { description: "Response" };
  const content: JsonSchema = {};
  for (const schema of Object.values(reference?.response ?? {})) {
    const json = jsonSchemaOf(schema);
    if (json !== undefined) content["application/json"] = { schema: json };
  }
  if (Object.keys(content).length > 0) success.content = content;
  return {
    [String(status)]: success,
    default: {
      description: "Error",
      content: { "application/json": { schema: ERROR_SCHEMA } },
    },
  };
}

/** One OpenAPI operation from a manifest entry. */
function operationFor(
  route: ManifestEntry,
  reference: ReferenceEntry | undefined
): JsonSchema {
  const operation: JsonSchema = {};
  if (route.routeId !== undefined) operation.operationId = route.routeId;
  if (route.summary !== undefined) operation.summary = route.summary;
  if (route.description !== undefined) {
    operation.description = route.description;
  }
  if (route.tags !== undefined) operation.tags = route.tags;
  if (route.deprecated === true) operation.deprecated = true;
  Object.assign(operation, route.openAPI);
  const parameters: JsonSchema[] = [];
  if (reference?.query !== undefined) {
    parameters.push(...sectionParameters(reference.query, "query"));
  }
  if (reference?.headers !== undefined) {
    parameters.push(...sectionParameters(reference.headers, "header"));
  }
  if (reference?.params !== undefined) {
    parameters.push(...sectionParameters(reference.params, "path"));
  }
  const declared = new Set(parameters.map((param) => param["name"]));
  for (const name of pathParamNames(route.fullPath)) {
    if (!declared.has(name)) {
      parameters.push({
        name,
        in: "path",
        required: true,
        schema: { type: "string" },
      });
    }
  }
  if (parameters.length > 0) operation.parameters = parameters;
  if (reference?.body !== undefined) {
    const schema = jsonSchemaOf(reference.body);
    if (schema !== undefined) {
      operation.requestBody = {
        required:
          Array.isArray(schema.required) && schema.required.length === 0
            ? false
            : true,
        content: { "application/json": { schema } },
      };
    }
  }
  operation.responses = responsesFor(route, reference);
  return operation;
}

/** Excluded paths (exact or prefix), keeping the rest in manifest order. */
function excludePaths(
  paths: Record<string, JsonSchema>,
  exclude: OpenAPIOptions["exclude"]
): Record<string, JsonSchema> {
  const patterns = Array.isArray(exclude) ? exclude : (exclude?.paths ?? []);
  if (patterns.length === 0) return paths;
  const out: Record<string, JsonSchema> = {};
  for (const [path, item] of Object.entries(paths)) {
    const skip = patterns.some(
      (pattern) => path === pattern || path.startsWith(`${pattern}/`)
    );
    if (!skip) out[path] = item;
  }
  return out;
}

/** Render the OpenAPI 3.1 document from the manifest. */
function openAPIDocument(
  manifest: ManifestEntry[],
  options: OpenAPIOptions = {}
): JsonSchema {
  const references = manifestReferences(manifest);
  const schemas = modelSchemas(options.models);
  const websockets = websocketEntries(manifest);
  const paths: Record<string, JsonSchema> = {};
  for (const route of manifest) {
    if (route.method === "WS" || route.method === "QUERY") continue; // QUERY: no OpenAPI 3.1 field
    const path = route.fullPath;
    const method = route.method.toLowerCase();
    (paths[path] ??= {})[method] = operationFor(
      route,
      references[path]?.[method]
    );
  }
  return {
    openapi: "3.1.0",
    info: {
      title: options.title ?? "Kwiva API",
      version: options.version ?? "0.0.0",
      ...(options.description !== undefined
        ? { description: options.description }
        : {}),
    },
    paths: excludePaths(paths, options.exclude),
    ...(Object.keys(schemas).length > 0 ? { components: { schemas } } : {}),
    ...(websockets.length > 0 ? { "x-kwiva-websockets": websockets } : {}),
    ...options.documentation,
  };
}

/** Scalar API reference page (UI bundle pointed at the spec). */
function scalarDocsHtml(options: OpenAPIOptions = {}): string {
  const specPath = options.specPath ?? "/openapi.json";
  const scriptUrl =
    options.docsScriptUrl ??
    "https://cdn.jsdelivr.net/npm/@scalar/api-reference";
  const configuration =
    options.scalar === undefined ? undefined : JSON.stringify(options.scalar);
  const attributes = [
    `id="api-reference"`,
    `data-url="${specPath}"`,
    ...(configuration !== undefined
      ? [`data-configuration='${configuration.replaceAll("'", "&#39;")}'`]
      : []),
  ].join(" ");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>API Reference</title>
<meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body>
<script ${attributes}></script>
<script src="${scriptUrl}"></script>
</body>
</html>`;
}

/** Serve the Scalar docs page + JSON spec from the Kwiva engine. */
export function mountOpenAPI(
  server: AppServer,
  manifest: ManifestEntry[],
  options: OpenAPIOptions = {}
): void {
  if (options.enabled === false) return;
  const document = openAPIDocument(manifest, options);
  const docsPath = (options.path ?? "/docs").replace(/\/+$/, "") || "/docs";
  const bundle =
    options.docsScriptUrl === undefined ? localScalarBundle() : undefined;
  const assetPath = `${docsPath}/assets/scalar.js`;
  const effective: OpenAPIOptions =
    bundle === undefined ? options : { ...options, docsScriptUrl: assetPath };
  const html = scalarDocsHtml(effective);
  server.mountFetch(
    docsPath,
    () =>
      new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8" },
      })
  );
  if (bundle !== undefined) {
    server.mountFetch(
      assetPath,
      async () =>
        new Response(Bun.file(bundle), {
          headers: {
            "content-type": "text/javascript; charset=utf-8",
            // The bundle is pinned by the installed package version.
            "cache-control": "public, max-age=31536000, immutable",
          },
        })
    );
  }
  server.mountFetch(options.specPath ?? "/openapi.json", () =>
    Response.json(document)
  );
}

/**
 * The Scalar browser bundle when `@scalar/api-reference` is installed
 * (optional peer). Returns undefined so the docs page falls back to the CDN.
 */
function localScalarBundle(): string | undefined {
  try {
    const entry = Bun.resolveSync("@scalar/api-reference", import.meta.dir);
    const bundle = bunJoinPath(bunDirname(entry), "browser", "standalone.js");
    // `size` is synchronous and throws when the file is absent.
    return Bun.file(bundle).size > 0 ? bundle : undefined;
  } catch {
    return undefined;
  }
}
