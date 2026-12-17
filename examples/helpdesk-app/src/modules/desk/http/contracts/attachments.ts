import { defineContract, v } from "@kwivajs/http";

export const AttachmentViewSchema = v.object({
  id: v.string(),
  ticketId: v.string(),
  key: v.string(),
  name: v.string(),
  mime: v.string(),
  size: v.number(),
  createdAt: v.string(),
});

const TicketParams = v.object({ id: v.string() });

/** JSON/base64 upload body — multipart streams are outside contract validation. */
const UploadBody = v.object({
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(255)),
  mime: v.pipe(v.string(), v.minLength(1)),
  data: v.pipe(v.string(), v.minLength(1)),
});

const SignedUrlQuery = v.object({ id: v.pipe(v.string(), v.minLength(1)) });

export const ListDeskAttachments = defineContract({
  request: { params: TicketParams },
  response: { schema: v.array(AttachmentViewSchema) },
});

export const UploadDeskAttachment = defineContract({
  request: { params: TicketParams, body: UploadBody },
  response: { schema: AttachmentViewSchema, status: 201 },
});

export const DeskAttachmentSignedUrl = defineContract({
  request: { query: SignedUrlQuery },
  response: { schema: v.object({ url: v.string() }) },
});
