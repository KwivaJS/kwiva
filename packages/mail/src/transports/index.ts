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
export {
  createTransportFromConfig,
  mailTransportNames,
  registerMailTransport,
  resetMailTransports,
  unregisterMailTransport,
} from "./registry";
export type {
  Address,
  MailAttachment,
  MailTransportDefinition,
  OutgoingMessage,
  Transport,
} from "./transports";
