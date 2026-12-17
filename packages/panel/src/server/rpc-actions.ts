// Action, metric and search RPCs.

import type { PanelContext } from "./context";
import {
  actorOf,
  bodyOf,
  guarded,
  record,
  scopeOf,
  type Handler,
} from "./rpc-support";

export function actionHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const key =
      typeof body["idempotencyKey"] === "string"
        ? body["idempotencyKey"]
        : undefined;
    const requests = context.stores.collection("actionRequests");
    const scope = scopeOf(ctx);
    if (key !== undefined) {
      const existing = await requests.first({ ...scope, idempotencyKey: key });
      if (existing !== undefined) {
        return ctx.json(existing["result"] ?? { ok: true });
      }
    }
    const action = String(body["action"] ?? "");
    const result = await context.actions.run({
      action,
      actor: actorOf(ctx),
      input: body["input"],
      ...(key !== undefined ? { idempotencyKey: key } : {}),
    });
    await requests.add({
      ...scope,
      action,
      actor: actorOf(ctx),
      payload: body["input"] ?? null,
      status: result.ok ? "done" : "failed",
      result,
      ...(key !== undefined ? { idempotencyKey: key } : {}),
    });
    await record(context, ctx, "action", action);
    return ctx.json(result);
  });
}

export function metricsHandler(context: PanelContext): Handler {
  return guarded(context, (ctx) => {
    const body = bodyOf(ctx);
    return ctx.json({
      value: context.metrics({
        aggregation: (body["aggregation"] ?? "count") as never,
        field: typeof body["field"] === "string" ? body["field"] : undefined,
        rows: Array.isArray(body["rows"]) ? (body["rows"] as never) : [],
      }),
    });
  });
}

export function searchHandler(context: PanelContext): Handler {
  return guarded(context, (ctx) =>
    ctx.json({
      results: context.search(
        Array.isArray(ctx.input.query["entries"])
          ? (ctx.input.query["entries"] as never)
          : [],
        String(ctx.input.query["q"] ?? "")
      ),
    })
  );
}
