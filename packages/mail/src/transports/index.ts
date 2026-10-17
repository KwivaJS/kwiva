// @kwiva/mail — transports domain: the Transport seam + bundled transports.
export {
  Attachment,
  ConsoleTransport,
  MemoryTransport,
  formatAddress,
  formatAddresses,
  getTransport,
  resetTransport,
  setTransport,
} from "./transports";
export type {
  Address,
  MailAttachment,
  OutgoingMessage,
  Transport,
} from "./transports";
