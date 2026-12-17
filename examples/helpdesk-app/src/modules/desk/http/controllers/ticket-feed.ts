import { channel, defineController, type WsContext } from "@kwivajs/http";

import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  ResolveWorkspaceMiddleware,
} from "#/app/auth/index";
import { requireWorkspaceId } from "#/app/http/helpers";

/**
 * Live ticket feed. The WS upgrade runs the same session + workspace
 * middleware as the API routes, so a socket only ever subscribes to a
 * workspace its user is a member of.
 *
 * Gap: `WsOptions` has no `permission` field and `channel().policy()` only
 * receives `{ session }` (no ctx/workspace), so route-level permission and
 * subscribe-time membership rechecks are not expressible here. Membership is
 * enforced at upgrade by `ResolveWorkspaceMiddleware`; the channel policy
 * rechecks that the session is still authenticated.
 */
export const TicketFeedController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.ws("/tickets/feed", {
      middleware: [
        LoadSessionMiddleware,
        EnsureAuthenticatedMiddleware,
        ResolveWorkspaceMiddleware,
      ],
      handler: async function* (ctx) {
        const ws = ctx as unknown as WsContext;
        const workspaceId = requireWorkspaceId(ctx);
        const topic = `helpdesk.tickets.${workspaceId}`;
        channel(topic).policy(
          ({ session }) =>
            typeof (session as { userId?: string } | null)?.userId === "string"
        );
        yield* ws.channel.subscribe(topic);
      },
    });
  },
});
