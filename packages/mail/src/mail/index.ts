// @kwivajs/mail — mail domain: defineMail + dispatch.
export {
  defineMail,
  getMailConfig,
  resetMailConfig,
  setMailConfig,
} from "./define-mail";
export { BUILTIN_TRANSPORTS, validateMailConfig } from "./validate";
export type {
  DefineMailOptions,
  MailConfig,
  MailField,
  Mailable,
  PendingMail,
} from "./define-mail";
