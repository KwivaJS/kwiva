// @kwiva/http — pipeline domain: lifecycle mapping, ctx, error contract.
export {
  registerPipeline,
  mountRoutes,
  splitInput,
  validateInput,
  parsePart,
  compileBeforeHandle,
  compileAfterHandle,
} from "./lifecycle";
export {
  buildCtx,
  parseCookies,
  drainWaitUntil,
  headersRecord,
} from "./context";
export type { HttpContext, HttpInput } from "./context";
export {
  toErrorResponse,
  statusFor,
  registerError,
  error,
  issuesToFields,
} from "./error-map";
export type { ErrorBody, StandardIssue } from "./error-map";
