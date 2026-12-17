// Auto-exposed REST endpoints — framework-agnostic route specs emitted per
// model (`GET /api/posts`, …). `@kwivajs/http` mounts them at M3; the specs
// are callable directly (tests exercise them without an HTTP server).
//
// Access is never implicit: every handler needs an authenticated actor, a
// tenant for tenant-scoped models, and the model's declared permission is
// checked through the auth-installed checker. Request bodies are filtered to
// assignable columns (no PK, system, tenant, or unknown fields).

import pluralize from "pluralize";

import {
  ForbiddenError,
  KwivaError,
  statusForCode,
  toSnakeCase,
  UnauthorizedError,
} from "@kwivajs/core";

import type {
  BoundModel,
  FieldsRecord,
  InputOf,
  RowOf,
} from "../model/define-model";
import { boundOf } from "../model/define-model";
import { resolveModel } from "../model/register";
import { QueryBuilder } from "../query/builder";
import {
  checkRow,
  sanitizeBody,
  scoped,
  serializeRow,
  tenantFieldOf,
} from "./access";
import type { RestAccess } from "./access";
import { parseRestQuery } from "./parse-rest-query";
import { applyRestQuery } from "./apply-rest-query";
import { restSchemas } from "./rest-schema";

export type { RestAccess } from "./access";

export type RestMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type RestAction = "list" | "get" | "create" | "update" | "remove";

/** Explicit identity and scope input for one auto-REST request. */
export interface RestRequest {
  params: Record<string, string>;
  query: Record<string, string | string[] | undefined>;
  body: unknown;
  access?: RestAccess;
}

export interface RestResponse {
  status: number;
  body: unknown;
}

export interface RestRouteSpec {
  method: RestMethod;
  path: string;
  action: RestAction;
  handler: (req: RestRequest) => Promise<RestResponse>;
  /** Structural Standard Schemas used by codegen for typed client routes. */
  input?: Record<string, unknown>;
  output?: unknown;
  /** Model-declared permission namespace, when configured. */
  permission?: string;
  /** The model carries a tenant column and every query must be scoped. */
  tenantScoped: boolean;
}

/** `/api/{pluralized-model-name}` base path for a registered model name. */
export function restBasePath(modelName: string): string {
  return `/api/${toSnakeCase(pluralize(modelName))}`;
}

/** Require an actor, a tenant when scoped, and the model's permission. */
async function authorize(
  bound: BoundModel,
  req: RestRequest,
  action: RestAction
): Promise<RestAccess> {
  const access = req.access;
  if (access?.actor === undefined || access.actor === "") {
    throw new UnauthorizedError();
  }
  if (tenantFieldOf(bound) !== undefined && access.tenantId === undefined) {
    throw new ForbiddenError("Tenant scope required");
  }
  const permission = bound.ir.options.permission;
  if (permission !== undefined) {
    const allowed =
      access.can === undefined
        ? false
        : await access.can(`${permission}.${action}`);
    if (!allowed) throw new ForbiddenError("Forbidden");
  }
  return access;
}

type RestRunner = (
  action: RestAction,
  fn: (access: RestAccess, req: RestRequest) => Promise<unknown>,
  status?: number
) => (req: RestRequest) => Promise<RestResponse>;

interface RestDeps<F extends FieldsRecord> {
  bound: BoundModel;
  root(access: RestAccess): QueryBuilder<F, RowOf<F>>;
  run: RestRunner;
  meta: { permission?: string; tenantScoped: boolean };
}

const TEXT_KINDS = new Set(["string", "text", "enum", "uuid"]);
/** Field kinds that are never filterable/sortable/selectable. */
const NON_QUERYABLE_KINDS: ReadonlySet<string> = new Set(["vector"]);

interface QueryableFields {
  fields: Set<string>;
  fieldMap: Record<string, string>;
  names: Set<string>;
}

