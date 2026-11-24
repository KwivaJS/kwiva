// @kwiva/mail — transports domain: the Transport seam + bundled transports.
export {
  Attachment,
  ConsoleTransport,
  MemoryTransport,
  defineMailTransport,
  formatAddress,
  formatAddresses,
  getTransport,
  resetTransport,
  setTransport,
} from "./transports";
export type {
  Address,
  MailAttachment,
  MailTransportDefinition,
  OutgoingMessage,
  Transport,
} from "./transports";
