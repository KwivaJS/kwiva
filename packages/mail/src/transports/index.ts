// @kwiva/mail — transports domain: the Transport seam + bundled transports.
export {
  ConsoleTransport,
  MemoryTransport,
  getTransport,
  resetTransport,
  setTransport,
} from "./transports";
export type { OutgoingMessage, Transport } from "./transports";
