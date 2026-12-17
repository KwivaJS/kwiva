// Operations, health and audit RPCs.

import { OPS_SCREENS, type OpsScreenKey } from "../ops";
import type { PanelContext } from "./context";
import {
  actorOf,
  badRequest,
  guarded,
  scopeOf,
  type Handler,
} from "./rpc-support";

export function opsHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const screen = String(ctx.input.query["screen"] ?? "");
    if (!OPS_SCREENS.some((entry) => entry.key === screen)) {
      return badRequest(ctx, `unknown ops screen ${screen}`);
    }
    const snapshot = await context.opsSource.snapshot(screen as OpsScreenKey, {
      ...scopeOf(ctx),
      actor: actorOf(ctx),
    });
    return ctx.json({ snapshot });
  });
}

export function healthHandler(context: PanelContext): Handler {
  return guarded(context, (ctx) =>
    ctx.json({
      ok: true,
      base: context.config.route,
      mode: context.config.mode,
      ops: context.ops(
        new Set([
          "jobs",
          "auth",
          "storage",
          "search",
          "mcp",
          "config",
          "events",
          "runtime",
          "audit",
        ])
      ),
    })
  );
}

export function auditHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const page = await context.audit.query(scopeOf(ctx));
    return ctx.json({ events: page.events });
  });
}
