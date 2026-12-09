// Auto-exposed REST endpoints — framework-agnostic route specs emitted per
// model (`GET /api/posts`, …). `@kwiva/http` mounts them at M3; the specs
// are callable directly (tests exercise them without an HTTP server).
//
// Access is never implicit: every handler needs an authenticated actor, a
// tenant for tenant-scoped models, and the model's declared permission is
// checked through the auth-installed checker. Request bodies are filtered to
// assignable columns (no PK, system, tenant, or unknown fields).

import pluralize from "pluralize";

import {
  ForbiddenError,
  NotFoundError,
  toSnakeCase,
  UnauthorizedError,
} from "@kwiva/core";

import type {
  BoundModel,
  FieldsRecord,
  InputOf,
  RowOf,
} from "../model/define-model";
import { boundOf } from "../model/define-model";
import { QueryBuilder } from "../query/builder";
import { parsePagination } from "./pagination";

export type RestMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type RestAction = "list" | "get" | "create" | "update" | "remove";

/** Explicit identity and scope input for one auto-REST request. */
export interface RestAccess {
  /** Authenticated actor id; absent means anonymous. */
  actor?: string;
  /** Resolved tenant id; required when the model is tenant-scoped. */
  tenantId?: string;
  /** Auth-installed ability check. */
  can?: (ability: string) => boolean | Promise<boolean>;
}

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
  /** Model-declared permission namespace, when configured. */
  permission?: string;
  /** The model carries a tenant column and every query must be scoped. */
  tenantScoped: boolean;
}

/** `/api/{pluralized-model-name}` base path for a registered model name. */
export function restBasePath(modelName: string): string {
  return `/api/${toSnakeCase(pluralize(modelName))}`;
}

function statusOf(error: unknown): number {
  const code = (error as { code?: string }).code;
  switch (code) {
    case "NOT_FOUND":
      return 404;
    case "FORBIDDEN":
      return 403;
    case "UNAUTHORIZED":
      return 401;
    case "CONFLICT":
      return 409;
    case "VALIDATION":
    case "BAD_REQUEST":
      return 400;
    case "RATE_LIMITED":
      return 429;
    default:
      return 500;
  }
}

function serialize(row: unknown): unknown {
  return (row as { toJSON(): unknown }).toJSON();
}

const SYSTEM_FIELDS = [
  "createdAt",
  "updatedAt",
  "deletedAt",
  "createdBy",
  "updatedBy",
];

function primaryKeyOf(bound: BoundModel): string {
  const field = Object.values(bound.ir.fields).find((f) => f.primaryKey);
  return field?.name ?? bound.ir.options.primaryKey ?? "id";
}

function tenantFieldOf(bound: BoundModel): string | undefined {
  return bound.tenantField ?? bound.ir.options.tenantField;
}

/** Columns a request body may set: declared fields minus PK/system/tenant. */
function assignableFields(bound: BoundModel): Set<string> {
  const blocked = new Set<string>([primaryKeyOf(bound), ...SYSTEM_FIELDS]);
  const tenantField = tenantFieldOf(bound);
  if (tenantField !== undefined) blocked.add(tenantField);
  const allowed = new Set<string>();
  for (const [name, field] of Object.entries(bound.ir.fields)) {
    if (blocked.has(name) || blocked.has(field.column)) continue;
    allowed.add(name);
  }
  return allowed;
}

/** Drop unknown, primary-key, system, and tenant columns from a body. */
function sanitizeBody(
  bound: BoundModel,
  body: unknown
): Record<string, unknown> {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return {};
  }
  const allowed = assignableFields(bound);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (allowed.has(key)) out[key] = value;
  }
  return out;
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

function listSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  const base = restBasePath(deps.bound.name as string);
  return {
    method: "GET",
    path: base,
    action: "list",
    ...deps.meta,
    handler: deps.run("list", async (access, req) => {
      let query = deps.root(access);
      const pagination = parsePagination(req.query);
      if (pagination !== undefined) {
        query = query.limit(pagination.limit).offset(pagination.offset);
      }
      return (await query.get()).map(serialize);
    }),
  };
}

function getSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "GET",
    path: `${restBasePath(deps.bound.name as string)}/:id`,
    action: "get",
    ...deps.meta,
    handler: deps.run("get", async (access, req) =>
      serialize(await deps.root(access).findOrFail(req.params["id"] as string))
    ),
  };
}

function createSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "POST",
    path: restBasePath(deps.bound.name as string),
    action: "create",
    ...deps.meta,
    handler: deps.run(
      "create",
      async (access, req) =>
        serialize(
          await deps
            .root(access)
            .create(sanitizeBody(deps.bound, req.body) as Partial<InputOf<F>>)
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
    ...deps.meta,
    handler: deps.run("update", async (access, req) => {
      const row = await deps
        .root(access)
        .findOrFail(req.params["id"] as string);
      await (row as unknown as { update(v: unknown): Promise<unknown> }).update(
        sanitizeBody(deps.bound, req.body)
      );
      return serialize(row);
    }),
  };
}

function removeSpec<F extends FieldsRecord>(deps: RestDeps<F>): RestRouteSpec {
  return {
    method: "DELETE",
    path: `${restBasePath(deps.bound.name as string)}/:id`,
    action: "remove",
    ...deps.meta,
    handler: deps.run("remove", async (access, req) => {
      const removed = await deps
        .root(access)
        .destroy(req.params["id"] as string);
      if (!removed) throw new NotFoundError("No record found");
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
          error instanceof Error ? error.message : "Internal error";
        return { status: statusOf(error), body: { error: message } };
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
