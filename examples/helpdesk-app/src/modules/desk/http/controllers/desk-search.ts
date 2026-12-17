import { TicketService } from "#/modules/desk/services/ticket-service";
import { loadService } from "@kwivajs/core";
import { defineController, numeric } from "@kwivajs/http";

import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  ResolveWorkspaceMiddleware,
} from "#/app/auth/index";
import { DeskSearch } from "#/modules/desk/http/contracts/search";
import { requireWorkspaceId } from "#/app/http/helpers";
/** Federated ticket/comment search with workspace prefilter and paging. */
export const DeskSearchController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.guard(
      {
        middleware: [
          LoadSessionMiddleware,
          EnsureAuthenticatedMiddleware,
          ResolveWorkspaceMiddleware,
        ],
      },
      (search) => {
        search.get("/search", {
          contract: DeskSearch,
          permission: "tickets.list",
          summary: "Search workspace tickets and comments",
          handler: (ctx) => {
            const query = ctx.input.query;
            return loadService(TicketService, ctx).search(
              requireWorkspaceId(ctx),
              query.q,
              { limit: numeric(query.limit), cursor: numeric(query.cursor) }
            );
          },
        });
      }
    );
  },
});
