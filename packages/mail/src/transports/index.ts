// @kwivajs/mail — transports domain: the Transport seam + bundled transports.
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
export { SmtpTransport, installSmtpTransport } from "./smtp";
export type { SmtpTransportOptions } from "./smtp";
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
