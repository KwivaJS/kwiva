export {
  DeskSummary,
  ListDeskTickets,
  CreateDeskTicket,
  AssignDeskTicket,
  SetDeskTicketStatus,
  GetDeskTicket,
  TicketViewSchema,
  DeskSummarySchema,
} from "./tickets";
export {
  ListDeskComments,
  CreateDeskComment,
  CommentViewSchema,
} from "./comments";
export {
  ListDeskAttachments,
  UploadDeskAttachment,
  DeskAttachmentSignedUrl,
  AttachmentViewSchema,
} from "./attachments";
export { DeskSearch, SearchHitViewSchema } from "./search";
export { UpdateDeskWorkspace, WorkspaceViewSchema } from "./workspaces";