/** Declared fields a REST client may touch: queryable, visible, policy-allowed. */
function queryableFields(
  bound: BoundModel,
  policy?: RestAccess["fieldPolicy"]
): QueryableFields {
  const fields = new Set<string>();
  const fieldMap: Record<string, string> = {};
  const names = new Set<string>();
  const options = bound.ir.options;
  const visible = options.visible;
  for (const [name, field] of Object.entries(bound.ir.fields)) {
    if (NON_QUERYABLE_KINDS.has(field.kind)) continue;
    if (options.hidden?.includes(name) === true) continue;
    if (visible !== undefined && visible.length > 0 && !visible.includes(name))
      continue;
    if (policy !== undefined && !policy.can("read", name)) continue;
    names.add(name);
    fields.add(name);
    fields.add(field.column);
    fieldMap[field.column] = name;
  }
  return { fields, fieldMap, names };
}

function restQueryOptions(bound: BoundModel, access: RestAccess) {
  const root = queryableFields(bound, access.fieldPolicy);
  const searchFields = new Set<string>();
  for (const name of root.names) {
    const field = bound.ir.fields[name];
    if (field !== undefined && TEXT_KINDS.has(field.kind))
      searchFields.add(name);
  }
  const relations = new Set<string>(Object.keys(bound.ir.relations ?? {}));
  const relationFields: Record<
    string,
    { fields: Set<string>; fieldMap: Record<string, string> }
  > = {};
  for (const relation of Object.values(bound.ir.relations ?? {})) {
    const target = boundOf(resolveModel(relation.target));
    if (target === undefined) continue;
    const child = queryableFields(target, access.fieldPolicy);
    relationFields[relation.name] = {
      fields: child.fields,
      fieldMap: child.fieldMap,
    };
  }
  const rest = bound.ir.options.rest;
  return {
    fields: root.fields,
    fieldMap: root.fieldMap,
    relations,
    relationFields,
    searchable: bound.ir.options.search !== undefined,
    searchFields,
    softDelete: bound.ir.options.softDelete === true,
    ...(rest?.maxPerPage !== undefined ? { maxPerPage: rest.maxPerPage } : {}),
    ...(rest?.allowedFilters !== undefined
      ? { allowedFilters: new Set(rest.allowedFilters) }
      : {}),
    ...(rest?.allowedSorts !== undefined
      ? { allowedSorts: new Set(rest.allowedSorts) }
      : {}),
    ...(rest?.allowedIncludes !== undefined
      ? { allowedIncludes: new Set(rest.allowedIncludes) }
      : {}),
    ...(rest?.allowedFields !== undefined
      ? { allowedFields: new Set(rest.allowedFields) }
      : {}),
  };
}

function listSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  const base = restBasePath(deps.bound.name as string);
  return {
    method: "GET",
    path: base,
    action: "list",
    input: restSchemas.list.input,
    output: restSchemas.list.output,
    ...deps.meta,
    handler: deps.run("list", async (access, req) => {
      const plan = parseRestQuery(
        req.query,
        restQueryOptions(deps.bound, access)
      );
      let query = applyRestQuery(deps.root(access), plan);
      query = query.limit(plan.perPage).offset((plan.page - 1) * plan.perPage);
      query = scoped(access, query);
      const fetched = await query.get();
      const allowed =
        access.authorizeRow === undefined
          ? fetched
          : fetched.filter((row) => access.authorizeRow?.(row) === true);
      const limited = allowed.length < fetched.length;
      const rows = allowed.map((row) => serializeRow(deps.bound, row, access));
      if (!plan.meta) return rows;
      const counted = scoped(
        access,
        applyRestQuery(deps.root(access), plan, { filtersOnly: true })
      );
      const total = await counted.count();
      return {
        data: rows,
        meta: {
          page: plan.page,
          perPage: plan.perPage,
          total,
          lastPage: Math.max(1, Math.ceil(total / plan.perPage)),
          from: total === 0 ? 0 : (plan.page - 1) * plan.perPage + 1,
          to: Math.min(total, plan.page * plan.perPage),
          ...(limited ? { limited: true } : {}),
        },
      };
    }),
  };
}

function getSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "GET",
    path: `${restBasePath(deps.bound.name as string)}/:id`,
    action: "get",
    input: restSchemas.get.input,
    output: restSchemas.get.output,
    ...deps.meta,
    handler: deps.run("get", async (access, req) =>
      serializeRow(
        deps.bound,
        checkRow(
          access,
          await deps.root(access).findOrFail(req.params["id"] as string)
        ),
        access
      )
    ),
  };
}

function createSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "POST",
    path: restBasePath(deps.bound.name as string),
    action: "create",
    input: restSchemas.create.input,
    output: restSchemas.create.output,
    ...deps.meta,
    handler: deps.run(
      "create",
      async (access, req) =>
        serializeRow(
          deps.bound,
          await deps
            .root(access)
            .create(sanitizeBody(deps.bound, req.body, access) as InputOf<F>),
          access
        ),
      201
    ),
  };
}

function updateSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "PATCH",
    path: `${restBasePath(deps.bound.name as string)}/:id`,
    action: "update",
    input: restSchemas.update.input,
    output: restSchemas.update.output,
    ...deps.meta,
    handler: deps.run("update", async (access, req) => {
      const row = checkRow(
        access,
        await deps.root(access).findOrFail(req.params["id"] as string)
      );
      await (row as unknown as { update(v: unknown): Promise<unknown> }).update(
        sanitizeBody(deps.bound, req.body, access)
      );
      return serializeRow(deps.bound, row, access);
    }),
  };
}

function removeSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "DELETE",
    path: `${restBasePath(deps.bound.name as string)}/:id`,
    action: "remove",
    input: restSchemas.remove.input,
    output: restSchemas.remove.output,
    ...deps.meta,
    handler: deps.run("remove", async (access, req) => {
      const row = checkRow(
        access,
        await deps.root(access).findOrFail(req.params["id"] as string)
      );
      await (row as unknown as { delete(): Promise<unknown> }).delete();
      return null;
    }),
  };
}

/** Emit the five REST route specs for a bound model (empty when `routes: false`). */
export function restRoutes<F extends FieldsRecord>(
  model: { whereRecord(r: unknown): QueryBuilder<F, RowOf<F>> } & object
): RestRouteSpec[] {
  const bound = boundOf(model as object) as BoundModel | undefined;
  if (bound === undefined || bound.ir.options.routes === false) return [];
  if (bound.name === undefined) throw new Error("model is not registered");
  const tenantScoped = tenantFieldOf(bound) !== undefined;
  const permission = bound.ir.options.permission;
  const root = (access: RestAccess) => {
    const query = new QueryBuilder<F, RowOf<F>>(bound);
    return tenantScoped && access.tenantId !== undefined
      ? query.tenant(access.tenantId)
      : query;
  };
  const run: RestRunner =
    (action, fn, status = 200) =>
    async (req) => {
      try {
        const access = await authorize(bound, req, action);
        const body = await fn(access, req);
        if (body === undefined || body === null) {
          return { status: 204, body: null };
        }
        return { status, body };
      } catch (error) {
        const message =
          error instanceof KwivaError ? error.message : "Internal error";
        const fields = error instanceof KwivaError ? error.fields : undefined;
        const code = (error as { code?: string }).code ?? "INTERNAL";
        return {
          status: statusForCode(code),
          body:
            fields === undefined
              ? { error: message }
              : { error: message, fields },
        };
      }
    };
  const deps: RestDeps<F> = {
    bound,
    root,
    run,
    meta: {
      ...(permission !== undefined ? { permission } : {}),
      tenantScoped,
    },
  };
  return [
    listSpec(deps),
    getSpec(deps),
    createSpec(deps),
    updateSpec(deps),
    removeSpec(deps),
  ];
}
