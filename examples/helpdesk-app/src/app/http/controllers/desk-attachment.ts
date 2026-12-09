import { AttachmentService } from "../../services/attachment-service";
import { loadService } from "@kwiva/core";
import { defineController } from "@kwiva/http";

import {
  BindTicketMiddleware,
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  ResolveWorkspaceMiddleware,
} from "../../auth";
import {
  DeskAttachmentSignedUrl,
  ListDeskAttachments,
  UploadDeskAttachment,
} from "../contracts/attachments";
import { requireWorkspaceId, validationError } from "../helpers";

const base = [
  LoadSessionMiddleware,
  EnsureAuthenticatedMiddleware,
  ResolveWorkspaceMiddleware,
];

function decode(data: string): Uint8Array {
  try {
    return Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  } catch {
    return validationError({ data: ["invalid base64"] });
  }
}

/** Attachment upload/list/signed-url routes under `/api/desk`. */
export const DeskAttachmentController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.guard({ middleware: base }, (attachments) => {
      attachments.get("/attachments/signed-url", {
        contract: DeskAttachmentSignedUrl,
        permission: "tickets.read",
        summary: "Signed URL for an attachment key",
        handler: (ctx) =>
          loadService(AttachmentService, ctx)
            .signedUrl(ctx.input.query.key)
            .then((url) => ({ url })),
      });
    });

    api.guard(
      { middleware: [...base, BindTicketMiddleware] },
      (attachments) => {
        attachments.get("/tickets/:id/attachments", {
          contract: ListDeskAttachments,
          permission: "tickets.read",
          summary: "List ticket attachments",
          handler: (ctx) =>
            loadService(AttachmentService, ctx).list(ctx.params.id),
        });

        attachments.post("/tickets/:id/attachments", {
          contract: UploadDeskAttachment,
          permission: "tickets.update",
          summary: "Upload a ticket attachment",
          handler: (ctx) => {
            const body = ctx.input.body;
            return loadService(AttachmentService, ctx).upload({
              ticketId: ctx.params.id,
              workspaceId: requireWorkspaceId(ctx),
              name: body.name,
              mime: body.mime,
              bytes: decode(body.data),
            });
          },
        });
      }
    );
  },
});
