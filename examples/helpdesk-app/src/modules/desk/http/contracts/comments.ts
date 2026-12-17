import { defineContract, v } from "@kwivajs/http";

export const CommentViewSchema = v.object({
  id: v.string(),
  ticketId: v.string(),
  userId: v.string(),
  body: v.string(),
  createdAt: v.string(),
});

const TicketParams = v.object({ id: v.string() });

const CreateCommentBody = v.object({
  body: v.pipe(v.string(), v.minLength(1), v.maxLength(10_000)),
});

export const ListDeskComments = defineContract({
  request: { params: TicketParams },
  response: { schema: v.array(CommentViewSchema) },
});

export const CreateDeskComment = defineContract({
  request: { params: TicketParams, body: CreateCommentBody },
  response: { schema: CommentViewSchema, status: 201 },
});
