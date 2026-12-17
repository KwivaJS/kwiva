import { defineController } from "@kwivajs/http";
import type { WsContext } from "@kwivajs/http";

import { RequireAuth } from "../../auth/middleware";

// TodoFeedController — the live, per-owner feed over WebSocket. The upgrade
// passes through `RequireAuth` (so `ctx.user` is set before the socket opens),
// then the handler subscribes the socket to the owner's topic. `BroadcastTodo`
// (via the event's declarative `broadcast` config) publishes onto
// `todos.<ownerId>`, so a client only ever sees its own todos.
export const TodoFeedController = defineController({
  prefix: "",
  routes: (api) => {
    api.ws("/todos/feed", {
      middleware: [RequireAuth],
      handler: async function* (ctx) {
        const ws = ctx as unknown as WsContext;
        const userId = ctx.user?.id ?? "anonymous";
        yield* ws.channel.subscribe(`todos.${userId}`);
      },
    });
  },
});
