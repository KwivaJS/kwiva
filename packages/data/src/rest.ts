// Auto-exposed REST endpoints — framework-agnostic route specs emitted per
// model (`GET /api/posts`, …). `@kwiva/http` mounts them at M3; the specs
// are callable directly (tests exercise them without an HTTP server).
//
// 10-database.md#defineModel: each `defineModel` exposes REST at
// `/api/{pluralized-model-name}` unless `routes: false`.

import pluralize from "pluralize";

import { toSnakeCase } from "@kwiva/core";

import type { BoundModel } from "./model/define-model";
import { boundOf } from "./model/define-model";
import { QueryBuilder } from "./query/builder";
import type { FieldsRecord, InputOf, RowOf } from "./model/define-model";

export type RestMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type RestAction = "list" | "get" | "create" | "update" | "remove";

export interface RestRequest {
  params: Record<string, string>;
  query: Record<string, string | string[] | undefined>;
  body: unknown;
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

async function respond(
  fn: () => Promise<unknown>,
  status = 200
): Promise<RestResponse> {
  try {
    const body = await fn();
    if (body === undefined || body === null) return { status: 204, body: null };
    return { status, body };
  } catch (error) {
    const code = statusOf(error);
    const message = error instanceof Error ? error.message : "Internal error";
    return { status: code, body: { error: message } };
  }
}

/** Emit the five REST route specs for a bound model (empty when `routes: false`). */
export function restRoutes<F extends FieldsRecord>(
  model: { whereRecord(r: unknown): QueryBuilder<F, RowOf<F>> } & object
): RestRouteSpec[] {
  const bound = boundOf(model as object) as BoundModel | undefined;
  if (bound === undefined || bound.ir.options.routes === false) return [];
  if (bound.name === undefined) throw new Error("model is not registered");
  const base = restBasePath(bound.name);
  const root = () => new QueryBuilder<F, RowOf<F>>(bound);
  return [
    {
      method: "GET",
      path: base,
      action: "list",
      handler: (req) =>
        respond(async () => {
          let q = root();
          const page = req.query["page"];
          const perPage = req.query["perPage"];
          if (page !== undefined || perPage !== undefined) {
            const pageNum = Math.max(
              1,
              Number(Array.isArray(page) ? page[0] : page) || 1
            );
            const size = Math.max(
              1,
              Math.min(
                100,
                Number(Array.isArray(perPage) ? perPage[0] : perPage) || 20
              )
            );
            q = q.limit(size).offset((pageNum - 1) * size);
          }
          return (await q.get()).map((row) =>
            (row as { toJSON(): unknown }).toJSON()
          );
        }),
    },
    {
      method: "GET",
      path: `${base}/:id`,
      action: "get",
      handler: (req) =>
        respond(async () => {
          const row = await root().findOrFail(req.params["id"] as string);
          return (row as unknown as { toJSON(): unknown }).toJSON();
        }),
    },
    {
      method: "POST",
      path: base,
      action: "create",
      handler: (req) =>
        respond(async () => {
          const row = await root().create(req.body as Partial<InputOf<F>>);
          return (row as unknown as { toJSON(): unknown }).toJSON();
        }, 201),
    },
    {
      method: "PATCH",
      path: `${base}/:id`,
      action: "update",
      handler: (req) =>
        respond(async () => {
          const row = await root().findOrFail(req.params["id"] as string);
          await (
            row as unknown as { update(v: unknown): Promise<unknown> }
          ).update(req.body);
          return (row as unknown as { toJSON(): unknown }).toJSON();
        }),
    },
    {
      method: "DELETE",
      path: `${base}/:id`,
      action: "remove",
      handler: (req) =>
        respond(async () => {
          await root().destroy(req.params["id"] as string);
          return null;
        }),
    },
  ];
}
